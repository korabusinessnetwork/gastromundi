// @vitest-environment jsdom
//
// Rodada 342, ajuste 1 da revisão. O caixa cobra uma comanda sem internet e sai, e um garçom entra no mesmo
// aparelho. A exclusão da comanda paga, que o banco recusa ao garçom (GMC09), espera na fila até um caixa
// entrar ali, e até lá ela aparece aberta para o salão. O que for lançado nela para o cliente seguinte não
// pode sair junto quando a exclusão subir: era venda perdida, sem aviso.
//
// O caminho inteiro, no provedor e na fila de verdade. O banco falso faz o que a migration 20270521 faz
// (provado no cenário 210, bloco 18): recusa ao garçom, e tira só as linhas que o aparelho conhecia.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";

const banco = vi.hoisted(() => ({}));

const mockSupabase = vi.hoisted(() => {
  const SEM_REDE = { message: "TypeError: Failed to fetch" };
  const consulta = (fn) => {
    const b = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "in", "single", "maybeSingle", "gte", "lte", "not", "or", "range"]) {
      b[m] = (...args) => { if (m === "eq") b.id = args[1]; if (m === "maybeSingle") b.umaSo = true; return b; };
    }
    b.then = (ok, falha) => Promise.resolve().then(() => (banco.online ? fn(b) : { data: null, error: SEM_REDE })).then(ok, falha);
    return b;
  };
  const GMC09 = { code: "GMC09", message: "O garçom não apaga comanda com item lançado. Chame o caixa, o gerente ou o administrador." };
  const total = (items) => items.reduce((s, i) => s + i.price * i.qty, 0);
  return {
    from: (tabela) => ({
      select: () => {
        const b = consulta(({ umaSo, id }) => {
          const linhas = tabela === "pending" ? structuredClone(banco.comandas) : [];
          return { data: umaSo ? linhas.find((c) => c.id === id) ?? null : linhas, error: null };
        });
        if (tabela === "users") b.single = () => Promise.resolve({ data: banco.perfil, error: null });
        return b;
      },
      insert: () => consulta(() => ({ data: null, error: null })),
      upsert: () => consulta(() => ({ data: null, error: null })),
      update: () => consulta(() => ({ data: [], error: null })),
      delete: () => consulta((b) => {
        if (tabela !== "pending") return { data: null, error: null };
        if (banco.perfil.role === "garcom") return { data: null, error: GMC09 };
        const saiu = banco.comandas.filter((c) => c.id === b.id);
        banco.comandas = banco.comandas.filter((c) => c.id !== b.id);
        return { data: saiu.map(({ id }) => ({ id })), error: null };
      }),
    }),
    rpc: (nome, args) => ({ then: (ok, falha) => Promise.resolve().then(() => {
      if (!banco.online) return { data: null, error: SEM_REDE };
      if (nome === "assinatura_atual_ativa") return { data: true, error: null };
      const comanda = banco.comandas.find((c) => c.id === args.p_id);
      if (nome === "gravar_itens_comanda" && comanda) {
        const enviados = args.p_items.map((i) => i.uid);
        if (banco.perfil.role === "garcom" && comanda.items.some((i) => args.p_base_uids.includes(i.uid) && !enviados.includes(i.uid))) {
          return { data: null, error: { ...GMC09, message: "O garçom não tira nem diminui item já lançado." } };
        }
        const conhecidos = [...args.p_base_uids, ...args.p_items.map((i) => i.uid)];
        comanda.items = [...args.p_items, ...comanda.items.filter((i) => !conhecidos.includes(i.uid))];
        comanda.total = total(comanda.items);
        return { data: { items: comanda.items, total: comanda.total, houve_mescla: true }, error: null };
      }
      if (nome === "excluir_comanda_conferida") {
        if (banco.semAFuncao) return { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
        if (banco.semRedeNaExclusao) return { data: null, error: SEM_REDE };
        banco.exclusoes += 1;
        if (banco.perfil.role === "garcom") return { data: null, error: GMC09 };
        if (!comanda) return { data: { saiu: false, comanda: null }, error: null };
        if (comanda.chaves?.includes(args.p_chave)) return { data: { saiu: false, comanda: structuredClone(comanda) }, error: null };
        comanda.chaves = [...(comanda.chaves ?? []), args.p_chave];
        comanda.items = comanda.items.filter((i) => !args.p_linhas.some((l) => l.uid === i.uid));
        comanda.total = total(comanda.items);
        if (comanda.items.length > 0) return { data: { saiu: false, comanda: structuredClone(comanda) }, error: null };
        banco.comandas = banco.comandas.filter((c) => c !== comanda);
        return { data: { saiu: true, comanda: null }, error: null };
      }
      return { data: null, error: null };
    }).then(ok, falha) }),
    channel: () => { const ch = { on: () => ch, subscribe: () => ch }; return ch; },
    removeChannel: () => {},
    auth: {
      getSession: () => Promise.resolve({ data: { session: banco.sessao } }),
      signOut: () => Promise.resolve({ error: null }),
      signInWithPassword: () => Promise.resolve(banco.proximoLogin),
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
import { reportarFalha } from "@/lib/observabilidade";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE, TOKEN_DE_TESTE } from "@/test/sessaoDeTeste";
import { useContextoCompleto } from "@/test/contextoCompleto";

const GARCOM = { id: 3, name: "Gabi", username: "gabi", role: "garcom", auth_id: "auth-gabi", permissions: null };
const CAIXA = { id: 2, name: "Carla", username: "carla", role: "caixa", auth_id: "auth-carla", permissions: null };
const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16, qty: 3 };
const PICANHA = { uid: "p1", id: 8, name: "Picanha", price: 120, qty: 1 };

let onLineOriginal, app, relogio, desmontar;
const respirar = async (n = 10) => { for (let i = 0; i < n; i++) await act(async () => {}); };
async function rede(ligada) {
  banco.online = ligada;
  await act(async () => { window.dispatchEvent(new Event(ligada ? "online" : "offline")); });
  await respirar();
}
async function trocarPara(perfil) {
  await act(async () => { await app.current.logout(); });
  await respirar(3);
  Object.assign(banco, {
    perfil, sessao: { access_token: TOKEN_DE_TESTE, user: { id: perfil.auth_id } },
    proximoLogin: { data: { user: { id: perfil.auth_id }, session: { access_token: TOKEN_DE_TESTE } }, error: null },
  });
  guardarTokenDeTeste();
  await act(async () => { await app.current.login(perfil.username, "senha"); });
  await respirar();
}
async function abrir() {
  app = { current: null };
  function Sonda() { app.current = useContextoCompleto(); return null; }
  ({ unmount: desmontar } = render(<AppProvider><Sonda /></AppProvider>));
  await respirar();
}
/** F5 sem internet: a página sai, e volta com o que o aparelho guardou. */
async function reabrirSemInternet() {
  await rede(false);
  act(() => { window.dispatchEvent(new Event("pagehide")); });
  desmontar();
  // A abertura confere se o login guardado é o de quem estava na aba.
  const token = tokenDe({ tenantId: TENANT_DE_TESTE, cargo: banco.perfil.role, authId: banco.perfil.auth_id });
  banco.sessao = { access_token: token, user: { id: banco.perfil.auth_id } };
  guardarTokenDeTeste(token);
  await abrir();
  expect(app.current.abriuSemInternet).toBe(true);
}
const naTela = () => app.current.pending.find((c) => c.id === "c5");
const naFila = () => filaOffline.listar().map((op) => op.tipo);
const abertasNaTela = () => app.current.pending.map((c) => c.comanda).sort();
/** O tempo real caiu e voltou: é a hora em que o app relê as comandas (D-14). */
const tempoRealVolta = async () => {
  await act(async () => { window.dispatchEvent(new Event("kora:tempo-real-voltou")); });
  await respirar();
};

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  Object.assign(banco, {
    online: true, semAFuncao: false, semRedeNaExclusao: false, exclusoes: 0, perfil: CAIXA, proximoLogin: null,
    sessao: { access_token: TOKEN_DE_TESTE, user: { id: CAIXA.auth_id } },
    comandas: [{ id: "c5", comanda: "5", status: "open", items: [CERVEJA], total: 48 }],
  });
  guardarTokenDeTeste();
  // O app guarda a função do relógio ao montar: para adiantá-lo, ela já tem de ser a espiada.
  relogio = vi.spyOn(Date, "now");
  onLineOriginal = Object.getOwnPropertyDescriptor(window.navigator, "onLine");
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => banco.online });
  await abrir();
  // O caixa cobra a comanda 5 sem internet: ela sai da tela dele, e a exclusão espera na fila.
  await rede(false);
  await act(async () => { await app.current.removePending("c5"); });
  expect(naTela()).toBeUndefined();
  expect(naFila()).toEqual(["delete"]);
});

