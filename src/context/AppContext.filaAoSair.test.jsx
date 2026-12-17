// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://casacoffee.kora.codes/" }
//
// Rodada 193 (varredura de 2026-12-17, C9): sair do sistema sem internet fazia
// a fila offline sumir quando a rede voltava.
//
// Sem rede, o `signOut` do Supabase devolve erro antes de apagar a sessão, o
// aviso SIGNED_OUT (único lugar que zerava o estabelecimento) não acontece, e o
// logout apaga o token na mão. Com a tela de login aberta e a rede de volta, o
// dreno mandava a fila sem token nenhum: o banco recusava como visitante, a
// recusa não é erro de rede, e cada venda saía da fila como falha definitiva.
//
// A URL é um subdomínio válido para o login do fim do teste chegar ao Auth.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";

const CHAVE_TOKEN = "sb-teste-auth-token";
const TENANT = "44444444-4444-4444-4444-444444444444";

const banco = vi.hoisted(() => ({ online: true, comandasApagadas: [], recusadasComoVisitante: 0 }));

const mockSupabase = vi.hoisted(() => {
  const ERRO_DE_REDE = { message: "TypeError: Failed to fetch" };
  const PERFIL = { id: 1, name: "Ana", username: "admin", role: "admin", auth_id: "auth-1", permissions: null };
  // O supabase-js relê a sessão do localStorage a cada chamada: sem o token
  // guardado, a requisição sai com a chave anônima e a RLS recusa.
  const temToken = () => window.localStorage.getItem("sb-teste-auth-token") !== null;
  const resposta = (fn) => {
    const builder = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "in", "gte", "lte", "not", "or"]) {
      builder[m] = () => builder;
    }
    const executar = () => {
      if (!banco.online) return { data: null, error: ERRO_DE_REDE };
      return fn(builder);
    };
    builder.single = () => Promise.resolve().then(() => {
      const r = executar();
      return r.error ? r : { data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: null };
    });
    builder.maybeSingle = builder.single;
    builder.then = (ok, falha) => Promise.resolve().then(executar).then(ok, falha);
    return builder;
  };
  return {
    from: (tabela) => ({
      select: () => resposta(() => ({ data: tabela === "users" ? [PERFIL] : [], error: null })),
      insert: () => resposta(() => ({ data: null, error: null })),
      upsert: () => resposta(() => ({ data: null, error: null })),
      update: () => resposta(() => ({ data: [], error: null })),
      delete: () => {
        const b = resposta((builder) => {
          if (!temToken()) {
            banco.recusadasComoVisitante += 1;
            return { data: null, error: { code: "42501", message: "permission denied for table pending" } };
          }
          if (tabela === "pending") banco.comandasApagadas.push(builder.__id);
          return { data: null, error: null };
        });
        const eqOriginal = b.eq;
        b.eq = (coluna, valor) => { b.__id = valor; return eqOriginal(coluna, valor); };
        return b;
      },
    }),
    rpc: () => Promise.resolve({ data: null, error: null }),
    channel: () => {
      const ch = { on: () => ch, subscribe: () => ch };
      return ch;
    },
    removeChannel: () => {},
    auth: {
      getSession: vi.fn(),
      signOut: vi.fn(() => Promise.resolve({ error: null })),
      signInWithPassword: vi.fn(),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  };
});

vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({
  reportarFalha: vi.fn(),
  reportarInconsistencia: vi.fn(),
  setTenantObservabilidade: vi.fn(),
}));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })),
  moduloHabilitado: () => true,
  addonHabilitado: () => false,
}));

import { filaOffline } from "@/lib/offline/filaApp";
import { AppProvider } from "./AppContext";
import { useContextoCompleto } from "@/test/contextoCompleto";

const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const TOKEN = `${b64url({ alg: "HS256" })}.${b64url({ sub: "auth-1", app_metadata: { tenant_id: TENANT } })}.x`;
const guardarToken = () => window.localStorage.setItem(CHAVE_TOKEN, JSON.stringify({ access_token: TOKEN }));

