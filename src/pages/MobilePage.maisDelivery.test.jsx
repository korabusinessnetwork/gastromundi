// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));

import { setAppMock } from "@/test/mockApp";
import MobilePage from "./MobilePage";

/**
 * Integração da rodada 291 (g4): o cartão Delivery do Mais aparecia pela
 * permissão de PDV, e não pela regra única do delivery. O garçom com o PDV
 * ligado via o cartão e caía numa tela que não abre para ele; o caixa com o
 * PDV desligado, que a regra deixa ver os pedidos, não via o cartão.
 */
async function abrirMais(currentUser) {
  setAppMock({ caixaAberto: true, currentUser, pending: [], products: [], sales: [], moduloHabilitado: () => true });
  render(<MemoryRouter><MobilePage /></MemoryRouter>);
  await act(async () => {});
  await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Mais/ })); });
}

describe("o cartão Delivery do Mais segue a regra única do delivery (integração da rodada 291)", () => {
  it("o garçom com o PDV ligado não vê o cartão Delivery", async () => {
    await abrirMais({ id: 3, name: "Bruno", username: "bruno", role: "garcom", permissions: { palm: true, pdv: true } });
    expect(screen.getByText("Caixa e cobrança")).toBeInTheDocument();
    expect(screen.queryByText("Pedidos para entrega")).toBeNull();
  });

  it("o caixa com o PDV desligado vê o cartão Delivery", async () => {
    await abrirMais({ id: 4, name: "Caio", username: "caio", role: "caixa", permissions: { palm: true, pdv: false } });
    expect(screen.getByText("Pedidos para entrega")).toBeInTheDocument();
  });
});
