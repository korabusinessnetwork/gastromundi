import { describe, it, expect, vi } from "vitest";
import { criarFila, drenarFila, CHAVE_FILA_PENDING } from "./fila";
import { isErroDeRede } from "./rede";

// Storage mínimo compatível com localStorage para os testes.
const criarStorage = () => {
  const mapa = new Map();
  return {
    getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
    setItem: (k, v) => mapa.set(k, String(v)),
    removeItem: (k) => mapa.delete(k),
  };
};

const erroRede = { message: "TypeError: Failed to fetch" };
const erroDefinitivo = { message: "new row violates row-level security policy" };

describe("criarFila", () => {
  it("começa vazia e enfileira devolvendo o novo tamanho", () => {
    const fila = criarFila({ storage: criarStorage() });
    expect(fila.tamanho()).toBe(0);
    expect(fila.enfileirar({ tipo: "insert", payload: { id: "a" } })).toBe(1);
    expect(fila.enfileirar({ tipo: "delete", id: "b" })).toBe(2);
    const ops = fila.listar();
    expect(ops).toHaveLength(2);
    expect(ops[0].uid).toBeTruthy();
    expect(ops[0].enfileiradaEm).toBeTruthy();
    expect(ops[0].uid).not.toBe(ops[1].uid);
  });

  it("persiste no storage sob a chave da fila", () => {
    const storage = criarStorage();
    const fila = criarFila({ storage });
    fila.enfileirar({ tipo: "insert", payload: { id: "a" } });
    const gravado = JSON.parse(storage.getItem(CHAVE_FILA_PENDING));
    expect(gravado).toHaveLength(1);
    // Uma nova instância sobre o mesmo storage enxerga a mesma fila.
    expect(criarFila({ storage }).tamanho()).toBe(1);
  });

  it("sobrevive a storage corrompido sem lançar", () => {
    const storage = criarStorage();
    storage.setItem(CHAVE_FILA_PENDING, "{isso não é json");
    const fila = criarFila({ storage });
    expect(fila.tamanho()).toBe(0);
    expect(fila.enfileirar({ tipo: "insert", payload: {} })).toBe(1);
  });

  it("removerPorUid tira só as informadas e limpar zera", () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "a" } });
    fila.enfileirar({ tipo: "insert", payload: { id: "b" } });
    const [primeira] = fila.listar();
    fila.removerPorUid(new Set([primeira.uid]));
    expect(fila.listar().map((op) => op.payload.id)).toEqual(["b"]);
    fila.limpar();
    expect(fila.tamanho()).toBe(0);
  });

  // Rodada 317: a venda e a receita dela mudam juntas. Em duas gravações, a página
  // que fecha entre uma e outra deixaria a venda liberada e a receita guardada
  // para sempre, sem aparecer no aviso.
  it("atualizarVarios muda várias ops numa gravação só, cada uma no lugar dela", () => {
    const storage = criarStorage();
    const fila = criarFila({ storage });
    for (const id of ["a", "b", "c"]) fila.enfileirar({ tipo: "insert", payload: { id } });
    const [a, , c] = fila.listar();
    const gravar = vi.spyOn(storage, "setItem");
    fila.atualizarVarios(new Map([[a.uid, { retida: null, x: 1 }], [c.uid, { x: 3 }], ["nao-existe", { x: 9 }]]));
    expect(gravar).toHaveBeenCalledTimes(1);
    expect(fila.listar().map((op) => [op.payload.id, op.x])).toEqual([["a", 1], ["b", undefined], ["c", 3]]);
  });
});

