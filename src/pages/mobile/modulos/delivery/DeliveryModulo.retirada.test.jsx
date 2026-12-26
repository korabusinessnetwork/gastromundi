// @vitest-environment jsdom
//
// Rodada 291 (QA de 24/12/2026, g7): no celular, o pedido de retirada pronto
// ia para o chip "Saiu p/ entrega", com o botão "Confirmar entrega" e o badge
// "Saiu para entrega". Agora ele tem o chip dele, "Pronto p/ retirar", e os
// botões e o badge falam de retirada.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const { usePedidosDelivery, avancarPedido } = vi.hoisted(() => ({ usePedidosDelivery: vi.fn(), avancarPedido: vi.fn() }));
vi.mock("@/features/delivery/hooks/usePedidosDelivery", () => ({ usePedidosDelivery }));
vi.mock("@/features/delivery/dados/deliveryPedidos", async (importOriginal) => ({
  ...(await importOriginal()),
  carregarItensPedido: vi.fn(async () => ({ data: [], error: null })),
  avancarPedido,
}));
vi.mock("@/features/delivery/dados/admin", () => ({
  carregarConfigDelivery: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock("@/features/delivery/dados/entregadores", () => ({
  listarEntregadores: vi.fn(async () => ({ data: [], error: null })),
}));

import { setAppMock } from "@/test/mockApp";
import { CentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import DeliveryModulo from "./DeliveryModulo";

const agora = new Date().toISOString();
const PREPARO = { id: "r1", numero: "261224-011", status: "em_preparo", tipo_entrega: "retirada", cliente_nome: "Rui", total: 30, created_at: agora };
const PRONTO = { id: "r2", numero: "261224-012", status: "saiu_entrega", tipo_entrega: "retirada", cliente_nome: "Lia", total: 40, created_at: agora };
const EM_ROTA = { id: "e1", numero: "261224-013", status: "saiu_entrega", tipo_entrega: "entrega", cliente_nome: "Edu", total: 50, created_at: agora };

function montar(pedidos, central = null) {
  usePedidosDelivery.mockReturnValue({ pedidos, carregando: false, erro: null, recarregar: vi.fn(async () => {}) });
  const user = userEvent.setup();
  const tela = <DeliveryModulo onVoltar={vi.fn()} />;
  render(central ? <CentralPedidosDelivery.Provider value={central}>{tela}</CentralPedidosDelivery.Provider> : tela);
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
  setAppMock();
});

describe("DeliveryModulo, pedido de retirada", () => {
  it("no preparo, o botão é 'Pronto para retirar'", async () => {
    const user = montar([PREPARO]);
    await user.click(screen.getByRole("tab", { name: /Em preparo/ }));
    expect(screen.getByRole("button", { name: "Pronto para retirar" })).toBeInTheDocument();
  });

  it("a retirada pronta fica no chip 'Pronto p/ retirar', com 'Confirmar retirada' e o badge da retirada", async () => {
    const user = montar([PRONTO, EM_ROTA]);
    await user.click(screen.getByRole("tab", { name: /Saiu p\/ entrega/ }));
    expect(screen.getByText(/Edu/)).toBeInTheDocument();
    expect(screen.queryByText(/Lia/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar entrega" })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Pronto p\/ retirar/ }));
    expect(screen.getByText(/Lia/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar retirada" })).toBeInTheDocument();
    expect(screen.getByText("Pronto para retirar", { selector: ".mod-badge" })).toBeInTheDocument();
  });

  it("o aviso de sucesso fala de retirada", async () => {
    avancarPedido.mockResolvedValueOnce({ data: {}, error: null, proximo: "saiu_entrega" });
    const user = montar([PREPARO]);
    await user.click(screen.getByRole("tab", { name: /Em preparo/ }));
    await user.click(screen.getByRole("button", { name: "Pronto para retirar" }));
    expect(await screen.findByText("Pedido #261224-011: pronto para retirar.")).toBeInTheDocument();
  });

  it("tocar no aviso de uma retirada pronta abre no chip dela", () => {
    montar([PRONTO], { foco: { id: "r2", status: "saiu_entrega", em: Date.now() }, registrarPainelAberto: () => () => {} });
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent(/Pronto p\/ retirar/);
  });
});
