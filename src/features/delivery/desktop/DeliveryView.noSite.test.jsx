// @vitest-environment jsdom
//
// Rodada 291 (QA de 24/12/2026, g9): o painel dizia "Está no cardápio
// online" para o combo com subproduto desativado e para o produto
// desabilitado no PDV, e o cabeçalho contava toda linha de produto_delivery.
// Agora o painel pergunta ao banco o que a vitrine mostra (cardapio_publico)
// e diz no card por que o item está fora.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, within, fireEvent, act, waitFor } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

const { usePedidosDelivery, listarProdutosDelivery, carregarConfigDelivery, salvarProdutoDelivery, atualizarConfigDelivery } = vi.hoisted(() => ({
  usePedidosDelivery: vi.fn(),
  listarProdutosDelivery: vi.fn(),
  carregarConfigDelivery: vi.fn(),
  salvarProdutoDelivery: vi.fn(),
  atualizarConfigDelivery: vi.fn(),
}));
vi.mock("@/features/delivery/hooks/usePedidosDelivery", () => ({ usePedidosDelivery }));
vi.mock("@/features/delivery/deliveryAdmin", async (importOriginal) => ({
  ...(await importOriginal()),
  listarProdutosDelivery,
  carregarConfigDelivery,
  salvarProdutoDelivery,
  atualizarConfigDelivery,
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

// Segura a próxima leitura da vitrine até o teste soltar, para ver a tela
// enquanto a releitura está em voo.
const rpcOriginal = supabase.rpc.getMockImplementation();
function segurarProximaVitrine() {
  let soltar;
  const pendente = new Promise((r) => { soltar = r; });
  supabase.rpc.mockImplementation((nome, args) => {
    if (nome !== "cardapio_publico") return rpcOriginal(nome, args);
    supabase.rpc.mockImplementation(rpcOriginal);
    return pendente;
  });
  return (resposta) => act(async () => { soltar(resposta); await pendente; });
}
afterEach(() => { supabase.rpc.mockImplementation(rpcOriginal); });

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

  // Ajuste da rodada 291 (revisão, ponto 5): ao ligar a chave, o cartão era
  // desenhado com a vitrine de antes da gravação e dizia que o item ligado
  // estava fora do site, até a releitura voltar.
  it("ligar um produto não mostra o aviso geral enquanto a vitrine é relida, e o cabeçalho diz que está conferindo", async () => {
    const desligado = LINHAS.map((l) => (l.id === "l3" ? { ...l, disponivel: false } : l));
    listarProdutosDelivery.mockResolvedValue({ data: desligado, error: null });
    supabase.setRpcResult("cardapio_publico", { data: { produtos: [{ produto_id: 1 }], combos: [] }, error: null });
    await abrirCardapio();
    expect(await screen.findByText("1 item no cardápio online")).toBeInTheDocument();

    const soltar = segurarProximaVitrine();
    listarProdutosDelivery.mockResolvedValue({ data: LINHAS, error: null });
    await act(async () => { fireEvent.click(within(card("Suco de Laranja")).getByRole("switch")); });
    const suco = card("Suco de Laranja");
    expect(within(suco).getByRole("switch")).toHaveAttribute("aria-checked", "true");
    expect(within(suco).queryByText(/Fora do site agora/)).not.toBeInTheDocument();
    expect(within(suco).getByRole("switch").getAttribute("title")).not.toMatch(/fora do cardápio online/);
    expect(screen.getByText("Conferindo o cardápio online…")).toBeInTheDocument();

    await soltar({ data: { produtos: [{ produto_id: 1 }, { produto_id: 3 }], combos: [] }, error: null });
    expect(await screen.findByText("2 itens no cardápio online")).toBeInTheDocument();
    expect(within(card("Suco de Laranja")).queryByText(/Fora do site/)).not.toBeInTheDocument();
  });

  it("ligar um combo não mostra o aviso geral enquanto a vitrine é relida", async () => {
    const comboBom = { ...COMBO, disponivel_delivery: false, combo_subprodutos: [] };
    supabase.setTableResult("combos", { data: [comboBom], error: null });
    await abrirCardapio();
    await waitFor(() => card("Combo Salada"));
    expect(await screen.findByText("2 itens no cardápio online")).toBeInTheDocument();

    const soltar = segurarProximaVitrine();
    await act(async () => { fireEvent.click(within(card("Combo Salada")).getByRole("switch")); });
    const c = card("Combo Salada");
    expect(within(c).getByRole("switch")).toHaveAttribute("aria-checked", "true");
    expect(within(c).queryByText(/Fora do site agora/)).not.toBeInTheDocument();

    await soltar({ data: { produtos: [{ produto_id: 1 }, { produto_id: 3 }], combos: [{ combo_id: "c1" }] }, error: null });
    expect(await screen.findByText("3 itens no cardápio online")).toBeInTheDocument();
  });

  it("se a releitura confirma que o item ligado ficou fora, aí sim o cartão avisa", async () => {
    const desligado = LINHAS.map((l) => (l.id === "l3" ? { ...l, disponivel: false } : l));
    listarProdutosDelivery.mockResolvedValue({ data: desligado, error: null });
    supabase.setRpcResult("cardapio_publico", { data: { produtos: [{ produto_id: 1 }], combos: [] }, error: null });
    await abrirCardapio();
    await screen.findByText("1 item no cardápio online");
    listarProdutosDelivery.mockResolvedValue({ data: LINHAS, error: null });
    await act(async () => { fireEvent.click(within(card("Suco de Laranja")).getByRole("switch")); });
    expect(await within(card("Suco de Laranja")).findByText("Fora do site agora. Confira o cadastro e o que acabou na cozinha.")).toBeInTheDocument();
  });

  // Segurança A-1 da rodada 291: a loja que nunca salvou o delivery recebe
  // NULL da cardapio_publico, e todo cartão ligado mandava conferir o cadastro
  // e a cozinha, que estavam certos.
  it("loja que nunca salvou o delivery: o cabeçalho e os cartões dizem o que põe o cardápio no ar", async () => {
    supabase.setRpcResult("cardapio_publico", { data: null, error: null });
    carregarConfigDelivery.mockResolvedValue({ data: null, error: null });
    await abrirCardapio();
    expect(await screen.findByText("O cardápio online ainda não está no ar: toque em Abrir delivery ou preencha a aba Entrega e taxas.")).toBeInTheDocument();
    expect(screen.queryByText(/itens? no cardápio online/)).not.toBeInTheDocument();
    const burger = await waitFor(() => card("X-Burger"));
    // O cartão diz o que acontece; o que fazer fica só no cabeçalho, que sabe se
    // esta pessoa tem o botão Abrir delivery (integração da rodada 291).
    expect(within(burger).getByText("Fora do site: o cardápio online ainda não está no ar.")).toBeInTheDocument();
    expect(burger).not.toHaveTextContent("Toque em Abrir delivery");
    expect(screen.queryByText(/Confira o cadastro e o que acabou na cozinha/)).not.toBeInTheDocument();
    expect(within(card("Combo Salada")).queryByText(/Molho QA Verif/)).not.toBeInTheDocument();
  });

  it("depois de tocar em Abrir delivery, a vitrine é relida e o cabeçalho volta a contar", async () => {
    supabase.setRpcResult("cardapio_publico", { data: null, error: null });
    carregarConfigDelivery.mockResolvedValue({ data: null, error: null });
    atualizarConfigDelivery.mockResolvedValue({ data: { aberto: true, horario: {}, faixas_taxa: [] }, error: null });
    await abrirCardapio();
    await screen.findByText(/ainda não está no ar/, { selector: ".delivery-view__sub" });
    supabase.setRpcResult("cardapio_publico", { data: { produtos: [{ produto_id: 1 }, { produto_id: 3 }], combos: [] }, error: null });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Abrir delivery" })); });
    expect(await screen.findByText("2 itens no cardápio online")).toBeInTheDocument();
    expect(screen.queryByText(/ainda não está no ar/)).not.toBeInTheDocument();
  });

  it("depois de gravar a aba Entrega e taxas, a vitrine é relida e o aviso sai", async () => {
    supabase.setRpcResult("cardapio_publico", { data: null, error: null });
    carregarConfigDelivery.mockResolvedValue({ data: null, error: null });
    atualizarConfigDelivery.mockResolvedValue({ data: { aberto: false, pedido_minimo: 20, horario: {}, faixas_taxa: [] }, error: null });
    render(<DeliveryView notify={vi.fn()} />);
    await screen.findByText(/ainda não está no ar/, { selector: ".delivery-view__sub" });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Entrega e taxas" })); });
    const minimo = await waitFor(() => {
      const campo = document.querySelector(".delivery-view__entrega-basico input");
      if (!campo) throw new Error("aba Entrega ainda carregando");
      return campo;
    });
    supabase.setRpcResult("cardapio_publico", { data: { produtos: [{ produto_id: 1 }], combos: [] }, error: null });
    await act(async () => { fireEvent.change(minimo, { target: { value: "20" } }); });
    await act(async () => { fireEvent.blur(minimo); });
    expect(atualizarConfigDelivery).toHaveBeenCalled();
    expect(await screen.findByText("1 item no cardápio online")).toBeInTheDocument();
  });

  it("quem não abre a loja é orientado a chamar a gerência", async () => {
    supabase.setRpcResult("cardapio_publico", { data: null, error: null });
    carregarConfigDelivery.mockResolvedValue({ data: null, error: null });
    setAppMock({ currentUser: { id: 2, username: "g", name: "Gil", role: "garcom", permissions: { produtos: true } }, products: PRODUTOS });
    render(<DeliveryView notify={vi.fn()} />);
    expect(await screen.findByText("O cardápio online ainda não está no ar: peça a um gerente para abrir o delivery.")).toBeInTheDocument();
  });

  it("sem conseguir ler a vitrine, conta pelo cadastro: chave ligada e nada que tire do site", async () => {
    supabase.setRpcError("cardapio_publico", { message: "rede" });
    render(<DeliveryView notify={vi.fn()} />);
    expect(await screen.findByText("2 itens no cardápio online")).toBeInTheDocument();
  });
});