describe("drenarFila", () => {
  it("envia tudo em ordem quando não há erro", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "a" } });
    fila.enfileirar({ tipo: "insert", payload: { id: "b" } });
    const enviadas = [];
    const resultado = await drenarFila({
      fila,
      isErroDeRede,
      executar: async (op) => {
        enviadas.push(op.payload.id);
        return { error: null };
      },
    });
    expect(enviadas).toEqual(["a", "b"]);
    expect(resultado).toEqual({
      enviadas: 2, falhas: [], guardadas: [], esperando: [], esperandoMensalidade: false, conferiu: false, sessaoAcabou: false, restantes: 0,
    });
  });

  it("para no erro de rede e mantém o restante na fila", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "a" } });
    fila.enfileirar({ tipo: "insert", payload: { id: "b" } });
    fila.enfileirar({ tipo: "insert", payload: { id: "c" } });
    const resultado = await drenarFila({
      fila,
      isErroDeRede,
      executar: async (op) =>
        op.payload.id === "b" ? { error: erroRede } : { error: null },
    });
    expect(resultado.enviadas).toBe(1);
    expect(resultado.falhas).toEqual([]);
    // "b" (que falhou por rede) e "c" (nem tentada) continuam na fila.
    expect(fila.listar().map((op) => op.payload.id)).toEqual(["b", "c"]);
  });

  it("descarta erro definitivo e devolve em falhas", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "a" } });
    fila.enfileirar({ tipo: "insert", payload: { id: "b" } });
    const resultado = await drenarFila({
      fila,
      isErroDeRede,
      executar: async (op) =>
        op.payload.id === "a" ? { error: erroDefinitivo } : { error: null },
    });
    expect(resultado.enviadas).toBe(1);
    expect(resultado.falhas).toHaveLength(1);
    expect(resultado.falhas[0].op.payload.id).toBe("a");
    expect(resultado.restantes).toBe(0);
  });

  it("preserva operação enfileirada durante a drenagem", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "a" } });
    const resultado = await drenarFila({
      fila,
      isErroDeRede,
      executar: async () => {
        // Simula um pedido novo entrando enquanto a fila drena.
        fila.enfileirar({ tipo: "insert", payload: { id: "nova" } });
        return { error: null };
      },
    });
    expect(resultado.enviadas).toBe(1);
    expect(fila.listar().map((op) => op.payload.id)).toEqual(["nova"]);
  });

  it("pula e PRESERVA ops de outro tenant (isolamento em origem compartilhada)", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "a" }, __tenant: "T1" });
    fila.enfileirar({ tipo: "insert", payload: { id: "b" }, __tenant: "T2" });
    fila.enfileirar({ tipo: "insert", payload: { id: "c" }, __tenant: "T1" });
    const enviadas = [];
    await drenarFila({
      fila,
      isErroDeRede,
      tenantAtual: "T1",
      executar: async (op) => {
        enviadas.push(op.payload.id);
        return { error: null };
      },
    });
    // Só as ops de T1 executam; a de T2 nunca é enviada.
    expect(enviadas).toEqual(["a", "c"]);
    // A op de T2 permanece na fila para quando o dono voltar a logar.
    expect(fila.listar().map((op) => op.payload.id)).toEqual(["b"]);
  });

  it("op sem estabelecimento não sai na sessão de um estabelecimento (D-08)", async () => {
    // Na RLS, o servidor grava no estabelecimento de QUEM está logado no
    // reenvio. Op sem carimbo enviada na sessão de T1 viraria dado de T1.
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "sem-carimbo" } });
    fila.enfileirar({ tipo: "insert", payload: { id: "de-t1" }, __tenant: "T1" });
    const enviadas = [];
    await drenarFila({
      fila,
      isErroDeRede,
      tenantAtual: "T1",
      executar: async (op) => {
        enviadas.push(op.payload.id);
        return { error: null };
      },
    });
    expect(enviadas).toEqual(["de-t1"]);
    expect(fila.listar().map((op) => op.payload.id)).toEqual(["sem-carimbo"]);
  });
});

// D-03: nota fiscal que ainda não saiu fica na fila, mas não trava o resto.
describe("drenarFila, op que pede para ficar", () => {
  it("fica na fila e as seguintes continuam saindo", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "emitir_nfce", payload: { id: "nota" } });
    fila.enfileirar({ tipo: "insert", payload: { id: "venda" } });
    const enviadas = [];
    const r = await drenarFila({
      fila,
      isErroDeRede,
      executar: async (op) => {
        if (op.payload.id === "nota") return { error: { message: "nota fiscal pendente", manterNaFila: true } };
        enviadas.push(op.payload.id);
        return { error: null };
      },
    });
    expect(enviadas).toEqual(["venda"]);
    expect(fila.listar().map((op) => op.payload.id)).toEqual(["nota"]);
    expect(r.falhas).toEqual([]);
  });
});