/** Liga ou desliga a rede: o navegador avisa e o banco falso passa a recusar ou aceitar. */
async function rede(ligada) {
  banco.online = ligada;
  await act(async () => {
    window.dispatchEvent(new Event(ligada ? "online" : "offline"));
  });
  for (let i = 0; i < 5; i++) await act(async () => {});
}

/** Abre o app já logado: sessão no Auth com o estabelecimento no token. */
async function montarLogado() {
  guardarToken();
  mockSupabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: TOKEN, user: { id: "auth-1" } } } });
  const app = { current: null };
  function Sonda() {
    app.current = useContextoCompleto();
    return null;
  }
  await act(async () => { render(<AppProvider><Sonda /></AppProvider>); });
  for (let i = 0; i < 3; i++) await act(async () => {});
  expect(app.current.currentUser).toMatchObject({ id: 1 });
  return app;
}

/** Sai do sistema sem internet: o servidor não confirma o `signOut`. */
async function sairSemInternet(app) {
  mockSupabase.auth.signOut.mockResolvedValueOnce({ error: { message: "TypeError: Failed to fetch" } });
  await act(async () => { await app.current.logout(); });
  expect(app.current.currentUser).toBeNull();
  // O logout apaga o token na mão quando o servidor não confirmou.
  expect(window.localStorage.getItem(CHAVE_TOKEN)).toBeNull();
}

let onLineOriginal;

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  Object.assign(banco, { online: true, comandasApagadas: [], recusadasComoVisitante: 0 });
  // O login de verdade grava o token no localStorage; o falso imita isso.
  mockSupabase.auth.signInWithPassword.mockImplementation(async () => {
    guardarToken();
    return { data: { user: { id: "auth-1", app_metadata: {} }, session: { access_token: TOKEN } }, error: null };
  });
  onLineOriginal = Object.getOwnPropertyDescriptor(window.navigator, "onLine");
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => banco.online });
});

afterEach(() => {
  if (onLineOriginal) Object.defineProperty(window.navigator, "onLine", onLineOriginal);
  else delete window.navigator.onLine;
  filaOffline.limpar();
});

describe("sair sem internet e a fila offline (rodada 193, C9)", () => {
  it("sair com o signOut falhando zera o estabelecimento da sessão", async () => {
    const app = await montarLogado();
    await rede(false);

    await sairSemInternet(app);

    // O carimbo da fila é o estabelecimento da sessão (tenantIdRef). Depois de
    // sair, não pode mais haver estabelecimento nenhum.
    act(() => { app.current.enfileirarOffline({ tipo: "sonda" }); });
    expect(filaOffline.listar().find((op) => op.tipo === "sonda").__tenant).toBeNull();
  });

  it("a rede volta na tela de login e a fila fica guardada; quem entra de novo do mesmo estabelecimento a envia", async () => {
    const app = await montarLogado();

    // 1. A internet cai e o caixa apaga a comanda 12: a operação vai para a fila.
    await rede(false);
    act(() => { app.current.enfileirarOffline({ tipo: "delete", id: "comanda-12" }); });
    expect(filaOffline.listar()[0].__tenant).toBe(TENANT);

    // 2. Alguém sai do sistema ainda sem internet.
    await sairSemInternet(app);

    // 3. A internet volta com a tela de login aberta: nada sai como visitante.
    await rede(true);
    expect(banco.recusadasComoVisitante).toBe(0);
    expect(banco.comandasApagadas).toEqual([]);
    expect(filaOffline.tamanho()).toBe(1);

    // 4. Alguém do mesmo estabelecimento entra: a fila sobe com a sessão nova.
    let r;
    await act(async () => { r = await app.current.login("admin", "SenhaCerta#123"); });
    expect(r).toEqual({ ok: true });
    for (let i = 0; i < 5; i++) await act(async () => {});

    expect(banco.comandasApagadas).toEqual(["comanda-12"]);
    expect(banco.recusadasComoVisitante).toBe(0);
    expect(filaOffline.tamanho()).toBe(0);
  });
});
