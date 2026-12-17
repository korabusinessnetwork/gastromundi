// @vitest-environment jsdom
//
// Rodada 196, ajuste do C10 depois da revisão. Num F5 de verdade a fila
// offline começa vazia: ela mora no IndexedDB, que só responde depois da
// subida da página. A abertura sem internet espera essa resposta antes de pôr
// as operações da fila por cima da cópia, com prazo de 2 segundos para um
// navegador em que o IndexedDB não responde.
//
// O teste de ponta a ponta do C10 (AppContext.copiaOfflineComandas.test.jsx)
// não enxerga essa espera: lá a fila é a mesma instância em memória antes e
// depois do "recarregar", e no jsdom não há IndexedDB, então a hidratação já
// nasce pronta. Aqui a fila é dublê, no padrão de AppContext.filaHidratacao,
// e o teste é quem diz quando a hidratação termina e o que ela trouxe.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";

const { mockSupabase, fila } = vi.hoisted(() => ({
  fila: { ops: [], assinantes: new Set(), pronto: Promise.resolve({ idb: false }) },
  mockSupabase: {
    from: vi.fn(),
    rpc: vi.fn(),
    channel: vi.fn(() => {
      const ch = { on: vi.fn(() => ch), subscribe: vi.fn(() => ch) };
      return ch;
    }),
    removeChannel: vi.fn(),
    auth: {
      getSession: vi.fn(),
      signOut: vi.fn(() => Promise.resolve({ error: null })),
      signInWithPassword: vi.fn(() => Promise.resolve({ data: null, error: { message: "nao usado" } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}));

vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({
  reportarFalha: vi.fn(),
  reportarInconsistencia: vi.fn(),
  setTenantObservabilidade: vi.fn(),
}));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", async () => {
  const real = await vi.importActual("@/features/tenant/dados/tenant");
  return { ...real, buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: { message: "TypeError: Failed to fetch" } })) };
});
vi.mock("@/lib/offline/filaApp", () => ({
  filaOffline: {
    listar: () => fila.ops,
    tamanho: () => fila.ops.length,
    enfileirar: (op) => fila.ops.push(op),
    removerPorUid: vi.fn(),
    limpar: () => {
      fila.ops = [];
    },
  },
  // Lido na hora de cada abertura, para cada teste dizer quando o banco responde.
  get prontoOffline() {
    return fila.pronto;
  },
  contarPendenciasFiscais: () => 0,
  assinarFilaOffline: (fn) => {
    fila.assinantes.add(fn);
    return () => fila.assinantes.delete(fn);
  },
}));

import { AppProvider } from "./AppContext";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { saveSession } from "@/utils/session";
import { salvarSnapshot } from "@/lib/offline/snapshot";

const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const TOKEN_T1 = `${b64url({ alg: "HS256" })}.${b64url({ sub: "AUTH1", app_metadata: { tenant_id: "t1" } })}.x`;
const LINHA_USUARIO = { id: 7, name: "Caixa Teste", username: "caixa1", role: "gerente", auth_id: "AUTH1", permissions: null };
const ERRO_REDE = { message: "TypeError: Failed to fetch" };
const PRODUTO = { id: 1, name: "Pastel", price: 10, active: true, category: "Salgados" };
const CAFE = { uid: "u-cafe", name: "Café", price: 6, qty: 1 };
const PAO = { uid: "u-pao", name: "Pão", price: 8, qty: 1 };
const C12 = { id: "c12", comanda: "12", items: [CAFE], total: 6, status: "aberta" };

/** Toda leitura e escrita volta com erro de rede. */
function semInternet() {
  mockSupabase.from.mockImplementation(() => {
    const builder = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "gte", "lte", "not", "or", "in", "single", "maybeSingle"]) {
      builder[m] = vi.fn(() => builder);
    }
    builder.then = (ok, falha) => Promise.resolve({ data: null, error: ERRO_REDE }).then(ok, falha);
    const api = {};
    for (const m of ["select", "insert", "update", "delete", "upsert"]) api[m] = vi.fn(() => builder);
    return api;
  });
  mockSupabase.rpc.mockImplementation(() => Promise.resolve({ data: null, error: ERRO_REDE }));
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
}

/** O F5: a página sobe do zero, com a sessão e a cópia guardadas. */
async function abrirAPagina() {
  const app = { current: null };
  const Sonda = () => {
    app.current = useContextoCompleto();
    return null;
  };
  await act(async () => {
    render(<AppProvider><Sonda /></AppProvider>);
  });
  for (let i = 0; i < 5; i++) await act(async () => {});
  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  fila.ops = [];
  fila.assinantes.clear();
  saveSession(LINHA_USUARIO);
  mockSupabase.auth.getSession.mockResolvedValue({
    data: { session: { access_token: TOKEN_T1, user: { id: "AUTH1", app_metadata: {} } } },
  });
  salvarSnapshot(window.localStorage, { products: [PRODUTO], pending: [C12], config: { caixaAberto: true } }, "t1");
  semInternet();
});

afterEach(() => {
  vi.useRealTimers();
  delete window.navigator.onLine;
});

describe("abertura sem internet espera a fila guardada no aparelho (rodada 196, ajuste do C10)", () => {
  it("item lançado sem internet aparece mesmo quando a fila só responde depois da subida da página", async () => {
    let hidratacaoTerminou;
    fila.pronto = new Promise((resolve) => { hidratacaoTerminou = resolve; });

    const app = await abrirAPagina();

    // O banco local responde agora, com o item que este aparelho lançou sem
    // internet antes do F5.
    fila.ops = [{
      uid: "op1", tipo: "update_itens", id: "c12", items: [CAFE, PAO], baseUids: ["u-cafe"], total: 14, resto: {}, __tenant: "t1",
    }];
    await act(async () => {
      hidratacaoTerminou({ idb: true });
      for (const fn of [...fila.assinantes]) fn();
    });
    for (let i = 0; i < 3; i++) await act(async () => {});

    expect(app.current.abriuSemInternet).toBe(true);
    expect(app.current.loading).toBe(false);
    const c12 = app.current.pending.find((c) => c.id === "c12");
    expect(c12.items).toEqual([CAFE, PAO]);
    expect(c12.total).toBe(14);
  });

  it("fila que nunca responde: passados 2 segundos a abertura segue com a cópia", async () => {
    fila.pronto = new Promise(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    const app = await abrirAPagina();
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    for (let i = 0; i < 3; i++) await act(async () => {});

    expect(app.current.abriuSemInternet).toBe(true);
    expect(app.current.loading).toBe(false);
    expect(app.current.pending.map((c) => c.id)).toEqual(["c12"]);
    expect(app.current.pending[0].items).toEqual([CAFE]);
  });
});
