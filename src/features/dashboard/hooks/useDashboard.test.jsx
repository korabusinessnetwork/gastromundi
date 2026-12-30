// @vitest-environment jsdom
// Rodada 346: o custo dos pratos é só da gerência, também no Painel. O Caixa com a
// permissão Relatórios abre o Painel e deixou de receber as fichas técnicas: o aviso
// do custo não aparece para ele, em vez de dizer que está tudo certo ou que falhou.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, screen, waitFor } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import DashboardView from "@/features/dashboard/desktop/DashboardView";
import { useDashboard } from "./useDashboard";

const LATTE = { id: 1, name: "Latte gelado", price: 10, category: "Bebidas", active: true };
const FICHA = { produtoId: 1, rendimento: "1", ingredientes: [{ qtd: "1", custoUnit: "6" }] };
const RESUMO = { faturamento: 100, numero_vendas: 2, por_dia: [], por_hora: [], por_metodo: [], por_origem: [], top_produtos: [] };

const supa = () => mockSupabase.current;
let pedidas;
/** O que a loja tem gravado; `ve` são as chaves que o banco mostra a quem está logado. */
function config(gravado, ve = Object.keys(gravado)) {
  const padrao = supa().from.getMockImplementation();
  supa().from.mockImplementation((tabela) => {
    if (tabela !== "config") return padrao(tabela);
    // Cada leitura guarda a própria chave: o Painel faz três ao mesmo tempo.
    let chave;
    const linha = () => (ve.includes(chave) && chave in gravado ? { key: chave, value: gravado[chave] } : null);
    const consulta = {
      select: () => consulta,
      eq: (_, k) => { chave = k; pedidas.push(k); return consulta; },
      maybeSingle: () => Promise.resolve({ data: linha(), error: null }),
      single: () => Promise.resolve(linha() ? { data: linha(), error: null } : { data: null, error: { code: "PGRST116" } }),
    };
    return consulta;
  });
}
const como = (role) => setAppMock({ currentUser: { id: 3, name: "Pessoa", username: "pessoa", role, permissions: { relatorio: true } }, products: [LATTE] });

beforeEach(() => {
  pedidas = [];
  supa().reset();
  supa().setRpcResult("relatorio_vendas", { data: RESUMO, error: null });
  supa().setRpcResult("gestao_ativa_no_cadastro", { data: true, error: null });
  config({ fichas_tecnicas: [FICHA], cmv_maximo: 50, meta_faturamento_mensal: 9000 });
});

describe("useDashboard, o custo dos pratos", () => {
  it.each(["gerente", "admin"])("para o %s, o produto acima do custo máximo aparece como sempre", async (role) => {
    como(role);
    const { result } = renderHook(() => useDashboard());
    await waitFor(() => expect(result.current.cmv.acima.map((p) => p.nome)).toEqual(["Latte gelado"]));
    await waitFor(() => expect(result.current.cmv.limite).toBe(50));
    expect(result.current.custoNaoConferido).toBe(false);
    expect(result.current.meta).toBe(9000);
  });

  it("o caixa com Relatórios nem pede as fichas, e a tela não fala de custo", async () => {
    config({ fichas_tecnicas: [FICHA], cmv_maximo: 50, meta_faturamento_mensal: 9000 }, ["meta_faturamento_mensal"]);
    supa().setRpcResult("gestao_ativa_no_cadastro", { data: false, error: null });
    como("caixa");
    const { result } = renderHook(() => useDashboard());
    await waitFor(() => expect(result.current.meta).toBe(9000));
    expect(result.current).toMatchObject({ cmv: null, custoNaoConferido: false });
    expect(pedidas).toEqual(["meta_faturamento_mensal"]);
  });

  // A pessoa rebaixada com o Painel aberto: as fichas que ela já tinha lido saem da conta.
  it("quem deixa de ser da gerência com o Painel aberto para de ver o custo", async () => {
    como("gerente");
    const { result, rerender } = renderHook(() => useDashboard());
    await waitFor(() => expect(result.current.cmv.acima).toHaveLength(1));
    como("caixa");
    await act(async () => rerender());
    expect(result.current.cmv).toBeNull();
  });

  it("a gerência que não consegue ler as fichas continua sendo avisada, e não lê que está tudo certo", async () => {
    config({ fichas_tecnicas: [FICHA] }, []);
    supa().setRpcResult("gestao_ativa_no_cadastro", { data: false, error: null });
    como("gerente");
    const { result } = renderHook(() => useDashboard());
    await waitFor(() => expect(result.current.custoNaoConferido).toBe(true));
  });

  it("na tela do caixa, o quadro de atenção não fala de custo nem de falha", async () => {
    config({ fichas_tecnicas: [FICHA] }, []);
    supa().setRpcResult("gestao_ativa_no_cadastro", { data: false, error: null });
    como("caixa");
    renderWithProviders(<DashboardView />);
    expect(await screen.findByText("Nada pedindo atenção agora.")).toBeInTheDocument();
    expect(screen.queryByText(/custo/i)).toBeNull();
  });
});
