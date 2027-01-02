// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://casacoffee.kora.codes/" }
//
// TD008 — o bloqueio de tentativas de login passa a morar no servidor.
//
// Antes, quem contava as cinco tentativas era o `localStorage` do navegador de
// quem estava tentando entrar: duas linhas no console apagavam o contador e o
// "Bloqueio após 5 tentativas" prometido na tela de login não bloqueava nada.
// Agora quem conta é `public.login_tentativas` (migration 20260927), e o
// contador local sobrou como eco, para a tela responder na hora.
//
// Este arquivo cobre a fiação: quem `login` consulta, em que ordem, e o que
// acontece quando o banco não responde. A regra do contador em si (5 falhas,
// janela de 15 min, 2 min de bloqueio) mora no SQL; o cliente das RPCs tem
// testes próprios em `src/features/sessao/dados/loginTentativas.test.js`.
//
// A URL deste arquivo é um subdomínio VÁLIDO de propósito: sem isso o login
// para antes de chegar às RPCs, que é justamente o cenário do arquivo vizinho
// `AppContext.login.test.jsx`.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, act } from "@testing-library/react";

const mockSupabase = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(() => Promise.resolve({ data: null, error: null })),
  channel: vi.fn(() => {
    const ch = { on: vi.fn(() => ch), subscribe: vi.fn(() => ch) };
    return ch;
  }),
  removeChannel: vi.fn(),
  auth: {
    getSession: vi.fn(() => Promise.resolve({ data: { session: null } })),
    signOut: vi.fn(() => Promise.resolve({ error: null })),
    signInWithPassword: vi.fn(() => Promise.resolve({ data: null, error: { message: "Invalid login credentials" } })),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
  },
}));

vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));

// Folhas com efeito colateral, sem relação com o que está sendo medido.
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
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })),
  moduloHabilitado: () => true,
  addonHabilitado: () => false,
}));

import { AppProvider } from "./AppContext";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { getAttempts } from "@/utils/session";

const EMAIL = "admin@casacoffee.local";

/** Respostas das RPCs de tentativa, por nome. O resto do app segue vazio. */
let respostas;

function comTabelasVazias() {
  mockSupabase.from.mockImplementation(() => {
    const builder = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "in", "gte", "lte", "not", "or"]) {
      builder[m] = vi.fn(() => builder);
    }
    // Perfil "não encontrado": corta o login logo depois do Auth, sem arrastar
    // o bootstrap inteiro para dentro de um teste que é sobre o contador.
    builder.single      = vi.fn(() => Promise.resolve({ data: null, error: { code: "PGRST116" } }));
    builder.maybeSingle = vi.fn(() => Promise.resolve({ data: null, error: null }));
    builder.then = (ok, falha) => Promise.resolve({ data: [], error: null }).then(ok, falha);
    const api = {};
    for (const m of ["select", "insert", "update", "delete", "upsert"]) api[m] = vi.fn(() => builder);
    return api;
  });
}

async function montar() {
  const app = { current: null };
  const Sonda = () => {
    app.current = useContextoCompleto();
    return null;
  };
  await act(async () => {
    render(
      <AppProvider>
        <Sonda />
      </AppProvider>,
    );
  });
  return app;
}

const captcha = vi.hoisted(() => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/lib/captcha", () => captcha);

const chamadas = (nome) => mockSupabase.rpc.mock.calls.filter(([n]) => n === nome);

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  comTabelasVazias();
  mockSupabase.auth.getSession.mockResolvedValue({ data: { session: null } });
  mockSupabase.auth.signInWithPassword.mockResolvedValue({ data: null, error: { message: "Invalid login credentials" } });

  respostas = {
    login_tentativas_estado:  { data: { bloqueado: false, restantes: 5, segundos: 0 }, error: null },
    login_tentativas_falha:   { data: { bloqueado: false, restantes: 4, segundos: 0 }, error: null },
    login_tentativas_sucesso: { data: null, error: null },
  };
  mockSupabase.rpc.mockImplementation((nome) =>
    Promise.resolve(respostas[nome] ?? { data: null, error: null }),
  );
});