// Rodada 210 (TD036, quarta parte): a venda que o banco recusa por um motivo
// que só uma pessoa resolve (o desconto sem autorização) fica GUARDADA: não sai
// da fila, não é reenviada a cada passada, e volta a subir quando alguém a
// libera.
describe("drenarFila, op guardada", () => {
  const recusaQueGuarda = { code: "GMD01", message: "Desconto sem a autorização", guardarNaFila: true, motivoGuardada: "desconto_sem_autorizacao" };

  it("a recusa que pede para guardar marca a op, não a descarta, e as seguintes continuam saindo", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "com-desconto" } });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "sem-desconto" } });
    const enviadas = [];
    const r = await drenarFila({
      fila,
      isErroDeRede,
      executar: async (op) => {
        if (op.payload.id === "com-desconto") return { error: recusaQueGuarda };
        enviadas.push(op.payload.id);
        return { error: null };
      },
    });
    expect(enviadas).toEqual(["sem-desconto"]);
    expect(r.falhas).toEqual([]);
    expect(r.guardadas.map(({ op }) => op.payload.id)).toEqual(["com-desconto"]);
    const [guardada] = fila.listar();
    expect(guardada.payload.id).toBe("com-desconto");
    expect(guardada.retida).toEqual({ motivo: "desconto_sem_autorizacao", codigo: "GMD01", em: expect.any(String) });
  });

  it("a op guardada não é reenviada nas passadas seguintes", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "com-desconto" } });
    const executar = vi.fn(async () => ({ error: recusaQueGuarda }));
    await drenarFila({ fila, isErroDeRede, executar });
    await drenarFila({ fila, isErroDeRede, executar });
    await drenarFila({ fila, isErroDeRede, executar });
    expect(executar).toHaveBeenCalledTimes(1);
    expect(fila.tamanho()).toBe(1);
  });

  it("liberada, volta a subir na próxima passada", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "com-desconto" } });
    let autorizada = false;
    const executar = vi.fn(async () => (autorizada ? { error: null } : { error: recusaQueGuarda }));
    await drenarFila({ fila, isErroDeRede, executar });
    const [guardada] = fila.listar();
    autorizada = true;
    fila.atualizarPorUid(guardada.uid, { retida: null });
    const r = await drenarFila({ fila, isErroDeRede, executar });
    expect(executar).toHaveBeenCalledTimes(2);
    expect(r.enviadas).toBe(1);
    expect(fila.tamanho()).toBe(0);
  });

  it("atualizarPorUid muda só a op do uid", () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "a" } });
    fila.enfileirar({ tipo: "insert", payload: { id: "b" } });
    const [a] = fila.listar();
    fila.atualizarPorUid(a.uid, { retida: { motivo: "x" } });
    expect(fila.listar().map((op) => [op.payload.id, op.retida ?? null])).toEqual([["a", { motivo: "x" }], ["b", null]]);
  });
});

