// @vitest-environment jsdom
//
// Rodada 342, ajuste 3 da revisão (A-1). O link do provedor cai com o celular dizendo que há internet, e o que o
// garçom lança vai para a fila. O link volta, mas a fila só tenta de minuto em minuto. Transferir nesse intervalo
// apagava o pedido, sem nenhum aviso: a comanda ficava sem item no banco, saía das abertas, e a Picanha subia para uma
// comanda que não existia mais.
//
// No provedor e na fila de verdade. O banco falso faz o que as funções da migration 20270521 fazem (cenário 210).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";

const banco = vi.hoisted(() => ({}));

const mockSupabase = vi.hoisted(() => {
  const SEM_REDE = { message: "TypeError: Failed to fetch" };
  const total = (items) => items.reduce((s, i) => s + i.price * i.qty, 0);
  const achar = (id) => banco.comandas.find((c) => c.id === id);
  const consulta = (fn) => {
    const b = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "single", "gte", "lte", "not", "or", "range"]) b[m] = (...a) => { if (m === "eq") b.id = a[1]; return b; };
    b.in = (_c, ids) => { b.ids = ids; return b; };
    b.contains = (_c, texto) => { [{ chave: b.chave }] = JSON.parse(texto); return b; };
    b.maybeSingle = () => { b.umaSo = true; return b; };
    b.then = (ok, falha) => Promise.resolve().then(() => (banco.online ? fn(b) : { data: null, error: SEM_REDE })).then(ok, falha);
    return b;
  };
  const transferir = ({ p_origem_id, p_itens, p_destino_id, p_destino_nome, p_transferencia: chave }) => {
    const origem = achar(p_origem_id);
    if (!origem) return { data: null, error: { code: "P0002", message: "Esta comanda não está mais aberta." } };
    if (p_itens.some(({ uid, qty }) => !origem.items.some((i) => i.uid === uid && i.qty >= qty))) {
      return { data: null, error: { code: "GMC03", message: "Um dos itens já saiu ou mudou em outro aparelho." } };
    }
    const destino = p_destino_id ? achar(p_destino_id) : { id: "nova", comanda: p_destino_nome, status: "open", items: [], chaves: [] };
    if (!destino) return { data: null, error: { code: "P0002", message: "A comanda de destino não está mais aberta." } };
    if (!p_destino_id) banco.comandas.push(destino);
    for (const { uid, qty } of p_itens) {
      const linha = origem.items.find((i) => i.uid === uid);
      destino.items.push({ ...linha, uid: `${uid}-la`, qty });
      linha.qty -= qty;
    }
    origem.items = origem.items.filter((i) => i.qty > 0);
    for (const c of [origem, destino]) { c.total = total(c.items); c.chaves = [...(c.chaves ?? []), chave]; }
    if (origem.items.length === 0) banco.comandas = banco.comandas.filter((c) => c !== origem);
    return { data: structuredClone({ transferido: true, ja_feita: false, autorizado_por: "Gil", origem: origem.items.length ? origem : null, destino }), error: null };
  };
  return {
    from: (tabela) => ({
      select: () => {
        const b = consulta(({ ids, chave, umaSo, id }) => {
          if (tabela !== "pending") return { data: [], error: null };
          const linhas = banco.comandas.filter((c) => (ids ? ids.includes(c.id) : chave ? c.chaves?.includes(chave) : true));
          return { data: structuredClone(umaSo ? linhas.find((c) => c.id === id) ?? null : linhas), error: null };
        });
        if (tabela === "users") b.single = () => Promise.resolve({ data: banco.perfil, error: null });
        return b;
      },
      insert: (linha) => consulta(() => { banco.comandas.push(structuredClone(linha)); return { data: null, error: null }; }),
      upsert: (linha) => consulta(() => { if (tabela === "pending" && !achar(linha.id)) banco.comandas.push(structuredClone(linha)); return { data: null, error: null }; }),
      update: () => consulta(() => ({ data: [], error: null })),
      delete: () => consulta(() => ({ data: [], error: null })),
    }),
    rpc: (nome, args) => ({ then: (ok, falha) => Promise.resolve().then(() => {
      if (!banco.online) return { data: null, error: SEM_REDE };
      if (nome === "assinatura_atual_ativa") return { data: banco.emDia, error: null };
      if (nome === "gravar_itens_comanda") {
        // A gravação que demora: o banco só a faz quando o teste soltar.
        if (banco.segurarGravacao) { const espera = banco.segurarGravacao; banco.segurarGravacao = null; return espera.then(() => mockSupabase.rpc(nome, args)); }
        const comanda = achar(args.p_id);
        banco.gravacoes.push(comanda ? "gravou" : "nula");
        // A que já saiu das abertas: a função devolve nulo, sem erro.
        if (!comanda) return { data: null, error: null };
        const conhecidos = [...args.p_base_uids, ...args.p_items.map((i) => i.uid)];
        comanda.items = structuredClone([...args.p_items, ...comanda.items.filter((i) => !conhecidos.includes(i.uid))]);
        comanda.total = total(comanda.items);
        return { data: { items: structuredClone(comanda.items), total: comanda.total, houve_mescla: false }, error: null };
      }
      if (nome === "transferir_itens_comanda") {
        banco.transferencias += 1;
        const resposta = transferir(args);
        // O banco transferiu, e o link caiu antes de a resposta chegar.
        if (banco.perderAResposta) { banco.online = false; return { data: null, error: SEM_REDE }; }
        return resposta;
      }
      return { data: null, error: null };
    }).then(ok, falha) }),
    channel: () => { const ch = { on: () => ch, subscribe: () => ch }; return ch; },
    removeChannel: () => {},
    auth: {
      getSession: () => Promise.resolve({ data: { session: banco.sessao } }),
      signOut: () => Promise.resolve({ error: null }),
      signInWithPassword: () => Promise.resolve({ data: {}, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  };
});

vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })), moduloHabilitado: () => true, addonHabilitado: () => false,
}));

