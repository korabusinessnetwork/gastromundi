// @vitest-environment jsdom
// Revisão do delivery de 2026-12-18, item 8, no celular: o botão do WhatsApp
// mandava "Olá! Aqui é do delivery", sem o nome da loja, e o Ver itens não
// mostrava o que o cliente escolheu.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const { carregarItensPedido, usePedidosDelivery, carregarConfigDelivery, listarEntregadores } = vi.hoisted(() => ({
  carregarItensPedido: vi.fn(),
  usePedidosDelivery: vi.fn(),
  carregarConfigDelivery: vi.fn(),
  listarEntregadores: vi.fn(),
}));
vi.mock("@/features/delivery/dados/admin", () => ({ carregarConfigDelivery }));
vi.mock("@/features/delivery/dados/entregadores", () => ({ listarEntregadores }));
vi.mock("@/features/delivery/dados/deliveryPedidos", async (importOriginal) => ({
  ...(await importOriginal()),
  carregarItensPedido,
}));
vi.mock("@/features/delivery/hooks/usePedidosDelivery", () => ({ usePedidosDelivery }));

import { setAppMock } from "@/test/mockApp";
import DeliveryModulo from "./DeliveryModulo";

const UUID = "9b2f6a3e-1c4d-4e8f-a1b2-3c4d5e6f7a8b";
const PEDIDO = {
  id: "p1",
  numero: 42,
  status: "recebido",
  cliente_nome: "Ana",
  cliente_telefone: "11988887777",
  total: 50,
  forma_pagamento: "cartao",
  cartao_tipo: "debito",
  created_at: new Date().toISOString(),
};

const textoDoZap = () =>
  decodeURIComponent(screen.getByRole("link", { name: /Falar no WhatsApp/ }).getAttribute("href"));

beforeEach(() => {
  vi.clearAllMocks();
  carregarItensPedido.mockReset();
  setAppMock();
  carregarConfigDelivery.mockResolvedValue({ data: null, error: null });
  listarEntregadores.mockResolvedValue({ data: [], error: null });
  usePedidosDelivery.mockReturnValue({
    pedidos: [PEDIDO],
    carregando: false,
    erro: null,
    recarregar: vi.fn(() => Promise.resolve()),
  });
});

describe("DeliveryModulo, mensagens e escolhas", () => {
  it("o WhatsApp abre com o nome da loja e a mensagem da etapa do pedido", () => {
    render(<DeliveryModulo onVoltar={vi.fn()} />);
    const texto = textoDoZap();
    expect(texto).toContain("Aqui é da equipe GastroMundi.");
    expect(texto).toContain("a pagar no cartão de débito na entrega.");
    expect(texto).not.toContain("Aqui é do delivery");
  });

  it("a confirmação promete o tempo de preparo, como a do computador", async () => {
    carregarConfigDelivery.mockResolvedValue({ data: { tempo_preparo_min: 40 }, error: null });
    render(<DeliveryModulo onVoltar={vi.fn()} />);
    await waitFor(() => expect(textoDoZap()).toContain("Deve chegar em cerca de 40 min."));
  });

  it("a de saiu para entrega diz o nome do entregador", async () => {
    listarEntregadores.mockResolvedValue({ data: [{ id: 7, nome: "Rafa", ativo: true }], error: null });
    usePedidosDelivery.mockReturnValue({
      pedidos: [{ ...PEDIDO, status: "saiu_entrega", entregador_id: 7 }],
      carregando: false,
      erro: null,
      recarregar: vi.fn(() => Promise.resolve()),
    });
    const user = userEvent.setup();
    render(<DeliveryModulo onVoltar={vi.fn()} />);
    await user.click(screen.getByRole("tab", { name: /Saiu p\/ entrega/ }));
    await waitFor(() => expect(textoDoZap()).toContain("saiu para entrega com Rafa."));
  });

  it("Ver itens mostra as escolhas pelo nome e a mensagem passa a levar a lista", async () => {
    const user = userEvent.setup();
    carregarItensPedido.mockResolvedValue({
      data: [
        { id: "i1", qtd: 1, nome: "Pizza grande", complementos: [UUID, "cat:4"], escolhas_texto: "Borda: Catupiry, 2x Bacon", obs: "sem cebola" },
        { id: "i2", qtd: 1, nome: "Coca lata", complementos: [UUID], escolhas_texto: null, obs: null },
      ],
      error: null,
    });
    render(<DeliveryModulo onVoltar={vi.fn()} />);
    await user.click(screen.getByRole("button", { expanded: false }));

    expect(await screen.findByText("Borda: Catupiry, 2x Bacon")).toBeInTheDocument();
    expect(screen.getByText(/1× Coca lata/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(UUID);
    expect(document.body.textContent).not.toContain("cat:4");

    const texto = textoDoZap();
    expect(texto).toContain("• 1× Pizza grande\n   Borda: Catupiry, 2x Bacon\n   _sem cebola_");
    expect(texto).not.toContain(UUID);
  });
});