// Rodada 212 (TD050): a venda paga da fila nunca some. Três destinos novos:
// a op que espera alguém que possa gravá-la (o garçom logado não grava venda),
// a parada pela mensalidade (o banco diz que o estabelecimento está bloqueado),
// e a contagem de quantas vezes a op foi guardada (o registro da falha vai para
// o suporte uma vez só).
describe("drenarFila, espera (rodada 212)", () => {
  const recusaDaMensalidade = {
    code: "42501",
    message: 'new row violates row-level security policy "vendas_assinatura_insert" for table "vendas"',
    pararNaMensalidade: true,
  };

  it("a op que espera alguém que possa gravá-la não vai ao banco, fica na fila, e as outras continuam saindo", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "venda" } });
    fila.enfileirar({ tipo: "delete", payload: { id: "comanda" } });
    const executar = vi.fn(async () => ({ error: null }));
    const r = await drenarFila({ fila, isErroDeRede, executar, esperar: (op) => op.tipo === "insert_venda" });
    expect(executar.mock.calls.map(([op]) => op.payload.id)).toEqual(["comanda"]);
    expect(r.esperando.map((op) => op.payload.id)).toEqual(["venda"]);
    expect(r.falhas).toEqual([]);
    expect(fila.listar().map((op) => [op.payload.id, op.retida ?? null])).toEqual([["venda", null]]);
  });

  it("esperar recebe a fila inteira, para a op que depende de outra esperar junto", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "venda" } });
    const esperar = vi.fn(() => true);
    await drenarFila({ fila, isErroDeRede, executar: vi.fn(), esperar });
    expect(esperar).toHaveBeenCalledWith(expect.objectContaining({ tipo: "insert_venda" }), [expect.objectContaining({ tipo: "insert_venda" })]);
  });

  it("a recusa da mensalidade para a passada e mantém a op e as seguintes, sem descartar nada", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "a" } });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "b" } });
    fila.enfileirar({ tipo: "insert_lancamento", payload: { id: "c" } });
    const executar = vi.fn(async (op) => (op.payload.id === "b" ? { error: recusaDaMensalidade } : { error: null }));
    const r = await drenarFila({ fila, isErroDeRede, executar });
    expect(executar).toHaveBeenCalledTimes(2);
    expect(r.esperandoMensalidade).toBe(true);
    expect(r.falhas).toEqual([]);
    expect(r.guardadas).toEqual([]);
    expect(fila.listar().map((op) => [op.payload.id, op.retida ?? null])).toEqual([["b", null], ["c", null]]);
  });

  it("conferirAntes roda uma vez, antes da primeira op que vai ao banco", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "outra-loja" }, __tenant: "T2" });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "espera" }, __tenant: "T1" });
    fila.enfileirar({ tipo: "insert", payload: { id: "a" }, __tenant: "T1" });
    fila.enfileirar({ tipo: "insert", payload: { id: "b" }, __tenant: "T1" });
    const ordem = [];
    const conferirAntes = vi.fn(async () => { ordem.push("conferir"); return { error: null }; });
    const executar = vi.fn(async (op) => { ordem.push(op.payload.id); return { error: null }; });
    const r = await drenarFila({
      fila, isErroDeRede, executar, conferirAntes, tenantAtual: "T1", esperar: (op) => op.tipo === "insert_venda",
    });
    expect(ordem).toEqual(["conferir", "a", "b"]);
    expect(r.enviadas).toBe(2);
  });

  it("sem nada para mandar ao banco (guardada, de outra loja ou esperando), não confere nada", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "outra-loja" }, __tenant: "T2" });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "espera" }, __tenant: "T1" });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "guardada" }, __tenant: "T1", retida: { motivo: "x" } });
    const conferirAntes = vi.fn(async () => ({ error: null }));
    const executar = vi.fn();
    await drenarFila({ fila, isErroDeRede, executar, conferirAntes, tenantAtual: "T1", esperar: (op) => op.payload.id === "espera" });
    expect(conferirAntes).not.toHaveBeenCalled();
    expect(executar).not.toHaveBeenCalled();
    expect(fila.tamanho()).toBe(3);
  });

  it("conferirAntes dizendo mensalidade: nenhuma op vai ao banco, nada sai da fila", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "update", payload: { id: "a" } });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "b" } });
    const executar = vi.fn();
    const r = await drenarFila({ fila, isErroDeRede, executar, conferirAntes: async () => ({ error: { pararNaMensalidade: true } }) });
    expect(executar).not.toHaveBeenCalled();
    expect(r.esperandoMensalidade).toBe(true);
    expect(fila.tamanho()).toBe(2);
  });

  it("conferirAntes sem rede para a passada como a rede, sem marcar a mensalidade", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "a" } });
    const executar = vi.fn();
    const r = await drenarFila({ fila, isErroDeRede, executar, conferirAntes: async () => ({ error: erroRede }) });
    expect(executar).not.toHaveBeenCalled();
    expect(r.esperandoMensalidade).toBe(false);
    expect(fila.tamanho()).toBe(1);
  });

  it("conferirAntes com outra falha (a função ainda não existe) não trava a fila", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "a" } });
    const executar = vi.fn(async () => ({ error: null }));
    const r = await drenarFila({
      fila, isErroDeRede, executar,
      conferirAntes: async () => ({ error: { code: "PGRST202", message: "Could not find the function" } }),
    });
    expect(executar).toHaveBeenCalledTimes(1);
    expect(r.enviadas).toBe(1);
    expect(r.esperandoMensalidade).toBe(false);
    expect(fila.tamanho()).toBe(0);
  });

  it("conta por motivo quantas vezes a op foi guardada e diz se é a primeira daquele motivo", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "v" } });
    let recusa = { code: "XX000", message: "recusada", guardarNaFila: true, motivoGuardada: "venda_recusada" };
    const executar = vi.fn(async () => ({ error: recusa }));
    const liberar = () => fila.atualizarPorUid(fila.listar()[0].uid, { retida: null });

    const primeira = await drenarFila({ fila, isErroDeRede, executar });
    expect(primeira.guardadas.map((g) => g.primeiraVez)).toEqual([true]);
    expect(fila.listar()[0].guardadaPorMotivo).toEqual({ venda_recusada: 1 });
    liberar();
    const segunda = await drenarFila({ fila, isErroDeRede, executar });
    expect(segunda.guardadas.map((g) => g.primeiraVez)).toEqual([false]);
    expect(fila.listar()[0].guardadaPorMotivo).toEqual({ venda_recusada: 2 });
    // Outro motivo começa a própria contagem.
    recusa = { ...recusa, motivoGuardada: "conta_nao_fecha" };
    liberar();
    const terceira = await drenarFila({ fila, isErroDeRede, executar });
    expect(terceira.guardadas.map((g) => g.primeiraVez)).toEqual([true]);
    expect(fila.listar()[0].guardadaPorMotivo).toEqual({ venda_recusada: 2, conta_nao_fecha: 1 });
  });

  // Ajuste 1 da revisão (P-02 e A-01 da revisão de segurança): a guarda do
  // desconto (GMD01) contava como recusa da venda. Liberada e recusada por outro
  // motivo, a venda era dada como "recusada de novo" e o suporte nunca sabia.
  it("a guarda do desconto não conta como a primeira recusa de outro motivo", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "v" } });
    let recusa = { code: "GMD01", message: "desconto", guardarNaFila: true, motivoGuardada: "desconto_sem_autorizacao" };
    const executar = vi.fn(async () => ({ error: recusa }));

    const doDesconto = await drenarFila({ fila, isErroDeRede, executar });
    expect(doDesconto.guardadas.map((g) => g.primeiraVez)).toEqual([true]);
    fila.atualizarPorUid(fila.listar()[0].uid, { retida: null });
    recusa = { code: "23514", message: "recusada", guardarNaFila: true, motivoGuardada: "venda_recusada" };
    const recusada = await drenarFila({ fila, isErroDeRede, executar });
    expect(recusada.guardadas.map((g) => g.primeiraVez)).toEqual([true]);
    expect(fila.listar()[0].guardadaPorMotivo).toEqual({ desconto_sem_autorizacao: 1, venda_recusada: 1 });
  });
});

