// @vitest-environment jsdom
//
// Rodada 315, ajuste da revisão (segurança B-2): o catálogo diz se os produtos da tela são os
// da cópia offline (`produtosDaCopia`). O celular do garçom confere o pedido que voltou do
// aparelho com o cardápio de agora, e a cópia pode ser mais velha que o próprio pedido. Aqui o
// app é o de verdade, da abertura à releitura; só o Supabase é dublê. A prova passa pela carga
// real de propósito: quem hidrata da cópia mora em `src/app/CoordenacaoDaCarga.jsx`.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";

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
      getSession: vi.fn(),
      signOut: vi.fn(() => Promise.resolve({ error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}));
vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn() }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", async () => ({
  ...(await vi.importActual("@/features/tenant/dados/tenant")),
  buscarBootstrapTenant: mockBootstrapTenant,
}));

import { AppProvider } from "./AppContext";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { saveSession } from "@/utils/session";
import { salvarSnapshot } from "@/lib/offline/snapshot";

const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const TOKEN = `${b64url({ alg: "HS256" })}.${b64url({ sub: "AUTH1", app_metadata: { tenant_id: "t1" } })}.x`;
const USUARIO = { id: 7, name: "Gerente Teste", username: "gerente1", role: "gerente", auth_id: "AUTH1", permissions: null };
const TENANT = { id: "t1", nome: "Casa Teste", tema: {}, planoCodigo: "avancado", modulosDisponiveis: ["pdv"], addonsAtivos: [], assinatura: null };
const SEM_REDE = { data: null, error: { message: "TypeError: Failed to fetch" } };
const DA_COPIA = { id: 1, name: "Pastel", price: 10, active: true, category: "Salgados" };
const DO_BANCO = { ...DA_COPIA, price: 12 };

/** O banco responde estes produtos; sem eles, nada alcança o banco. */
function banco(products) {
  mockSupabase.from.mockImplementation((tabela) => {
    let um = false;
    const consulta = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "gte", "lte", "not", "or", "in", "insert", "update", "delete", "upsert"]) consulta[m] = vi.fn(() => consulta);
    consulta.single = vi.fn(() => { um = true; return consulta; });
    consulta.maybeSingle = consulta.single;
    const resposta = () => {
      if (!products) return SEM_REDE;
      if (tabela === "users") return { data: um ? USUARIO : [USUARIO], error: null };
      return { data: tabela === "products" ? products : um ? null : [], error: null };
    };
    consulta.then = (ok, falha) => Promise.resolve(resposta()).then(ok, falha);
    return consulta;
  });
  mockBootstrapTenant.mockResolvedValue(products ? { data: TENANT, error: null } : SEM_REDE);
}

let app;
function Sonda() {
  app = useContextoCompleto();
  return null;
}
const abrir = () => act(async () => { render(<AppProvider><Sonda /></AppProvider>); });
/** O tempo real voltou depois de cair: o catálogo é lido de novo na hora. */
const reler = () => act(async () => { globalThis.dispatchEvent(new Event("kora:tempo-real-voltou")); });
const naTela = () => [app.products.map((p) => p.price), app.produtosDaCopia];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  window.sessionStorage.clear();
  mockSupabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: TOKEN, user: { id: "AUTH1", app_metadata: {} } } } });
  saveSession(USUARIO);
  salvarSnapshot(window.localStorage, { products: [DA_COPIA], pending: [], config: { fundoAtual: 200 } }, "t1");
});
afterEach(() => { vi.restoreAllMocks(); });

describe("CatalogoProvider, de onde vieram os produtos da tela", () => {
  it("aberto com o banco respondendo, são do banco", async () => {
    banco([DO_BANCO]);
    await abrir();
    expect(naTela()).toEqual([[12], false]);
  });

  it("aberto sem internet, são os da cópia, também depois que a rede volta, até o banco responder", async () => {
    banco(null);
    await abrir();
    expect(app.abriuSemInternet).toBe(true);
    expect(naTela()).toEqual([[10], true]);

    // A rede deste aparelho voltou: o carimbo de aberto sem internet cai, e o cardápio é o mesmo.
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(app.abriuSemInternet).toBe(false);
    expect(naTela()).toEqual([[10], true]);

    // Releitura que falha, ou que volta vazia (login vencido), não troca nada.
    await reler();
    expect(naTela()).toEqual([[10], true]);
    banco([]);
    await reler();
    expect(naTela()).toEqual([[10], true]);

    banco([DO_BANCO]);
    await reler();
    expect(naTela()).toEqual([[12], false]);
  });

  it("os produtos relidos do banco são do banco, mesmo com o app ainda marcado de aberto sem internet", async () => {
    banco(null);
    await abrir();
    banco([DO_BANCO]);
    await act(async () => { await app.recarregarProdutos(); });
    expect(app.abriuSemInternet).toBe(true);
    expect(naTela()).toEqual([[12], false]);
  });

  it("carregar os dados do estabelecimento de novo vale pela resposta: sem produtos, continuam os da cópia; com eles, são do banco", async () => {
    banco(null);
    await abrir();
    banco([]);
    await act(async () => { await app.recarregarDadosDoEstabelecimento(); });
    expect(naTela()).toEqual([[10], true]);
    banco([DO_BANCO]);
    await act(async () => { await app.recarregarDadosDoEstabelecimento(); });
    expect(naTela()).toEqual([[12], false]);
  });
});
