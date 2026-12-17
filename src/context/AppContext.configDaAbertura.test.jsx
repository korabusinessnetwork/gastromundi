// @vitest-environment jsdom
//
// Varredura de 2026-12-17, achado C2 (rodada 190): o dono salvava taxa de
// serviço de 12% e o modo Balcão, recarregava a página e o sistema voltava a
// 10% e Salão, e o caixa cobrava 10%. A gravação ia para o banco, mas a
// abertura só pede ao banco as chaves da lista CHAVES_CONFIG_DA_ABERTURA, e
// `modo_pdv` e `taxa_servico_percentual` não estavam nela.
//
// Os outros testes do contexto não pegavam isso porque o dublê do Supabase
// ignora o filtro `.in("key", ...)` e devolve a config inteira. Aqui a tabela
// `config` de mentira guarda o que foi gravado e só devolve as chaves que a
// abertura PEDIU, como o banco de verdade. O AppContext é o de verdade.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, cleanup } from "@testing-library/react";

const { mockSupabase, mockBootstrapTenant } = vi.hoisted(() => ({
  mockBootstrapTenant: vi.fn(),
  mockSupabase: {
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
      signInWithPassword: vi.fn(() => Promise.resolve({ data: null, error: { message: "nao deveria ser chamado" } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}));

vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));

// Folhas com efeito colateral, sem relação com a configuração.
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
  return { ...real, buscarBootstrapTenant: mockBootstrapTenant };
});

import { AppProvider } from "./AppContext";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { saveSession } from "@/utils/session";
import { lerSnapshot } from "@/lib/offline/snapshot";

// O tenant vive só no token de acesso (custom_access_token_hook), como no Auth real.
const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const TOKEN_T1 = `${b64url({ alg: "HS256" })}.${b64url({ sub: "AUTH1", app_metadata: { tenant_id: "t1" } })}.x`;
const SESSAO_AUTH = { data: { session: { access_token: TOKEN_T1, user: { id: "AUTH1", app_metadata: {} } } } };

const LINHA_USUARIO = {
  id: 7, name: "Dono Teste", username: "dono1",
  role: "admin", auth_id: "AUTH1", permissions: null,
};

const TENANT_COMPLETO = {
  id: "t1", nome: "Casa Teste", tema: {}, planoCodigo: "avancado",
  modulosDisponiveis: ["pdv", "cozinha", "estoque"],
  addonsAtivos: [],
  assinatura: null,
};

const ERRO_REDE = { message: "TypeError: Failed to fetch" };
const PRODUTO = { id: 1, name: "Pastel", price: 10, active: true, category: "Salgados" };

/** A tabela `config` deste estabelecimento, chave por chave, como no banco. */
let tabelaConfig;
/** Quando ligado, toda leitura volta com erro de rede (abertura sem internet). */
let semInternet;

/**
 * Dublê do Supabase com a tabela `config` de verdade em miniatura: o upsert
 * grava a chave, e a leitura só devolve as chaves pedidas no `.in("key", ...)`.
 * É esse filtro respeitado que faz a chave esquecida na lista aparecer no teste.
 */
function bancoDeMentira() {
  mockSupabase.from.mockImplementation((tabela) => {
    let ehSingle = false;
    let chavesPedidas = null;
    const builder = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "gte", "lte", "not", "or", "range"]) {
      builder[m] = vi.fn(() => builder);
    }
    builder.in = vi.fn((coluna, valores) => {
      if (tabela === "config" && coluna === "key") chavesPedidas = valores;
      return builder;
    });
    builder.single = vi.fn(() => { ehSingle = true; return builder; });
    builder.maybeSingle = builder.single;
    builder.then = (ok, falha) => {
      let resposta;
      if (semInternet) {
        resposta = { data: null, error: ERRO_REDE };
      } else if (ehSingle) {
        resposta = tabela === "users" ? { data: LINHA_USUARIO, error: null } : { data: null, error: null };
      } else if (tabela === "config") {
        const linhas = Object.entries(tabelaConfig)
          .filter(([key]) => chavesPedidas === null || chavesPedidas.includes(key))
          .map(([key, value]) => ({ key, value }));
        resposta = { data: linhas, error: null };
      } else if (tabela === "products") {
        resposta = { data: [PRODUTO], error: null };
      } else {
        resposta = { data: [], error: null };
      }
      return Promise.resolve(resposta).then(ok, falha);
    };
    const api = {};
    for (const m of ["select", "insert", "update", "delete"]) api[m] = vi.fn(() => builder);
    api.upsert = vi.fn((payload) => {
      if (tabela === "config") tabelaConfig[payload.key] = payload.value;
      return builder;
    });
    return api;
  });
}