// Ajuste 1 da revisão (P-01 da revisão de segurança): a passada conferia a
// sessão só no começo. Se a caixa saísse no meio, o resto da fila ia ao banco
// sem login: a receita da venda que acabou de subir era descartada e a venda
// seguinte ficava recusada. Agora a passada para, sem carimbo e sem descarte.
describe("drenarFila, a sessão que acaba no meio da passada", () => {
  const filaDeDuasVendas = () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "venda-1" } });
    fila.enfileirar({ tipo: "insert_lancamento", payload: { id: "receita-1" } });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "venda-2" } });
    fila.enfileirar({ tipo: "insert_lancamento", payload: { id: "receita-2" } });
    return fila;
  };
  const semLogin = { code: "42501", message: 'new row violates row-level security policy for table "lancamentos"' };

  it("a caixa sai depois da primeira venda: o resto fica na fila como estava", async () => {
    const fila = filaDeDuasVendas();
    let logada = true;
    const executar = vi.fn(async (op) => {
      if (op.payload.id === "venda-1") { logada = false; return { error: null }; }
      return { error: semLogin };
    });
    const r = await drenarFila({ fila, isErroDeRede, executar, continuar: () => logada });
    expect(executar.mock.calls.map(([op]) => op.payload.id)).toEqual(["venda-1"]);
    expect(r.sessaoAcabou).toBe(true);
    expect(r.enviadas).toBe(1);
    expect(r.falhas).toEqual([]);
    expect(r.guardadas).toEqual([]);
    expect(fila.listar().map((op) => [op.payload.id, op.retida ?? null])).toEqual([
      ["receita-1", null], ["venda-2", null], ["receita-2", null],
    ]);
  });

  it("a recusa que chega depois que a sessão acabou não carimba nem descarta", async () => {
    const fila = filaDeDuasVendas();
    let logada = true;
    const executar = vi.fn(async () => {
      logada = false;
      return { error: { ...semLogin, guardarNaFila: true, motivoGuardada: "venda_recusada" } };
    });
    const r = await drenarFila({ fila, isErroDeRede, executar, continuar: () => logada });
    expect(executar).toHaveBeenCalledTimes(1);
    expect(r.sessaoAcabou).toBe(true);
    expect(r.falhas).toEqual([]);
    expect(r.guardadas).toEqual([]);
    expect(fila.tamanho()).toBe(4);
    expect(fila.listar().every((op) => !op.retida && !op.guardadaPorMotivo)).toBe(true);
  });

  it("sem sessão desde o começo, nem a pergunta da mensalidade roda", async () => {
    const fila = filaDeDuasVendas();
    const conferirAntes = vi.fn(async () => ({ error: null }));
    const executar = vi.fn();
    const r = await drenarFila({ fila, isErroDeRede, executar, conferirAntes, continuar: () => false });
    expect(conferirAntes).not.toHaveBeenCalled();
    expect(executar).not.toHaveBeenCalled();
    expect(r.sessaoAcabou).toBe(true);
    expect(fila.tamanho()).toBe(4);
  });

  it("a sessão que acaba durante a pergunta não manda nada nem marca a mensalidade", async () => {
    const fila = filaDeDuasVendas();
    let logada = true;
    const conferirAntes = vi.fn(async () => { logada = false; return { error: { pararNaMensalidade: true } }; });
    const executar = vi.fn();
    const r = await drenarFila({ fila, isErroDeRede, executar, conferirAntes, continuar: () => logada });
    expect(executar).not.toHaveBeenCalled();
    expect(r.sessaoAcabou).toBe(true);
    expect(r.esperandoMensalidade).toBe(false);
  });

  it("diz se a pergunta rodou na passada", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "espera" } });
    const conferirAntes = vi.fn(async () => ({ error: null }));
    const soEspera = await drenarFila({ fila, isErroDeRede, executar: vi.fn(), conferirAntes, esperar: () => true });
    expect(soEspera.conferiu).toBe(false);
    const sobe = await drenarFila({ fila, isErroDeRede, executar: vi.fn(async () => ({ error: null })), conferirAntes });
    expect(sobe.conferiu).toBe(true);
  });
});

