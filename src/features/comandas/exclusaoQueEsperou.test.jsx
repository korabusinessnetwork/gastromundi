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
      b[m] = (...args) => { if (m === "eq") b.id = args[1]; return b; };
    }
    b.then = (ok, falha) => Promise.resolve().then(() => (banco.online ? fn(b) : { data: null, error: SEM_REDE })).then(ok, falha);
    return b;
  };
  const GMC09 = { code: "GMC09", message: "O garçom não apaga comanda com item lançado. Chame o caixa, o gerente ou o administrador." };
  const total = (items) => items.reduce((s, i) => s + i.price * i.qty, 0);
  return {
    from: (tabela) => ({
      select: () => {
        const b = consulta(() => ({ data: tabela === "pending" ? structuredClone(banco.comandas) : [], error: null }));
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
        const conhecidos = [...args.p_base_uids, ...args.p_items.map((i) => i.uid)];
        comanda.items = [...args.p_items, ...comanda.items.filter((i) => !conhecidos.includes(i.uid))];
        comanda.total = total(comanda.items);
        return { data: { items: comanda.items, total: comanda.total, houve_mescla: true }, error: null };
      }
      if (nome === "excluir_comanda_conferida") {
        if (banco.semAFuncao) return { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
        if (banco.perfil.role === "garcom") return { data: null, error: GMC09 };
        if (!comanda) return { data: { saiu: false, comanda: null }, error: null };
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
import { guardarTokenDeTeste, TOKEN_DE_TESTE } from "@/test/sessaoDeTeste";
import { useContextoCompleto } from "@/test/contextoCompleto";

const GARCOM = { id: 3, name: "Gabi", username: "gabi", role: "garcom", auth_id: "auth-gabi", permissions: null };
const CAIXA = { id: 2, name: "Carla", username: "carla", role: "caixa", auth_id: "auth-carla", permissions: null };
const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16, qty: 3 };
const PICANHA = { uid: "p1", id: 8, name: "Picanha", price: 120, qty: 1 };

let onLineOriginal, app;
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
const naTela = () => app.current.pending.find((c) => c.id === "c5");
const naFila = () => filaOffline.listar().map((op) => op.tipo);

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  Object.assign(banco, {
    online: true, semAFuncao: false, perfil: CAIXA, proximoLogin: null,
    sessao: { access_token: TOKEN_DE_TESTE, user: { id: CAIXA.auth_id } },
    comandas: [{ id: "c5", comanda: "5", status: "open", items: [CERVEJA], total: 48 }],
  });
  guardarTokenDeTeste();
  onLineOriginal = Object.getOwnPropertyDescriptor(window.navigator, "onLine");
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => banco.online });
  app = { current: null };
  function Sonda() { app.current = useContextoCompleto(); return null; }
  render(<AppProvider><Sonda /></AppProvider>);
  await respirar();
  // O caixa cobra a comanda 5 sem internet: ela sai da tela dele, e a exclusão espera na fila.
  await rede(false);
  await act(async () => { await app.current.removePending("c5"); });
  expect(naTela()).toBeUndefined();
  expect(naFila()).toEqual(["delete"]);
});

afterEach(() => {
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