import { AppProvider } from "@/context/AppContext";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, TOKEN_DE_TESTE } from "@/test/sessaoDeTeste";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { PEDIDO_NA_FILA, textoDeEsperarAResposta } from "@/features/comandas/regras/transferirItens";

const GARCOM = { id: 3, name: "Gabi", username: "gabi", role: "garcom", auth_id: "auth-gabi", permissions: null };
const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16, qty: 3 };
const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1 };
const PICANHA = { uid: "p1", id: 8, name: "Picanha", price: 120, qty: 1 };
const TUDO = [CERVEJA, BATATA, PICANHA];

let app;
const respirar = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => {}); };
const naFila = () => filaOffline.listar().map((op) => op.tipo);
const resumo = (c) => c && c.items.map((i) => `${i.name}×${i.qty}`).join(" | ");
const naTela = (id) => resumo(app.current.pending.find((c) => c.id === id));
const noBanco = (id) => resumo(banco.comandas.find((c) => c.id === id));
const picanhasNoBanco = () => banco.comandas.flatMap((c) => c.items).filter((i) => i.name === "Picanha").length;
const lancar = (id, linhas, base) => act(async () => { app.ultimo = await app.current.updatePending(id, { items: [...base, ...linhas], total: 0 }, { baseItems: base }); });
const levar = async (id, itens, destino = { id: "c6" }) => {
  let r;
  await act(async () => {
    r = await app.current.transferirItens(app.current.pending.find((c) => c.id === id), { itens: itens.map(({ uid, qty }) => ({ uid, qty })), destino, senha: "1234", chave: "k1" });
  });
  return r;
};
const conferir = async () => {
  let r;
  await act(async () => { r = await app.current.conferirTransferencia({ id: "c5", comanda: "5" }, { destino: { id: "c6" }, chave: "k1" }); });
  return r;
};

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  Object.assign(banco, {
    online: true, emDia: true, perfil: GARCOM, sessao: { access_token: TOKEN_DE_TESTE, user: { id: GARCOM.auth_id } }, transferencias: 0, gravacoes: [], perderAResposta: false, segurarGravacao: null,
    comandas: [
      { id: "c5", comanda: "5", status: "open", items: structuredClone([CERVEJA, BATATA]), total: 68 },
      { id: "c6", comanda: "6", status: "open", items: [], total: 0 },
    ],
  });
  guardarTokenDeTeste();
  app = { current: null };
  function Sonda() { app.current = useContextoCompleto(); return null; }
  render(<AppProvider><Sonda /></AppProvider>);
  await respirar();
});
afterEach(() => { vi.useRealTimers(); });