// Ajuste 1 da revisão (menor 1): uma op que fazia o executar lançar (a venda
// sem os dados, numa fila corrompida) escapava do drenarFila antes do
// removerPorUid: o que já tinha subido ficava na fila e subia de novo a cada
// passada, e nada depois da op ruim saía.
describe("drenarFila, op que faz o executar lançar", () => {
  it("vira a recusa daquela op (o destino de hoje), e a fila segue", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "a" } });
    fila.enfileirar({ tipo: "update", payload: { id: "ruim" } });
    fila.enfileirar({ tipo: "insert", payload: { id: "c" } });
    const executar = vi.fn(async (op) => {
      if (op.payload.id === "ruim") throw new TypeError("Cannot read properties of null (reading 'id')");
      return { error: null };
    });
    const r = await drenarFila({ fila, isErroDeRede, executar });
    expect(executar).toHaveBeenCalledTimes(3);
    expect(r.enviadas).toBe(2);
    expect(r.falhas.map(({ op, error }) => [op.payload.id, error.message])).toEqual([
      ["ruim", "Cannot read properties of null (reading 'id')"],
    ]);
    expect(fila.tamanho()).toBe(0);
  });

  it("a resposta sem forma também é recusa, nunca sucesso", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "a" } });
    const r = await drenarFila({ fila, isErroDeRede, executar: vi.fn(async () => undefined) });
    expect(r.enviadas).toBe(0);
    expect(r.falhas).toHaveLength(1);
  });

  it("recusaDaExcecao escolhe o destino: a venda fica guardada", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "venda" } });
    fila.enfileirar({ tipo: "insert", payload: { id: "c" } });
    const executar = vi.fn(async (op) => {
      if (op.tipo === "insert_venda") throw new TypeError("quebrou");
      return { error: null };
    });
    const recusaDaExcecao = vi.fn((op, erro) => ({ message: erro.message, guardarNaFila: true, motivoGuardada: "venda_recusada" }));
    const r = await drenarFila({ fila, isErroDeRede, executar, recusaDaExcecao });
    expect(recusaDaExcecao).toHaveBeenCalledWith(expect.objectContaining({ tipo: "insert_venda" }), expect.any(TypeError));
    expect(r.guardadas).toHaveLength(1);
    expect(fila.listar().map((op) => [op.payload.id, op.retida?.motivo ?? null])).toEqual([["venda", "venda_recusada"]]);
  });

  it("a exceção de rede para a passada como a rede", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert", payload: { id: "a" } });
    fila.enfileirar({ tipo: "insert", payload: { id: "b" } });
    const executar = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
    const r = await drenarFila({ fila, isErroDeRede, executar });
    expect(executar).toHaveBeenCalledTimes(1);
    expect(r.falhas).toEqual([]);
    expect(fila.tamanho()).toBe(2);
  });
});