async function abrirOSistema() {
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

/** Fecha a aba e abre de novo: o estado da tela some, só fica o banco e o snapshot. */
async function reabrirOSistema() {
  cleanup();
  return abrirOSistema();
}

beforeEach(() => {
  vi.clearAllMocks();
  tabelaConfig = {};
  semInternet = false;
  window.localStorage.clear();
  window.sessionStorage.clear();
  bancoDeMentira();
  mockSupabase.auth.getSession.mockResolvedValue(SESSAO_AUTH);
  mockBootstrapTenant.mockResolvedValue({ data: TENANT_COMPLETO, error: null });
});

afterEach(() => {
  delete window.navigator.onLine;
});

describe("AppContext, modo do caixa e percentual da taxa sobrevivem a reabrir o sistema", () => {
  it("o dono salva Balcão e 12%, reabre, e o sistema continua em Balcão e 12%", async () => {
    const app = await abrirOSistema();
    expect(app.current.modoPdv).toBe("salao");
    expect(app.current.percentualTaxa).toBe(10);

    await act(async () => { await app.current.setModoPdv("balcao"); });
    await act(async () => { await app.current.setPercentualTaxa(12); });
    // A gravação chegou ao banco: o defeito não estava aqui.
    expect(tabelaConfig).toMatchObject({ modo_pdv: "balcao", taxa_servico_percentual: 12 });

    const reaberto = await reabrirOSistema();

    expect(reaberto.current.modoPdv).toBe("balcao");
    expect(reaberto.current.percentualTaxa).toBe(12);
  });

  it("percentual quebrado (8,5%) também volta igual ao reabrir", async () => {
    const app = await abrirOSistema();
    await act(async () => { await app.current.setPercentualTaxa(8.5); });

    const reaberto = await reabrirOSistema();

    expect(reaberto.current.percentualTaxa).toBe(8.5);
  });

  it("a cópia para abrir sem internet sai com o modo e o percentual que o dono salvou", async () => {
    tabelaConfig = { modo_pdv: "balcao", taxa_servico_percentual: 12 };

    await abrirOSistema();

    const snapshot = lerSnapshot(window.localStorage, "t1");
    expect(snapshot.config.modoPdv).toBe("balcao");
    expect(snapshot.config.percentualTaxa).toBe(12);
  });

  it("no dia seguinte sem internet, o caixa abre em Balcão e cobra 12%", async () => {
    // Abertura com internet grava a cópia; a próxima, sem internet, opera dela.
    tabelaConfig = { modo_pdv: "balcao", taxa_servico_percentual: 12 };
    await abrirOSistema();

    saveSession(LINHA_USUARIO);
    semInternet = true;
    Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
    mockBootstrapTenant.mockResolvedValue({ data: null, error: ERRO_REDE });

    const reaberto = await reabrirOSistema();

    expect(reaberto.current.abriuSemInternet).toBe(true);
    expect(reaberto.current.modoPdv).toBe("balcao");
    expect(reaberto.current.percentualTaxa).toBe(12);
  });

  it("estabelecimento que nunca mexeu continua em Salão e 10%", async () => {
    const app = await abrirOSistema();

    expect(app.current.modoPdv).toBe("salao");
    expect(app.current.percentualTaxa).toBe(10);
  });
});