// Integração da rodada: o pedido que ainda está a caminho do banco não está na fila, e se perdia do mesmo jeito.
describe("transferir com um pedido deste celular ainda a caminho do banco", () => {
  let soltar;
  let lancamento;
  const comecarALancar = async () => {
    banco.segurarGravacao = new Promise((r) => { soltar = r; });
    await act(async () => {
      lancamento = app.current.updatePending("c5", { items: TUDO, total: 188 }, { baseItems: [CERVEJA, BATATA] });
    });
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1 | Picanha×1");
    expect(naFila()).toEqual([]);
  };
  const pedirParaLevar = (itens) => app.current.transferirItens(app.current.pending.find((c) => c.id === "c5"), {
    itens: itens.map(({ uid, qty }) => ({ uid, qty })), destino: { id: "c6" }, senha: "1234", chave: "k1",
  });

  it("a transferência espera o pedido chegar, e a Picanha vai junto", async () => {
    await comecarALancar();
    let resposta;
    await act(async () => { resposta = pedirParaLevar(TUDO); });
    expect(banco.transferencias).toBe(0);
    await act(async () => { soltar(); });
    let r;
    await act(async () => { r = await resposta; });
    expect(r).toMatchObject({ error: null, origemSaiu: true });
    expect((await lancamento).error).toBeNull();
    expect(noBanco("c6")).toBe("Cerveja×3 | Batata×1 | Picanha×1");
    expect(banco.gravacoes).toEqual(["gravou"]);
  });

  it("o pedido que cai no caminho vai para a fila, sobe, e só então a transferência sai", async () => {
    await comecarALancar();
    let resposta;
    await act(async () => { resposta = pedirParaLevar([CERVEJA, BATATA]); });
    banco.online = false;
    await act(async () => { soltar(); });
    let r;
    await act(async () => { r = await resposta; });
    expect(r.error).toMatchObject({ code: "pedido_na_fila", message: PEDIDO_NA_FILA });
    expect(naFila()).toEqual(["update_itens"]);
    banco.online = true;
    expect(await levar("c5", [CERVEJA, BATATA])).toMatchObject({ error: null, origemSaiu: false });
    expect(noBanco("c5")).toBe("Picanha×1");
  });

  it("o pedido que não chega nunca não prende a tela: a transferência não sai, e diz por quê", async () => {
    await comecarALancar();
    vi.useFakeTimers();
    let resposta;
    await act(async () => { resposta = pedirParaLevar(TUDO); await vi.advanceTimersByTimeAsync(60_000); });
    expect((await resposta).error).toMatchObject({ code: "pedido_na_fila", message: PEDIDO_NA_FILA });
    expect(banco.transferencias).toBe(0);
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1");
  });

  it("o pedido a caminho de outra comanda não segura", async () => {
    banco.comandas.push({ id: "c7", comanda: "7", status: "open", items: [], total: 0 });
    banco.segurarGravacao = new Promise((r) => { soltar = r; });
    await act(async () => { app.current.updatePending("c7", { items: [PICANHA], total: 120 }, { baseItems: [] }); });
    expect(await levar("c5", [BATATA])).toMatchObject({ error: null });
    await act(async () => { soltar(); });
  });
});

/** A Picanha lançada com o link caído, e o celular dizendo que há internet. O link volta. */
async function picanhaNaFila() {
  banco.online = false;
  await lancar("c5", [PICANHA], [CERVEJA, BATATA]);
  await respirar();
  expect(naFila()).toEqual(["update_itens"]);
  expect(naTela("c5")).toBe("Cerveja×3 | Batata×1 | Picanha×1");
  banco.online = true;
}

