// Rodada 1.3 da revisão (D-12): o caixa fechado em outro aparelho não
// chegava a este, e a sangria entrava numa sessão que o fechamento não soma.
// @vitest-environment jsdom
//
// Tarefa 2.1 do plano de refatoração: prova de redesenho desnecessário.
//
// O `AppContext` entrega cerca de 80 itens num único objeto, criado de novo a
// cada render e sem memorização. Qualquer mudança de estado (aqui, a taxa de
// serviço) redesenha TODA tela que usa `useContextoCompleto()`, mesmo a que só lê o usuário
// logado. No PDV, isso é a tela inteira sendo refeita no meio da venda.
//
// A tarefa 2.1 registrou isso com um `it.fails`. A partir da 2.8 as telas
// leem pelos ganchos de cada assunto: a tabela abaixo prova que cada fatia
// não é redesenhada por outro assunto, e `telasSemUseApp.test.js` impede que
// uma tela volte a usar a fachada.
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
    signInWithPassword: vi.fn(() => Promise.resolve({ data: null, error: { message: "nao usado" } })),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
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
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })),
  moduloHabilitado: () => true,
  addonHabilitado: () => false,
}));

import { AppProvider } from "./AppContext";
import { useCaixa } from "./CaixaContext";

let caixaNoBanco = "true";
const inseridos = [];

beforeEach(() => {
  inseridos.length = 0;
  mockSupabase.from.mockImplementation((tabela) => {
    const builder = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "in", "single", "maybeSingle", "gte", "lte", "not", "or"]) {
      builder[m] = vi.fn(() => builder);
    }
    const dados = tabela === "config" ? [{ key: "caixa_aberto", value: caixaNoBanco }] : [];
    builder.then = (ok, falha) => Promise.resolve({ data: dados, error: null }).then(ok, falha);
    const api = {};
    for (const m of ["select", "update", "delete", "upsert"]) api[m] = vi.fn(() => builder);
    api.insert = vi.fn((linha) => { inseridos.push({ tabela, linha }); return builder; });
    return api;
  });
});

function montar() {
  const app = { current: null };
  function Sonda() { app.current = useCaixa(); return null; }
  render(<AppProvider><Sonda /></AppProvider>);
  return app;
}

describe("caixa entre aparelhos", () => {
  it("caixa fechado no banco por outro aparelho recusa a sangria, mesmo com a tela achando que está aberto", async () => {
    caixaNoBanco = "false";
    const app = montar();
    await act(async () => {});
    let r;
    await act(async () => { r = await app.current.registrarMovimentoCaixa({ tipo: "sangria", valor: "10", motivo: "troco", disponivel: 100 }); });
    expect(r.error?.message).toMatch(/O caixa está fechado/);
    expect(inseridos.filter((i) => i.tabela === "caixa_movimentos")).toHaveLength(0);
    expect(mockSupabase.rpc.mock.calls.filter(([nome]) => nome === "registrar_movimento_caixa")).toHaveLength(0);
    expect(app.current.caixaAberto).toBe(false);
  });

  it("caixa aberto no banco deixa a sangria seguir para a função que registra (TD036, rodada 208)", async () => {
    caixaNoBanco = "true";
    const app = montar();
    await act(async () => {});
    mockSupabase.rpc.mockClear();
    await act(async () => { await app.current.registrarMovimentoCaixa({ tipo: "sangria", valor: "10", motivo: "troco", disponivel: 100 }); });
    expect(mockSupabase.rpc.mock.calls.filter(([nome]) => nome === "registrar_movimento_caixa")).toHaveLength(1);
    expect(inseridos.filter((i) => i.tabela === "caixa_movimentos")).toHaveLength(0);
  });
});
