// @vitest-environment jsdom
// Revisão do delivery de 2026-12-18: o módulo do celular trocava o filtro pela
// etapa do pedido do último aviso tocado toda vez que montava. Quem tocou de
// manhã num pedido que entrou já aceito abria o Delivery pelo Mais à noite e
// caía em "Em preparo", em vez de "Recebidos".
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const { usePedidosDelivery, carregarConfigDelivery, listarEntregadores } = vi.hoisted(() => ({
  usePedidosDelivery: vi.fn(),
  carregarConfigDelivery: vi.fn(),
  listarEntregadores: vi.fn(),
}));
vi.mock("@/features/delivery/dados/admin", () => ({ carregarConfigDelivery }));
vi.mock("@/features/delivery/dados/entregadores", () => ({ listarEntregadores }));
vi.mock("@/features/delivery/hooks/usePedidosDelivery", () => ({ usePedidosDelivery }));

import { setAppMock } from "@/test/mockApp";
import { CentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import DeliveryModulo from "./DeliveryModulo";

const PEDIDO = {
  id: "p1",
  numero: 42,
  status: "em_preparo",
  cliente_nome: "Ana",
  total: 50,
  forma_pagamento: "pix",
  created_at: new Date().toISOString(),
};

function montarComFoco(foco) {
  const central = { foco, registrarPainelAberto: () => () => {} };
  render(
    <CentralPedidosDelivery.Provider value={central}>
      <DeliveryModulo onVoltar={vi.fn()} />
    </CentralPedidosDelivery.Provider>,
  );
}

const abaSelecionada = () => screen.getByRole("tab", { selected: true });

beforeEach(() => {
  vi.clearAllMocks();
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

describe("DeliveryModulo, pedido aberto pelo aviso", () => {
  it("toque de agora há pouco: abre na etapa do pedido", () => {
    montarComFoco({ id: "p1", status: "em_preparo", em: Date.now() });
    expect(abaSelecionada()).toHaveTextContent("Em preparo");
  });

  it("toque de horas atrás: abre em Recebidos, como sempre", () => {
    montarComFoco({ id: "p1", status: "em_preparo", em: Date.now() - 10 * 3_600_000 });
    expect(abaSelecionada()).toHaveTextContent("Recebidos");
  });
});