describe("transferir com um pedido deste celular ainda na fila", () => {
  beforeEach(picanhaNaFila);

  it("levar tudo: a Picanha sobe antes, e vai junto para a outra comanda", async () => {
    expect(await levar("c5", TUDO)).toMatchObject({ error: null, origemSaiu: true });
    expect(naFila()).toEqual([]);
    expect(noBanco("c5")).toBeUndefined();
    expect(noBanco("c6")).toBe("Cerveja×3 | Batata×1 | Picanha×1");
    expect(naTela("c6")).toBe("Cerveja×3 | Batata×1 | Picanha×1");
  });

  it("levar só os outros: a Picanha fica na comanda, que não sai das abertas", async () => {
    expect(await levar("c5", [CERVEJA, BATATA])).toMatchObject({ error: null, origemSaiu: false });
    expect([noBanco("c5"), noBanco("c6")]).toEqual(["Picanha×1", "Cerveja×3 | Batata×1"]);
    expect(naTela("c5")).toBe("Picanha×1");
    expect(picanhasNoBanco()).toBe(1);
  });

  it("levar só uma parte: a Picanha não some da tela", async () => {
    await levar("c5", [BATATA]);
    expect(naTela("c5")).toBe("Cerveja×3 | Picanha×1");
    expect(noBanco("c5")).toBe("Cerveja×3 | Picanha×1");
    expect(naFila()).toEqual([]);
  });

  it("com o contador do aparelho em dia: nada mais aparece como enviando", async () => {
    expect(app.current.pendenciasDaSessao).toBe(1);
    await levar("c5", [BATATA]);
    expect(app.current.pendenciasDaSessao).toBe(0);
    expect(app.current.pendenciasOffline).toBe(0);
  });

  it("sem o link para subir, não transfere, e diz com verdade o que se está esperando", async () => {
    banco.online = false;
    expect(await levar("c5", TUDO)).toEqual({ error: { code: "pedido_na_fila", message: PEDIDO_NA_FILA } });
    expect(PEDIDO_NA_FILA).toBe("O pedido que você acabou de lançar ainda está sendo enviado, e a transferência espera por ele. Nada mudou, tente de novo em instantes.");
    expect(banco.transferencias).toBe(0);
    expect(naFila()).toEqual(["update_itens"]);
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1 | Picanha×1");
  });

  // Com a mensalidade em atraso, o banco devolve a gravação sem erro e sem gravar.
  it("com a mensalidade em atraso, o pedido não sai da fila como se tivesse sido enviado", async () => {
    banco.emDia = false;
    expect((await levar("c5", TUDO)).error.code).toBe("pedido_na_fila");
    expect(naFila()).toEqual(["update_itens"]);
    expect(banco.gravacoes).toEqual([]);
  });

  it("o que espera o caixa não segura a transferência: ele não sobe com este login", async () => {
    const [{ uid }] = filaOffline.listar();
    filaOffline.atualizarPorUid(uid, { retida: { motivo: "espera_o_caixa" } });
    expect((await levar("c5", [BATATA])).error).toBeNull();
    expect(filaOffline.listar()).toHaveLength(1);
  });
});

describe("transferir para, ou de, uma comanda aberta neste celular e ainda na fila", () => {
  beforeEach(async () => {
    banco.online = false;
    await act(async () => { await app.current.addPending({ id: "c20", comanda: "20", status: "open", items: [{ ...CERVEJA, uid: "u20" }], total: 48 }); });
    await respirar();
    expect(naFila()).toEqual(["insert"]);
    banco.online = true;
  });

  it("de onde os itens saem: a comanda sobe antes, e a transferência acontece", async () => {
    expect((await levar("c20", [{ uid: "u20", qty: 1 }])).error).toBeNull();
    expect([naTela("c20"), naTela("c6")]).toEqual(["Cerveja×2", "Cerveja×1"]);
    expect(naFila()).toEqual([]);
  });

  it("para onde os itens vão, também", async () => {
    expect((await levar("c5", [BATATA], { id: "c20" })).error).toBeNull();
    expect([noBanco("c5"), noBanco("c20")]).toEqual(["Cerveja×3", "Cerveja×3 | Batata×1"]);
  });

  it("sem o link, ela não sai da tela como se tivesse fechado em outro aparelho", async () => {
    banco.online = false;
    expect((await levar("c20", [{ uid: "u20", qty: 1 }])).error.code).toBe("pedido_na_fila");
    expect(naTela("c20")).toBe("Cerveja×3");
  });
});

