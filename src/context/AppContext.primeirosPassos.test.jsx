// @vitest-environment jsdom
//
// Rodada 234: os Primeiros passos só aparecem com certeza, e cada certeza vem de
// um provedor diferente (o login do navegador, a configuração lida do banco, a
// mensalidade confirmada, a equipe). Uma porta ligada errado deixaria o guia
// escondido para sempre sem nenhum teste de tela notar. Aqui o AppProvider é o de
// verdade; de mentira, só o Supabase.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, act, cleanup } from "@testing-library/react";

const { mockSupabase, mockBootstrapTenant } = vi.hoisted(() => ({
  mockBootstrapTenant: vi.fn(),
  mockSupabase: {
    from: vi.fn(),
    rpc: vi.fn(),
    channel: vi.fn(() => { const ch = { on: vi.fn(() => ch), subscribe: vi.fn(() => ch) }; return ch; }),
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
vi.mock("@/features/tenant/dados/tenant", async () => {
  const real = await vi.importActual("@/features/tenant/dados/tenant");
  return { ...real, buscarBootstrapTenant: mockBootstrapTenant };
});

import { AppProvider } from "./AppContext";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";
import { usePrimeirosPassos } from "@/features/configuracoes/hooks/usePrimeirosPassos";

const DONA = { id: 7, name: "Dona Teste", username: "dona", role: "admin", auth_id: "AUTH1", active: true, permissions: null };

let banco; // tabela -> linhas, ou um Error para a leitura falhar
let semEquipe; // a lista da equipe falha, mas o login de quem entrou é lido
let statusDaMensalidade;
let tenantId;
let n = 0;

function entrarComo(cargo) {
  const token = tokenDe({ tenantId, cargo, authId: "AUTH1" });
  guardarTokenDeTeste(token);
  mockSupabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: token, user: { id: "AUTH1", app_metadata: {} } } } });
}

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  tenantId = `t-real-${++n}`;
  statusDaMensalidade = "ativo";
  semEquipe = false;
  banco = { users: [DONA], config: [], products: [], vendas: [] };
  mockSupabase.from.mockImplementation((tabela) => {
    let um = false;
    const b = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "gte", "lte", "not", "or", "range", "in", "insert", "update", "delete", "upsert"]) b[m] = vi.fn(() => b);
    b.single = b.maybeSingle = vi.fn(() => { um = true; return b; });
    b.then = (ok, falha) => {
      const linhas = tabela === "users" && semEquipe && !um ? new Error("sem resposta") : banco[tabela] ?? [];
      const r = linhas instanceof Error ? { data: null, error: { message: linhas.message } } : { data: um ? linhas[0] ?? null : linhas, error: null };
      return Promise.resolve(r).then(ok, falha);
    };
    return b;
  });
  mockSupabase.rpc.mockImplementation((nome) => Promise.resolve({ data: nome === "sincronizar_status_assinatura" ? statusDaMensalidade : null, error: null }));
  mockBootstrapTenant.mockImplementation(async () => ({
    data: { id: tenantId, nome: "Casa Nova", tema: {}, planoCodigo: "avancado", modulosDisponiveis: ["pdv"], addonsAtivos: [], assinatura: { status: "ativo", dataVencimento: "2030-01-01" } },
    error: null,
  }));
  entrarComo("admin");
});

async function abrirOSistema() {
  const guia = { atual: null, vistos: [] };
  const Sonda = () => { guia.atual = usePrimeirosPassos(); guia.vistos.push(guia.atual.mostra); return null; };
  await act(async () => { render(<AppProvider><Sonda /></AppProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return guia;
}

describe("Primeiros passos com o contexto de verdade", () => {
  it("dono que acabou de contratar vê o guia, com nada feito", async () => {
    const guia = await abrirOSistema();
    expect(guia.atual).toMatchObject({ mostra: true, feitos: 0, total: 4 });
    expect(guia.atual.proximo.chave).toBe("cardapio");
  });

  it("confirmar o atendimento e pular a equipe avançam o guia", async () => {
    banco.products = [{ id: 1, name: "Café", price: 8, category: "Cafés", active: true, tenant_id: tenantId }];
    const guia = await abrirOSistema();
    expect(guia.atual.proximo.chave).toBe("atendimento");
    await act(async () => { await guia.atual.confirmarAtendimento("salao"); });
    expect(guia.atual.proximo.chave).toBe("equipe");
    await act(async () => { await guia.atual.pularEquipe(); });
    expect(guia.atual.proximo.chave).toBe("venda");
  });

  it("o que foi respondido volta feito ao reabrir", async () => {
    banco.config = [{ key: "modo_pdv", value: "salao" }, { key: "primeiros_passos_equipe_pulada", value: true }];
    const guia = await abrirOSistema();
    expect(guia.atual.passos.filter((p) => p.feito).map((p) => p.chave)).toEqual(["atendimento", "equipe"]);
  });

  // Restaurante que já opera nunca pode ver o guia, nem por um instante.
  it.each([
    ["já tem venda", () => { banco.vendas = [{ id: "v1", total: 10, at: "2026-12-01T12:00:00Z" }]; }],
    ["as vendas não puderam ser lidas", () => { banco.vendas = new Error("sem resposta"); }],
    ["a configuração não pôde ser lida", () => { banco.config = new Error("sem resposta"); }],
    ["a equipe não pôde ser lida", () => { semEquipe = true; }],
    ["a mensalidade está bloqueada, e o banco esconde as vendas", () => { statusDaMensalidade = "bloqueado"; }],
    ["o login do navegador não lê as vendas", () => entrarComo("garcom")],
    ["o login do navegador veio sem cargo, e o banco esconde as vendas", () => entrarComo(undefined)],
  ])("%s: o guia não aparece em momento nenhum", async (_nome, preparar) => {
    preparar();
    const guia = await abrirOSistema();
    expect(guia.vistos).not.toContain(true);
    expect(guia.atual.verificando).toBe(false);
  });
});