// Ajuste 2 da revisão da rodada 212: uma entrada que não é operação (um null na
// fila editada à mão ou corrompida) estourava no `op.retida`, fora do
// try/catch, a cada passada, e a comanda de depois nunca subia.
describe("drenarFila, entrada que não é operação", () => {
  it("com a fila [null, update], a comanda sobe e a passada não lança", async () => {
    const storage = criarStorage();
    storage.setItem(CHAVE_FILA_PENDING, JSON.stringify([null, { uid: "u-1", tipo: "update", id: "comanda-3", changes: { total: 30 } }]));
    const fila = criarFila({ storage });
    const executar = vi.fn(async () => ({ error: null }));
    const r = await drenarFila({ fila, isErroDeRede, executar });
    expect(executar).toHaveBeenCalledTimes(1);
    expect(executar).toHaveBeenCalledWith(expect.objectContaining({ id: "comanda-3" }));
    expect(r.enviadas).toBe(1);
    expect(fila.tamanho()).toBe(0);
  });

  it("a fila não lista nem conta o que não é operação, e remover e atualizar não quebram", () => {
    const storage = criarStorage();
    storage.setItem(CHAVE_FILA_PENDING, JSON.stringify([null, 7, "x", { uid: "u-1", tipo: "insert" }, null]));
    const fila = criarFila({ storage });
    expect(fila.tamanho()).toBe(1);
    expect(fila.listar()).toEqual([{ uid: "u-1", tipo: "insert" }]);
    expect(() => fila.atualizarPorUid("u-1", { retida: { motivo: "m" } })).not.toThrow();
    expect(fila.listar()).toEqual([{ uid: "u-1", tipo: "insert", retida: { motivo: "m" } }]);
    expect(() => fila.removerPorUid(new Set(["u-1"]))).not.toThrow();
    expect(fila.tamanho()).toBe(0);
  });
});

// Rodada 347: quem muda a mesa com a passada em curso atualiza a operação na fila. A passada lia a fila uma vez só, no começo, e
// mandava a mesa velha da cópia por cima da nova, já gravada.
describe("drenarFila, operação que muda na fila com a passada em curso", () => {
  const mesas = [["a", "1"], ["b", "7"]];
  const montar = () => {
    const fila = criarFila({ storage: criarStorage() });
    for (const [id, mesa] of mesas) fila.enfileirar({ tipo: "update", id, changes: { mesa } });
    return fila;
  };

  it("vai como está na fila na vez dela", async () => {
    const fila = montar();
    const foram = [];
    const r = await drenarFila({ fila, isErroDeRede, executar: async (op) => {
      foram.push([op.id, op.changes.mesa]);
      if (op.id === "a") fila.atualizarPorUid(fila.listar()[1].uid, { changes: { mesa: "8" } });
      return { error: null };
    } });
    expect(foram).toEqual([["a", "1"], ["b", "8"]]);
    expect(r.enviadas).toBe(2);
    expect(fila.tamanho()).toBe(0);
  });

  it("e a que mudou durante a pergunta da mensalidade também", async () => {
    const fila = montar();
    const executar = vi.fn(async () => ({ error: null }));
    await drenarFila({ fila, isErroDeRede, executar, conferirAntes: async () => { fila.atualizarPorUid(fila.listar()[0].uid, { changes: { mesa: "3" } }); } });
    expect(executar.mock.calls.map(([op]) => op.changes.mesa)).toEqual(["3", "7"]);
  });
});
