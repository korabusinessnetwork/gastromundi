// @vitest-environment jsdom
//
// Rodada 298 (reteste do QA de 24/12/2026): no Relatório, Histórico de ações,
// a coluna Ação mostrava o código cru "delivery:status" em cada troca de etapa
// de um pedido do delivery, e os filtros eram só Todos, Vendas, Caixa e Auth:
// não havia como ver só o delivery.
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});
vi.mock("./DesempenhoReport", () => ({ default: () => <div>Desempenho</div> }));

const { contexto } = vi.hoisted(() => ({ contexto: { current: {} } }));
vi.mock("@/context/AppContext", () => {
  const gancho = () => contexto.current;
  return { useSessao: gancho, useOffline: gancho, useConfig: gancho, useCatalogo: gancho, useComandas: gancho, useCaixa: gancho };
});

import RelatorioView from "./RelatorioView";

const DELIVERY = "Pedido 261224-026: Saiu para entrega para Entregue";
const LOGIN = "Entrou no sistema";

function montar() {
  contexto.current = {
    sales: [], fechamentos: [], pending: [], users: [],
    currentUser: { role: "admin" }, tenant: null, metodosCustom: [],
  };
  const agora = new Date().toISOString();
  mockSupabase.current.setTableResult("operator_logs", { data: [
    { id: 1, operator_id: "caio", action_type: "delivery:status",
      payload: { msg: DELIVERY, name: "Caio Caixa", role: "caixa" }, created_at: agora },
    { id: 2, operator_id: "ana", action_type: "auth:login",
      payload: { msg: LOGIN, name: "Ana Admin", role: "admin" }, created_at: agora },
  ], error: null });
  render(<RelatorioView />);
  fireEvent.click(screen.getByText("Histórico de ações"));
}

const filtro = (nome) => screen.getAllByRole("button", { name: nome }).find((b) => b.classList.contains("relatorio-view__chip"));

describe("Histórico de ações, as ações do delivery", () => {
  it("a coluna Ação diz Delivery, e não o código", async () => {
    montar();
    const linha = (await screen.findByText(DELIVERY)).closest("tr");
    expect(within(linha).getByText("Delivery")).toHaveClass("relatorio-view__log-tipo");
    expect(linha).not.toHaveTextContent("delivery:status");
  });

  it("o filtro Delivery mostra só o delivery, e Todos volta a mostrar tudo", async () => {
    montar();
    await screen.findByText(DELIVERY);
    fireEvent.click(filtro("Delivery"));
    expect(screen.getByText(DELIVERY)).toBeInTheDocument();
    expect(screen.queryByText(LOGIN)).toBeNull();

    fireEvent.click(filtro("Todos"));
    expect(screen.getByText(LOGIN)).toBeInTheDocument();
  });
});