describe("AppContext, o bloqueio de login vem do servidor (TD008)", () => {
  it("o cenário tem um subdomínio válido, senão o login pararia antes das RPCs", () => {
    expect(window.location.hostname).toBe("casacoffee.kora.codes");
  });

  it("servidor bloqueado: recusa sem gastar viagem à rede de auth", async () => {
    respostas.login_tentativas_estado = { data: { bloqueado: true, restantes: 0, segundos: 97 }, error: null };
    const app = await montar();

    let r;
    await act(async () => { r = await app.current.login("admin", "SenhaCerta#123"); });

    expect(chamadas("login_tentativas_estado")[0][1]).toEqual({ p_chave: EMAIL });
    expect(mockSupabase.auth.signInWithPassword).not.toHaveBeenCalled();
    expect(r.error).toMatch(/bloquead/i);
    expect(r.error).toContain("97");
  });

  it("limpar o localStorage não destrava mais o bloqueio", async () => {
    respostas.login_tentativas_estado = { data: { bloqueado: true, restantes: 0, segundos: 60 }, error: null };
    const app = await montar();

    await act(async () => { await app.current.login("admin", "x"); });
    // Exatamente o que o console do navegador faz, e que antes devolvia as
    // cinco tentativas.
    window.localStorage.clear();
    expect(getAttempts("admin")).toEqual({});

    let r;
    await act(async () => { r = await app.current.login("admin", "x"); });
    expect(r.error).toMatch(/bloquead/i);
    expect(mockSupabase.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("senha errada: registra a falha no servidor e o número mostrado vem de lá", async () => {
    respostas.login_tentativas_falha = { data: { bloqueado: false, restantes: 2, segundos: 0 }, error: null };
    const app = await montar();

    let r;
    await act(async () => { r = await app.current.login("admin", "errada"); });

    expect(chamadas("login_tentativas_falha")[0][1]).toEqual({ p_chave: EMAIL });
    expect(r.error).toMatch(/2 tentativa\(s\) restante\(s\)/);
    // O eco local guarda o mesmo número, para os pips da tela.
    expect(getAttempts("admin").count).toBe(3);
  });

  it("quando o servidor fecha a porta na falha, a mensagem é a de bloqueio", async () => {
    respostas.login_tentativas_falha = { data: { bloqueado: true, restantes: 0, segundos: 120 }, error: null };
    const app = await montar();

    let r;
    await act(async () => { r = await app.current.login("admin", "errada"); });

    expect(r.error).toMatch(/Muitas tentativas/i);
    expect(getAttempts("admin").lockedUntil).toBeGreaterThan(Date.now());
  });

  it("RPC indisponível: o login continua e o contador local volta a valer (falha aberta)", async () => {
    // Migration ainda não aplicada é exatamente isto.
    respostas.login_tentativas_estado = { data: null, error: { message: "function does not exist" } };
    respostas.login_tentativas_falha  = { data: null, error: { message: "function does not exist" } };
    const app = await montar();

    let r;
    for (let i = 0; i < 4; i++) {
      await act(async () => { r = await app.current.login("admin", "errada"); });
    }
    // Foi à rede de auth todas as vezes: sem resposta do servidor, ninguém é
    // barrado na porta.
    expect(mockSupabase.auth.signInWithPassword).toHaveBeenCalledTimes(4);
    expect(r.error).toMatch(/1 tentativa\(s\) restante\(s\)/);

    await act(async () => { r = await app.current.login("admin", "errada"); });
    expect(r.error).toMatch(/Muitas tentativas/i);
  });

  it("senha certa: zera o contador do servidor, e sem mandar chave nenhuma", async () => {
    mockSupabase.auth.signInWithPassword.mockResolvedValue({
      data: { user: { id: "auth-1", app_metadata: {} } },
      error: null,
    });
    const app = await montar();

    // O perfil não é encontrado (mock acima), então o login termina recusado —
    // mas isso acontece DEPOIS, e o que importa aqui é que o contador do
    // servidor já foi zerado assim que a senha foi aceita.
    await act(async () => { await app.current.login("admin", "SenhaCerta#123"); });

    expect(chamadas("login_tentativas_sucesso")).toHaveLength(1);
    // Sem segundo argumento: a identidade sai do JWT, dentro do banco. Uma
    // chave por parâmetro faria a função virar alcançável por quem não entrou.
    expect(chamadas("login_tentativas_sucesso")[0]).toHaveLength(1);
  });

  it("o estabelecimento sai do token, e a fila offline fica marcada com ele", async () => {
    // O tenant_id vive só no token (custom_access_token_hook); o `user` que o
    // Auth devolve não o traz. Lido do lugar errado, a fila offline perdia a
    // marca e a trava que impede mandar a venda de um estabelecimento na
    // sessão de outro ficava desligada.
    const TENANT = "33333333-3333-3333-3333-333333333333";
    const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const token = `${b64url({ alg: "HS256" })}.${b64url({ sub: "auth-1", app_metadata: { tenant_id: TENANT } })}.x`;
    mockSupabase.auth.signInWithPassword.mockResolvedValue({
      data: { user: { id: "auth-1", app_metadata: {} }, session: { access_token: token } },
      error: null,
    });
    const builderPadrao = mockSupabase.from.getMockImplementation();
    mockSupabase.from.mockImplementation((tabela) => {
      const api = builderPadrao(tabela);
      if (tabela !== "users") return api;
      const selectOriginal = api.select;
      api.select = vi.fn((...a) => {
        const b = selectOriginal(...a);
        const perfil = { id: 1, name: "Ana", username: "admin", role: "admin", auth_id: "auth-1", permissions: null };
        b.single = vi.fn(() => Promise.resolve({ data: perfil, error: null }));
        b.maybeSingle = vi.fn(() => Promise.resolve({ data: perfil, error: null }));
        return b;
      });
      return api;
    });
    const { filaOffline } = await import("@/lib/offline/filaApp");
    const app = await montar();

    let r;
    await act(async () => { r = await app.current.login("admin", "SenhaCerta#123"); });
    expect(r).toEqual({ ok: true });

    act(() => { app.current.enfileirarOffline({ tipo: "teste-tenant-do-token" }); });
    expect(filaOffline.listar().find((op) => op.tipo === "teste-tenant-do-token").__tenant).toBe(TENANT);
  });

  it("a consulta ao servidor vem ANTES do signInWithPassword", async () => {
    const ordem = [];
    mockSupabase.rpc.mockImplementation((nome) => {
      ordem.push(`rpc:${nome}`);
      return Promise.resolve(respostas[nome] ?? { data: null, error: null });
    });
    mockSupabase.auth.signInWithPassword.mockImplementation(() => {
      ordem.push("auth");
      return Promise.resolve({ data: null, error: { message: "Invalid login credentials" } });
    });
    const app = await montar();
    ordem.length = 0;

    await act(async () => { await app.current.login("admin", "errada"); });

    expect(ordem).toEqual(["rpc:login_tentativas_estado", "auth", "rpc:login_tentativas_falha"]);
  });

  // I-10: captcha pronto para ligar. Falha do captcha não é senha errada.
  it("captcha que não confirma: avisa, não vai ao Auth e não conta tentativa", async () => {
    captcha.tokenDoCaptcha.mockRejectedValueOnce(new Error("Não conseguimos confirmar que você não é um robô. Tente de novo."));
    const app = await montar();
    let r;
    await act(async () => { r = await app.current.login("admin", "SenhaCerta#123"); });
    expect(r.error).toBe("Não conseguimos confirmar que você não é um robô. Tente de novo.");
    expect(mockSupabase.auth.signInWithPassword).not.toHaveBeenCalled();
    expect(chamadas("login_tentativas_falha")).toHaveLength(0);
  });

  it("com captcha, o token vai junto do login", async () => {
    captcha.tokenDoCaptcha.mockResolvedValueOnce("tok-1");
    const app = await montar();
    await act(async () => { await app.current.login("admin", "errada"); });
    expect(mockSupabase.auth.signInWithPassword.mock.calls[0][0]).toMatchObject({ options: { captchaToken: "tok-1" } });
  });

  it("Auth recusando o captcha não conta como senha errada", async () => {
    mockSupabase.auth.signInWithPassword.mockResolvedValueOnce({ data: null, error: { message: "captcha protection: request disallowed (timeout-or-duplicate)" } });
    const app = await montar();
    let r;
    await act(async () => { r = await app.current.login("admin", "SenhaCerta#123"); });
    expect(r.error).toBe("Não conseguimos confirmar que você não é um robô. Tente de novo.");
    expect(chamadas("login_tentativas_falha")).toHaveLength(0);
  });

  // Ajuste final da rodada 235: sem internet a senha nem chegou a ser conferida.
  describe("o servidor que não respondeu não é senha errada", () => {
    const SEM_SERVIDOR = {
      "a internet caiu": { name: "AuthRetryableFetchError", message: "Failed to fetch", status: 0 },
      "a conexão demorou demais": { name: "AuthRetryableFetchError", message: "A conexão com o servidor demorou demais (tempo limite). Verifique a internet e tente de novo.", status: 0 },
      "o servidor de login falhou": { name: "AuthApiError", message: "Internal Server Error", status: 500 },
      "o servidor de login está fora do ar": { name: "AuthRetryableFetchError", message: "HTTP 503", status: 503 },
    };
    for (const [motivo, error] of Object.entries(SEM_SERVIDOR)) {
      it(`${motivo}: diz que não falou com o servidor, sem gastar tentativa nem bloquear`, async () => {
        mockSupabase.auth.signInWithPassword.mockResolvedValue({ data: { user: null, session: null }, error });
        const app = await montar();

        let r;
        for (let i = 0; i < 6; i++) {
          await act(async () => { r = await app.current.login("admin", "SenhaCerta#123"); });
        }

        expect(r.error).toBe("Não conseguimos falar com o servidor. Confira a internet e tente de novo.");
        expect(mockSupabase.auth.signInWithPassword).toHaveBeenCalledTimes(6);
        expect(chamadas("login_tentativas_falha")).toHaveLength(0);
        expect(getAttempts("admin")).toEqual({});
      });
    }

    it("a recusa que o servidor mandou continua contando, mesmo com o navegador se dizendo sem internet", async () => {
      vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
      const RECUSAS = [
        { name: "AuthApiError", message: "Invalid login credentials", status: 400, code: "invalid_credentials" },
        { name: "AuthApiError", message: "Request rate limit reached", status: 429, code: "over_request_rate_limit" },
      ];
      const app = await montar();
      for (const error of RECUSAS) {
        mockSupabase.auth.signInWithPassword.mockResolvedValue({ data: { user: null, session: null }, error });
        let r;
        await act(async () => { r = await app.current.login("admin", "errada"); });
        expect(r.error).toMatch(/Usuário ou senha incorretos/);
      }
      expect(chamadas("login_tentativas_falha")).toHaveLength(2);
      expect(getAttempts("admin").count).toBe(1);
      vi.restoreAllMocks();
    });
  });
});
