// @vitest-environment jsdom
//
// Rodada 291 (QA de 24/12/2026, g9): o painel dizia "Está no cardápio
// online" para o combo com subproduto desativado e para o produto
// desabilitado no PDV, e o cabeçalho contava toda linha de produto_delivery.
// Agora o painel pergunta ao banco o que a vitrine mostra (cardapio_publico)
// e diz no card por que o item está fora.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, within, fireEvent, act, waitFor } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

const { usePedidosDelivery, listarProdutosDelivery, carregarConfigDelivery, salvarProdutoDelivery } = vi.hoisted(() => ({
  usePedidosDelivery: vi.fn(),
  listarProdutosDelivery: vi.fn(),
  carregarConfigDelivery: vi.fn(),
  salvarProdutoDelivery: vi.fn(),
}));
vi.mock("@/features/delivery/hooks/usePedidosDelivery", () => ({ usePedidosDelivery }));
vi.mock("@/features/delivery/deliveryAdmin", async (importOriginal) => ({
  ...(await importOriginal()),
  listarProdutosDelivery,
  carregarConfigDelivery,
  salvarProdutoDelivery,
}));
vi.mock("./MapaRaioEntrega", () => ({ default: () => null }));

import { setAppMock } from "@/test/mockApp";
import { supabase } from "@/lib/supabase";
import DeliveryView from "./DeliveryView";

const ADMIN = { id: 1, username: "dono", name: "Dono", role: "admin", permissions: { produtos: true, pdv: true } };
const PRODUTOS = [
  { id: 1, name: "X-Burger", price: 25, category: "Lanches", active: true },
  { id: 2, name: "VERIF QA", price: 13, category: "Lanches", active: false },
  { id: 3, name: "Suco de Laranja", price: 9, category: "Bebidas", active: true },
];
const LINHAS = [
  { id: "l1", produto_id: 1, disponivel: true, ordem: 0 },
  { id: "l2", produto_id: 2, disponivel: true, ordem: 1 },
  { id: "l3", produto_id: 3, disponivel: true, ordem: 2 },
];
const COMBO = {
  id: "c1", nome: "Combo Salada", preco_total: 45, ativo: true, disponivel_delivery: true, foto_url: null, descricao: null,
  item_principal_id: 1, combo_produtos: [{ produto_id: 3 }],
  combo_subprodutos: [{ subproduto_id: "s1", subprodutos: { id: "s1", nome: "Molho QA Verif", ativo: false } }],
};

async function abrirCardapio() {
  render(<DeliveryView notify={vi.fn()} />);
  await screen.findByText(/pedidos em andamento|nenhum pedido por aqui ainda/i);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cardápio" })); });
}

const card = (nome) => screen.getByText(nome, { selector: ".delivery-view__card-nome" }).closest(".delivery-view__card");

beforeEach(() => {
  vi.clearAllMocks();
  supabase.reset();
  setAppMock({ currentUser: ADMIN, products: PRODUTOS });
  usePedidosDelivery.mockReturnValue({ pedidos: [], carregando: false, erro: null, recarregar: vi.fn(async () => {}) });
  listarProdutosDelivery.mockResolvedValue({ data: LINHAS, error: null });
  carregarConfigDelivery.mockResolvedValue({ data: { aberto: true, horario: {}, faixas_taxa: [] }, error: null });
  salvarProdutoDelivery.mockResolvedValue({ data: {}, error: null });
  supabase.setTableResult("combos", { data: [COMBO], error: null });
  // O cliente vê X-Burger e Suco; o VERIF QA (desabilitado no PDV) e o combo
  // (subproduto desativado) estão fora.
  supabase.setRpcResult("cardapio_publico", {
    data: { produtos: [{ produto_id: 1 }, { produto_id: 3 }], combos: [] },
    error: null,
  });
});

describe("DeliveryView, o que está de fato no site", () => {
  it("o cabeçalho conta o que a vitrine mostra, e pergunta com o slug da loja", async () => {
    render(<DeliveryView notify={vi.fn()} />);
    expect(await screen.findByText("2 itens no cardápio online")).toBeInTheDocument();
    expect(supabase.calls).toContainEqual({ rpc: "cardapio_publico", args: [{ p_slug: "gastromundi" }] });
  });

  it("o combo com subproduto desativado diz por que está fora, e não que está no ar", async () => {
    await abrirCardapio();
    const c = await waitFor(() => card("Combo Salada"));
    expect(within(c).getByText("Fora do site: Molho QA Verif está desativado.")).toBeInTheDocument();
    expect(within(c).getByRole("switch").getAttribute("title")).not.toMatch(/Está no cardápio online/);
  });

  it("o produto desabilitado no PDV diz isso no card, e o que está no ar não ganha aviso", async () => {
    await abrirCardapio();
    const verif = await waitFor(() => card("VERIF QA"));
    expect(within(verif).getByText("Desabilitado no PDV, fora do cardápio online.")).toBeInTheDocument();
    expect(within(verif).getByRole("switch").getAttribute("title")).not.toMatch(/Está no cardápio online/);
    const burger = card("X-Burger");
    expect(within(burger).queryByText(/fora do cardápio online|Fora do site/)).not.toBeInTheDocument();
    expect(within(burger).getByRole("switch")).toHaveAttribute("title", "Está no cardápio online. Clique para tirar do ar.");
  });

  it("desligar um produto pela chave relê a vitrine, e o cabeçalho acompanha", async () => {
    await abrirCardapio();
    await waitFor(() => card("Suco de Laranja"));
    supabase.setRpcResult("cardapio_publico", { data: { produtos: [{ produto_id: 1 }], combos: [] }, error: null });
    listarProdutosDelivery.mockResolvedValue({ data: LINHAS.map((l) => (l.id === "l3" ? { ...l, disponivel: false } : l)), error: null });
    await act(async () => { fireEvent.click(within(card("Suco de Laranja")).getByRole("switch")); });
    expect(await screen.findByText("1 item no cardápio online")).toBeInTheDocument();
  });

  it("sem conseguir ler a vitrine, conta pelo cadastro: chave ligada e nada que tire do site", async () => {
    supabase.setRpcError("cardapio_publico", { message: "rede" });
    render(<DeliveryView notify={vi.fn()} />);
    expect(await screen.findByText("2 itens no cardápio online")).toBeInTheDocument();
  });
});
