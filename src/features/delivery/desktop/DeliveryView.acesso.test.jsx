// @vitest-environment jsdom
//
// Rodada 291 (QA de 24/12/2026, g4): no computador o caixa não tinha a tela do
// delivery (a rota pedia a permissão de produtos) e, mesmo com ela, o cartão
// do pedido só mostrava os botões para a gerência. O banco deixa o caixa
// aceitar, mandar sair e confirmar a entrega; cancelar fica com a gerência, e
// a configuração do delivery com quem tem a permissão de produtos.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

const { usePedidosDelivery, listarProdutosDelivery, carregarConfigDelivery } = vi.hoisted(() => ({
  usePedidosDelivery: vi.fn(),
  listarProdutosDelivery: vi.fn(),
  carregarConfigDelivery: vi.fn(),
}));

vi.mock("@/features/delivery/hooks/usePedidosDelivery", () => ({ usePedidosDelivery }));
vi.mock("@/features/delivery/deliveryAdmin", async (importOriginal) => ({
  ...(await importOriginal()),
  listarProdutosDelivery,
  carregarConfigDelivery,
}));
vi.mock("./MapaRaioEntrega", () => ({ default: () => null }));
vi.mock("@/features/delivery/desktop/BotaoReimprimirPedido", () => ({ default: () => null }));

import { setAppMock } from "@/test/mockApp";
import { getPermissions } from "@/constants/roles";
import DeliveryView from "./DeliveryView";

const agora = new Date().toISOString();
const NOVO = { id: "p1", numero: "261224-001", status: "recebido", cliente_nome: "Ana", total: 50, created_at: agora };
const EM_ROTA = { id: "p2", numero: "261224-002", status: "saiu_entrega", cliente_nome: "Bia", total: 61, created_at: agora };

const usuario = (role, extra = {}) => ({
  id: 9, username: role, name: `Pessoa ${role}`, role, permissions: { ...getPermissions(role), ...extra },
});

async function montar(currentUser) {
  setAppMock({ currentUser });
  render(<DeliveryView notify={vi.fn()} />);
}

const abas = () => within(document.querySelector(".delivery-view__abas")).getAllByRole("button").map((b) => b.textContent);
const cartao = (nome) => screen.getByText(nome).closest(".delivery-view__pedido");

beforeEach(() => {
  vi.clearAllMocks();
  listarProdutosDelivery.mockResolvedValue({ data: [], error: null });
  carregarConfigDelivery.mockResolvedValue({
    data: { aberto: true, pedido_minimo: 0, tempo_preparo_min: 30, horario: {}, faixas_taxa: [] },
    error: null,
  });
  usePedidosDelivery.mockReturnValue({ pedidos: [NOVO, EM_ROTA], carregando: false, erro: null, recarregar: vi.fn(async () => {}) });
});

describe("DeliveryView, o caixa na central do delivery", () => {
  it("o caixa vê só a aba Pedidos: as abas de configuração seguem com a permissão de produtos", async () => {
    await montar(usuario("caixa"));
    await screen.findByText(/pedidos em andamento/);
    expect(abas()).toEqual(["Pedidos"]);
  });

  it("o caixa aceita o pedido novo e confirma a entrega do que está em rota", async () => {
    await montar(usuario("caixa"));
    await screen.findByText(/pedidos em andamento/);
    expect(within(cartao("Ana")).getByRole("button", { name: "Aceitar e preparar" })).toBeInTheDocument();
    expect(within(cartao("Bia")).getByRole("button", { name: "Confirmar entrega" })).toBeInTheDocument();
  });

  it("o caixa não cancela nem escolhe o entregador: isso fica com a gerência", async () => {
    await montar(usuario("caixa"));
    await screen.findByText(/pedidos em andamento/);
    expect(screen.queryByTitle("Cancelar este pedido")).not.toBeInTheDocument();
    expect(screen.queryByTitle("Escolha quem vai levar este pedido")).not.toBeInTheDocument();
  });

  it("o gerente vê as abas todas e cancela", async () => {
    await montar(usuario("gerente"));
    await screen.findByText(/pedidos em andamento/);
    expect(abas()).toEqual(["Pedidos", "Fechamento", "Cardápio", "Complementos", "Entregadores", "Entrega e taxas"]);
    expect(within(cartao("Bia")).getByTitle("Cancelar este pedido")).toBeInTheDocument();
  });

  it("garçom com a permissão de produtos abre a configuração, sem a aba Pedidos: o banco não deixa ele ler o pedido", async () => {
    await montar(usuario("garcom", { produtos: true }));
    expect(await screen.findByText(/Nenhum produto no delivery ainda/)).toBeInTheDocument();
    expect(abas()).toEqual(["Cardápio", "Complementos", "Entregadores", "Entrega e taxas"]);
    expect(screen.queryByRole("button", { name: "Aceitar e preparar" })).not.toBeInTheDocument();
  });
});