describe("a comanda que deve a resposta de uma transferência", () => {
  // O banco transferiu, a 5 ficou sem item e saiu das abertas. A tela ainda não sabe.
  beforeEach(async () => {
    banco.perderAResposta = true;
    expect((await levar("c5", [CERVEJA, BATATA])).error.code).toBe("sem_confirmacao");
    banco.perderAResposta = false;
    expect(noBanco("c5")).toBeUndefined();
  });

  it("não recebe pedido enquanto não se sabe: ele subiria para uma comanda que não existe mais", async () => {
    await lancar("c5", [PICANHA], [CERVEJA, BATATA]);
    expect(app.ultimo).toEqual({ error: { code: "espera_a_transferencia", message: textoDeEsperarAResposta("5") } });
    expect(textoDeEsperarAResposta("5")).toBe("Ainda não se sabe se os itens da Comanda 5 mudaram de comanda, e o que for lançado nela agora pode se perder. Espere a internet voltar, ou deixe o pedido em espera.");
    expect(naFila()).toEqual([]);
    // Nem mostra a Picanha como lançada.
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1");
  });

  it("as outras comandas recebem, também a de destino, e o pedido não some da tela quando a resposta chega", async () => {
    await lancar("c6", [PICANHA], []);
    expect(app.ultimo).toMatchObject({ error: null, offline: true });
    banco.online = true;
    expect(await conferir()).toMatchObject({ error: null, origemSaiu: true });
    // O banco ainda não tem a Picanha, e a tela continua mostrando.
    expect(naTela("c6")).toBe("Cerveja×3 | Batata×1 | Picanha×1");
    expect(noBanco("c6")).toBe("Cerveja×3 | Batata×1");
  });

  it("com a internet de volta, lançar nela confere antes: a que saiu das abertas é dita, e nada se perde calado", async () => {
    banco.online = true;
    await lancar("c5", [PICANHA], [CERVEJA, BATATA]);
    expect(app.ultimo.error.code).toBe("comanda_fechada");
    expect(naTela("c5")).toBeUndefined();
    expect(banco.gravacoes).toEqual([]);
  });
});

describe("a resposta chega, e a comanda pode receber de novo", () => {
  it("se a transferência não aconteceu, o pedido entra, conferido antes", async () => {
    // O pedido nem chegou ao banco.
    const chegou = mockSupabase.rpc;
    mockSupabase.rpc = (nome, args) => (nome === "transferir_itens_comanda" ? { then: (ok) => { banco.online = false; return Promise.resolve({ data: null, error: { message: "TypeError: Failed to fetch" } }).then(ok); } } : chegou(nome, args));
    try {
      expect((await levar("c5", [CERVEJA, BATATA])).error.code).toBe("sem_confirmacao");
    } finally { mockSupabase.rpc = chegou; }
    banco.online = true;
    await lancar("c5", [PICANHA], [CERVEJA, BATATA]);
    expect(app.ultimo).toEqual({ error: null });
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1 | Picanha×1");
  });

  it("e depois de uma transferência respondida, a comanda recebe como sempre", async () => {
    await levar("c5", [BATATA]);
    await lancar("c5", [PICANHA], [CERVEJA]);
    expect(app.ultimo).toEqual({ error: null });
    expect(noBanco("c5")).toBe("Cerveja×3 | Picanha×1");
  });
});
