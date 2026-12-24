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
import { supabase } from "@/lib/supabase";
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
  supabase.reset();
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

  it("o caixa não cancela: isso fica com a gerência", async () => {
    await montar(usuario("caixa"));
    await screen.findByText(/pedidos em andamento/);
    expect(screen.queryByTitle("Cancelar este pedido")).not.toBeInTheDocument();
  });

  // Ajuste da rodada 291: o caixa que manda sair escolhe quem leva. Sem isso,
  // a corrida ficava sem entregador no pagamento da aba Entregadores e o
  // WhatsApp de saída ia sem o nome. O banco aceita (delivery_pedido_so_operacao).
  it("o caixa escolhe o entregador do pedido e o valor da corrida", async () => {
    supabase.setTableResult("delivery_entregadores", {
      data: [{ id: "e1", nome: "Rafa", ativo: true, valor_por_entrega: 7 }],
      error: null,
    });
    await montar(usuario("caixa"));
    await screen.findByText(/pedidos em andamento/);
    const seletor = await within(cartao("Bia")).findByTitle("Escolha quem vai levar este pedido");
    expect(within(seletor).getByRole("option", { name: "Rafa" })).toBeInTheDocument();
  });

  it("sem entregador cadastrado, o caixa não é mandado para uma aba que ele não tem", async () => {
    await montar(usuario("caixa"));
    await screen.findByText(/pedidos em andamento/);
    expect(within(cartao("Bia")).getByText("Nenhum entregador cadastrado. Peça a um gerente para cadastrar.")).toBeInTheDocument();
    expect(screen.queryByText(/Cadastre entregadores na aba/)).not.toBeInTheDocument();
  });

  it("a gerência sem entregador cadastrado é mandada para a aba Entregadores", async () => {
    await montar(usuario("gerente"));
    await screen.findByText(/pedidos em andamento/);
    expect(within(cartao("Bia")).getByText("Cadastre entregadores na aba “Entregadores”.")).toBeInTheDocument();
  });

  it("o gerente vê as abas todas e cancela", async () => {
    await montar(usuario("gerente"));
    await screen.findByText(/pedidos em andamento/);
    expect(abas()).toEqual(["Pedidos", "Fechamento", "Cardápio", "Complementos", "Entregadores", "Entrega e taxas"]);
    expect(within(cartao("Bia")).getByTitle("Cancelar este pedido")).toBeInTheDocument();
  });

  // Segurança S-1 da rodada 291: a rota abriu para quem vê os pedidos, e o
  // botão do topo olhava só o cargo. Abrir e fechar a loja grava a
  // configuração do delivery, que segue a permissão de produtos.
  it("gerente ou administrador sem a permissão de produtos vê os pedidos, mas não abre nem fecha a loja", async () => {
    for (const cargo of ["gerente", "admin"]) {
      setAppMock({ currentUser: usuario(cargo, { produtos: false }) });
      const tela = render(<DeliveryView notify={vi.fn()} />);
      await within(tela.container).findByText(/pedidos em andamento/);
      expect(abas(), cargo).toEqual(["Pedidos"]);
      expect(within(tela.container).queryByRole("button", { name: /Fechar delivery|Abrir delivery/ }), cargo).not.toBeInTheDocument();
      tela.unmount();
    }
  });

  it("com o horário automático, a gerência sem a permissão de produtos também não recebe o selo do automático", async () => {
    carregarConfigDelivery.mockResolvedValue({
      data: { aberto: true, pedido_minimo: 0, tempo_preparo_min: 30, horario: { auto: true }, faixas_taxa: [] },
      error: null,
    });
    await montar(usuario("gerente", { produtos: false }));
    await screen.findByText(/pedidos em andamento/);
    expect(screen.queryByText(/no automático/)).not.toBeInTheDocument();
  });

  it("a gerência com a permissão de produtos continua abrindo e fechando a loja pelo topo", async () => {
    await montar(usuario("gerente"));
    expect(await screen.findByRole("button", { name: "Fechar delivery" })).toBeInTheDocument();
  });

  it("garçom com a permissão de produtos abre a configuração, sem a aba Pedidos: o banco não deixa ele ler o pedido", async () => {
    await montar(usuario("garcom", { produtos: true }));
    expect(await screen.findByText(/Nenhum produto no delivery ainda/)).toBeInTheDocument();
    expect(abas()).toEqual(["Cardápio", "Complementos", "Entregadores", "Entrega e taxas"]);
    expect(screen.queryByRole("button", { name: "Aceitar e preparar" })).not.toBeInTheDocument();
  });
});