afterEach(() => {
  relogio.mockRestore();
  if (onLineOriginal) Object.defineProperty(window.navigator, "onLine", onLineOriginal);
  else delete window.navigator.onLine;
});

describe("a comanda cobrada sem internet, e o cliente seguinte", () => {
  it("o garçom lança uma Picanha nela antes de o caixa entrar: a Picanha fica, e só o que foi pago sai", async () => {
    banco.online = true;
    await trocarPara(GARCOM);
    // A exclusão não é do garçom: espera, e a comanda paga aparece aberta.
    expect(naFila()).toEqual(["delete"]);
    expect(naTela().items).toHaveLength(1);
    await act(async () => { await app.current.updatePending("c5", { items: [CERVEJA, PICANHA], total: 168 }, { baseItems: [CERVEJA] }); });

    await trocarPara(CAIXA);
    expect(naFila()).toEqual([]);
    expect(banco.comandas).toMatchObject([{ id: "c5", items: [PICANHA], total: 120 }]);
    // E a tela deste aparelho mostra o que falta cobrar, sem esperar o tempo real.
    expect(naTela()).toMatchObject({ comanda: "5", items: [PICANHA], total: 120 });
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("outro aparelho lança enquanto a internet do caixa não volta: a comanda volta para a tela dele só com o que falta", async () => {
    banco.comandas[0].items = [CERVEJA, PICANHA];
    await rede(true);
    expect(naFila()).toEqual([]);
    expect(naTela()).toMatchObject({ items: [PICANHA], total: 120 });
  });

  it("sem nada novo, a comanda sai como sempre", async () => {
    await rede(true);
    expect(naFila()).toEqual([]);
    expect(banco.comandas).toEqual([]);
    expect(naTela()).toBeUndefined();
  });

  it("com o banco ainda sem a função, sobe como subia antes", async () => {
    banco.semAFuncao = true;
    await rede(true);
    expect(naFila()).toEqual([]);
    expect(banco.comandas).toEqual([]);
  });
});

// Ajuste 2 da revisão. O app só relê as comandas ao voltar se nada na fila ainda vai subir, para o que foi
// feito sem internet não sumir da tela. A exclusão que espera o caixa fica horas ali: com ela contando, a
// comanda paga em outro aparelho continuava aberta para o garçom, e o que ele lançava nela se perdia calado.
describe("o que espera o caixa não para a lista do garçom", () => {
  const COMANDA_12 = { id: "c12", comanda: "12", status: "open", items: [CERVEJA], total: 48 };

  beforeEach(async () => {
    banco.online = true;
    await trocarPara(GARCOM);
    expect(naFila()).toEqual(["delete"]);
  });

  it("o tempo real volta, e a lista é a do banco: entra a que abriu em outro aparelho, e sai a que foi paga lá", async () => {
    banco.comandas.push(COMANDA_12);
    await tempoRealVolta();
    expect(abertasNaTela()).toEqual(["12", "5"]);

    banco.comandas = banco.comandas.filter((c) => c.id !== "c12");
    await tempoRealVolta();
    expect(abertasNaTela()).toEqual(["5"]);
    expect(naFila()).toEqual(["delete"]);
  });

  it("e também ao voltar para o app, com o celular desbloqueado", async () => {
    banco.comandas.push(COMANDA_12);
    relogio.mockReturnValue(Date.now() + 10 * 60_000);
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    await respirar();
    expect(abertasNaTela()).toEqual(["12", "5"]);
  });

  it("a exclusão não vai ao banco a cada volta da fila enquanto o garçom está no aparelho, e sobe quando o caixa entra", async () => {
    const depoisDaRecusa = banco.exclusoes;
    await rede(false);
    await rede(true);
    expect(banco.exclusoes).toBe(depoisDaRecusa);
    expect(naFila()).toEqual(["delete"]);
    await trocarPara(CAIXA);
    expect(naFila()).toEqual([]);
    expect(banco.comandas).toEqual([]);
  });

  it("vale também para a linha inteira que o caixa transferiu sem internet, e ela sobe quando ele volta", async () => {
    banco.comandas.push({ id: "c6", comanda: "6", status: "open", items: [CERVEJA, PICANHA], total: 168 });
    await trocarPara(CAIXA);
    await rede(false);
    await act(async () => { await app.current.updatePending("c6", { items: [CERVEJA], total: 48 }, { baseItems: [CERVEJA, PICANHA] }); });
    banco.online = true;
    await trocarPara(GARCOM);
    expect(naFila()).toEqual(["update_itens"]);

    banco.comandas.push(COMANDA_12);
    await tempoRealVolta();
    expect(abertasNaTela()).toEqual(["12", "6"]);

    await trocarPara(CAIXA);
    expect(naFila()).toEqual([]);
    expect(banco.comandas.find((c) => c.id === "c6").items).toEqual([CERVEJA]);
  });

  it("o que o próprio garçom lançou e ainda não subiu continua segurando a lista: não some da tela dele", async () => {
    // O link caiu com o navegador dizendo que há internet: o lançamento vai para a fila.
    banco.online = false;
    await act(async () => { await app.current.updatePending("c5", { items: [CERVEJA, PICANHA], total: 168 }, { baseItems: [CERVEJA] }); });
    await respirar();
    expect(naFila()).toEqual(["delete", "update_itens"]);
    banco.online = true;
    await tempoRealVolta();
    expect(naTela().items).toEqual([CERVEJA, PICANHA]);
  });
});

// Ajuste 2 da revisão: a mesma comanda cobrada duas vezes sem internet. A segunda exclusão subia com as
// linhas da primeira, o banco respondia "já aconteceu", e a Picanha paga ficava aberta para cobrar de novo.
describe("duas exclusões da mesma comanda na fila", () => {
  // Desde o ajuste das revisões finais da rodada 348, a tela do caixa que entra já mostra só a Picanha: com a Cerveja, que foi
  // paga, ele a cobraria outra vez. A fila de quem atualizou o app no meio ainda pode ter a segunda com as duas linhas.
  it.each([
    ["só o que a tela mostra agora", undefined],
    ["as duas linhas, da versão de antes do app", { linhas: [CERVEJA, PICANHA] }],
  ])("cada uma leva o que ela conhecia, e a comanda paga pela segunda vez sai: %s", async (_oQue, opcoes) => {
    banco.online = true;
    await trocarPara(GARCOM);
    await act(async () => { await app.current.updatePending("c5", { items: [CERVEJA, PICANHA], total: 168 }, { baseItems: [CERVEJA] }); });
    // O caixa entra, e a internet cai antes de a exclusão subir. Ele cobra a 5 de novo, com a Picanha.
    banco.semRedeNaExclusao = true;
    await trocarPara(CAIXA);
    expect(naTela()).toMatchObject({ items: [PICANHA], total: 120 });
    await rede(false);
    await act(async () => { await app.current.removePending("c5", opcoes); });
    expect(naFila()).toEqual(["delete", "delete"]);
    expect(filaOffline.listar()[1].linhas.map(({ name }) => name)).toEqual(opcoes ? ["Cerveja", "Picanha"] : ["Picanha"]);

    banco.semRedeNaExclusao = false;
    await rede(true);
    expect(naFila()).toEqual([]);
    expect(banco.comandas).toEqual([]);
    expect(naTela()).toBeUndefined();
    expect(reportarFalha).not.toHaveBeenCalled();
  });
});

// Ajuste 3 da revisão (R-1). A gravação que espera o caixa sobe depois das que vinham atrás dela, e levava a lista
// de antes delas. Os passos do achado: duas transferências da Frente de Caixa sem internet, e um garçom que entra.
describe("a transferência que esperou o caixa sobe depois das outras", () => {
  const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1 };
  const noBanco = (id) => banco.comandas.find((c) => c.id === id)?.items.map((i) => `${i.name}×${i.qty}`).join(" | ");
  const mudar = (id, items, baseItems) => act(async () => { await app.current.updatePending(id, { items, total: 0 }, { baseItems }); });

  beforeEach(async () => {
    await rede(true);
    banco.comandas = [
      { id: "c8", comanda: "8", status: "open", items: [CERVEJA, BATATA], total: 68 },
      { id: "c9", comanda: "9", status: "open", items: [{ ...CERVEJA, uid: "u9", qty: 1 }], total: 16 },
    ];
    await tempoRealVolta();
    await rede(false);
    // A Batata inteira vai da 8 para a 9, e depois a Cerveja da 9 vai para a 8, que junta na linha dela.
    const naNove = [{ ...CERVEJA, uid: "u9", qty: 1 }, { ...BATATA, uid: "u3" }];
    await mudar("c9", naNove, naNove.slice(0, 1));
    await mudar("c8", [CERVEJA], [CERVEJA, BATATA]);
    await mudar("c8", [{ ...CERVEJA, qty: 4 }], [CERVEJA]);
    await mudar("c9", naNove.slice(1), naNove);
    banco.online = true;
    await trocarPara(GARCOM);
    // As duas que tiram linha inteira esperam; as duas que põem já subiram.
    expect(filaOffline.listar().map((op) => [op.id, op.retida?.motivo])).toEqual([["c8", "espera_o_caixa"], ["c9", "espera_o_caixa"]]);
    expect([noBanco("c8"), noBanco("c9")]).toEqual(["Cerveja×4 | Batata×1", "Cerveja×1 | Batata×1"]);
  });

  it("quando o caixa volta, cada item está numa comanda só, com a quantidade certa", async () => {
    await trocarPara(CAIXA);
    expect(naFila()).toEqual([]);
    expect([noBanco("c8"), noBanco("c9")]).toEqual(["Cerveja×4", "Batata×1"]);
    expect(banco.comandas.map((c) => c.total)).toEqual([64, 20]);
  });

  it("e o que outro computador pôs nela durante a espera fica", async () => {
    banco.comandas[0].items = [{ ...CERVEJA, qty: 6 }, BATATA, PICANHA];
    await trocarPara(CAIXA);
    expect([noBanco("c8"), noBanco("c9")]).toEqual(["Cerveja×6 | Picanha×1", "Batata×1"]);
  });
});

// Ajuste 3 da revisão (R-4 e R-2): o aparelho diz que espera o caixa, e reabrir sem internet não esconde nada.
describe("o que espera o caixa aparece no aparelho", () => {
  it("o indicador diz que espera, sem dizer que está enviando, e se cala quando o caixa entra", async () => {
    banco.online = true;
    await trocarPara(GARCOM);
    expect(naFila()).toEqual(["delete"]);
    expect(app.current.esperaDaFila).toEqual({ motivo: "quem_grava", quantidade: 1 });
    expect(app.current.pendenciasDaSessao).toBe(1);
    await trocarPara(CAIXA);
    expect(app.current.esperaDaFila.quantidade).toBe(0);
    expect(app.current.pendenciasDaSessao).toBe(0);
  });

  it("o garçom reabre o app sem internet: a comanda do cliente seguinte continua na tela, com a Picanha dele", async () => {
    banco.online = true;
    await trocarPara(GARCOM);
    await act(async () => { await app.current.updatePending("c5", { items: [CERVEJA, PICANHA], total: 168 }, { baseItems: [CERVEJA] }); });
    await reabrirSemInternet();
    expect(naFila()).toEqual(["delete"]);
    expect(naTela()).toMatchObject({ comanda: "5", items: [CERVEJA, PICANHA], total: 168 });
  });

  it("o caixa reabre sem internet: a comanda que ele cobrou não volta para a tela dele", async () => {
    await reabrirSemInternet();
    expect(naFila()).toEqual(["delete"]);
    expect(naTela()).toBeUndefined();
  });
});
