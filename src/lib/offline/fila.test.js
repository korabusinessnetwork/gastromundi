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
    expect(resultado).toEqual({ enviadas: 2, falhas: [], guardadas: [], esperando: [], esperandoMensalidade: false, restantes: 0 });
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

  it("conta quantas vezes a op foi guardada e diz se é a primeira", async () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "v" } });
    const recusa = { code: "XX000", message: "recusada", guardarNaFila: true, motivoGuardada: "venda_recusada" };
    const executar = vi.fn(async () => ({ error: recusa }));
    const primeira = await drenarFila({ fila, isErroDeRede, executar });
    expect(primeira.guardadas.map((g) => g.primeiraVez)).toEqual([true]);
    expect(fila.listar()[0].guardadaVezes).toBe(1);
    fila.atualizarPorUid(fila.listar()[0].uid, { retida: null });
    const segunda = await drenarFila({ fila, isErroDeRede, executar });
    expect(segunda.guardadas.map((g) => g.primeiraVez)).toEqual([false]);
    expect(fila.listar()[0].guardadaVezes).toBe(2);
  });
});
