// @vitest-environment jsdom
//
// Rodada 291 (QA de 24/12/2026, g4): no celular, avançar e cancelar apareciam
// para qualquer um que entrasse no módulo, sem olhar o cargo, enquanto o
// computador escondia tudo de quem não era da gerência. A regra agora é uma
// só (regras/acessoAoDelivery.js), a do banco: caixa, gerente e administrador
// andam com o pedido; cancelar é da gerência; o garçom não lê pedido.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const { usePedidosDelivery } = vi.hoisted(() => ({ usePedidosDelivery: vi.fn() }));
vi.mock("@/features/delivery/hooks/usePedidosDelivery", () => ({ usePedidosDelivery }));
vi.mock("@/features/delivery/dados/deliveryPedidos", async (importOriginal) => ({
  ...(await importOriginal()),
  carregarItensPedido: vi.fn(async () => ({ data: [], error: null })),
  avancarPedido: vi.fn(async () => ({ error: null, proximo: "entregue" })),
  cancelarPedido: vi.fn(async () => ({ error: null })),
}));
vi.mock("@/features/delivery/dados/admin", () => ({
  carregarConfigDelivery: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock("@/features/delivery/dados/entregadores", () => ({
  listarEntregadores: vi.fn(async () => ({ data: [], error: null })),
}));

import { setAppMock } from "@/test/mockApp";
import { getPermissions } from "@/constants/roles";
import DeliveryModulo from "./DeliveryModulo";

const EM_ROTA = {
  id: "p2", numero: "261224-002", status: "saiu_entrega", cliente_nome: "Bia", total: 61,
  created_at: new Date().toISOString(),
};

const usuario = (role, extra = {}) => ({
  id: 7, username: role, name: `Pessoa ${role}`, role, permissions: { ...getPermissions(role), ...extra },
});

async function abrirEmRota(currentUser) {
  const user = userEvent.setup();
  setAppMock({ currentUser });
  render(<DeliveryModulo onVoltar={vi.fn()} />);
  await user.click(screen.getByRole("tab", { name: /Saiu p\/ entrega/ }));
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
  usePedidosDelivery.mockReturnValue({ pedidos: [EM_ROTA], carregando: false, erro: null, recarregar: vi.fn(async () => {}) });
});

describe("DeliveryModulo, a mesma regra do computador", () => {
  it("o caixa confirma a entrega e não vê o Cancelar", async () => {
    await abrirEmRota(usuario("caixa"));
    expect(screen.getByRole("button", { name: "Confirmar entrega" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Cancelar$/ })).not.toBeInTheDocument();
  });

  it("o gerente confirma e cancela", async () => {
    await abrirEmRota(usuario("gerente"));
    expect(screen.getByRole("button", { name: "Confirmar entrega" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Cancelar$/ })).toBeInTheDocument();
  });

  it("o garçom, mesmo com produtos ou caixa liberados, não vê botão que o banco recusa e é avisado de quem cuida", async () => {
    setAppMock({ currentUser: usuario("garcom", { produtos: true, pdv: true }) });
    render(<DeliveryModulo onVoltar={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Confirmar entrega" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Cancelar$/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Os pedidos do delivery ficam com o caixa, o gerente e o administrador/)).toBeInTheDocument();
  });
});
