// @vitest-environment jsdom
//
// Rodada 298 (reteste do QA de 24/12/2026): o administrador deu ao Caixa a
// permissão de Cadastro de produtos, e o caixa abriu Delivery, Cardápio. As
// seis chaves ficavam desligadas para o toque (o banco também recusa: só a
// gestão muda o cardápio online), sem nenhum texto dizendo por quê, e o title
// continuava "Está no cardápio online. Clique para tirar do ar.". A seção
// Combos ainda mandava usar a chave. Agora a tela diz que é da gerência e a
// chave travada não convida a clicar.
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

import { setAppMock } from "@/test/mockApp";
import { supabase } from "@/lib/supabase";
import { getPermissions } from "@/constants/roles";
import DeliveryView from "./DeliveryView";

const usuario = (role, extra = {}) => ({
  id: 9, username: role, name: `Pessoa ${role}`, role, permissions: { ...getPermissions(role), ...extra },
});
const PRODUTOS = [
  { id: 1, name: "X-Burger", price: 25, category: "Lanches", active: true },
  { id: 2, name: "VERIF QA", price: 13, category: "Lanches", active: false },
  { id: 3, name: "Suco de Laranja", price: 9, category: "Bebidas", active: true },
];
const LINHAS = [
  { id: "l1", produto_id: 1, disponivel: true, ordem: 0 },
  { id: "l2", produto_id: 2, disponivel: true, ordem: 1 },
  { id: "l3", produto_id: 3, disponivel: false, ordem: 2 },
];
const COMBO = {
  id: "c1", nome: "Combo Salada", preco_total: 45, ativo: true, disponivel_delivery: true, foto_url: null, descricao: null,
  item_principal_id: 1, combo_produtos: [], combo_subprodutos: [],
};

// A aba lista também o que está fora do site (chave desligada), então o aviso
// não diz "o que está no site" (ajuste 1 da revisão da rodada 298).
const AVISO = "Só a gerência muda o cardápio online. Aqui você confere o cardápio do delivery.";

async function abrirCardapio(currentUser) {
  setAppMock({ currentUser, products: PRODUTOS });
  render(<DeliveryView notify={vi.fn()} />);
  await screen.findByText(/pedidos em andamento|nenhum pedido por aqui ainda|itens? no cardápio online/i);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cardápio" })); });
}
const card = (nome) => screen.getByText(nome, { selector: ".delivery-view__card-nome" }).closest(".delivery-view__card");
const chave = (nome) => within(card(nome)).getByRole("switch");
// Tudo o que a aba escreve para quem olha: o texto e os title e aria-label.
const textosDaAba = () => {
  const area = document.querySelector(".delivery-view__area");
  const atributos = [...area.querySelectorAll("[title], [aria-label]")]
    .flatMap((n) => [n.getAttribute("title"), n.getAttribute("aria-label")])
    .filter(Boolean);
  return [area.textContent, ...atributos];
};

beforeEach(() => {
  vi.clearAllMocks();
  supabase.reset();
  usePedidosDelivery.mockReturnValue({ pedidos: [], carregando: false, erro: null, recarregar: vi.fn(async () => {}) });
  listarProdutosDelivery.mockResolvedValue({ data: LINHAS, error: null });
  carregarConfigDelivery.mockResolvedValue({ data: { aberto: true, horario: {}, faixas_taxa: [] }, error: null });
  supabase.setTableResult("combos", { data: [COMBO], error: null });
  supabase.setRpcResult("cardapio_publico", {
    data: { produtos: [{ produto_id: 1 }], combos: [{ combo_id: "c1" }] },
    error: null,
  });
});

describe("DeliveryView, o cardápio que o caixa só confere", () => {
  it("o caixa com a permissão de produtos lê que o cardápio online é da gerência", async () => {
    await abrirCardapio(usuario("caixa", { produtos: true }));
    expect(await screen.findByText(AVISO)).toBeInTheDocument();
  });

  it("a chave travada do produto diz por quê e não convida a clicar", async () => {
    await abrirCardapio(usuario("caixa", { produtos: true }));
    await waitFor(() => card("X-Burger"));
    expect(chave("X-Burger")).toBeDisabled();
    expect(chave("X-Burger")).toHaveAttribute("title", "Está no cardápio online. Só a gerência tira do ar.");
    expect(chave("Suco de Laranja")).toHaveAttribute("title", "Fora do cardápio online. Só a gerência volta a oferecer.");
    const fora = chave("VERIF QA").getAttribute("title");
    expect(fora).toMatch(/^Ligado no delivery, mas fora do cardápio online\./);
    expect(fora).toMatch(/Só a gerência muda esta chave\.$/);
    for (const nome of ["X-Burger", "Suco de Laranja", "VERIF QA"]) {
      expect(chave(nome).getAttribute("title"), nome).not.toMatch(/Clique/);
    }
  });

  it("o combo também: chave travada sem Clique, e a seção não manda usar a chave", async () => {
    await abrirCardapio(usuario("caixa", { produtos: true }));
    const c = await waitFor(() => card("Combo Salada"));
    expect(within(c).getByRole("switch")).toBeDisabled();
    expect(within(c).getByRole("switch")).toHaveAttribute("title", "Está no cardápio online. Só a gerência tira do site.");
    expect(screen.queryByText(/Use a chave para tirar um combo/)).toBeNull();
    expect(screen.getByText(/Só a gerência tira um combo do site ou muda a foto e a descrição\./)).toBeInTheDocument();
  });

  it("a gerência não vê o aviso, e a chave dela segue convidando a mexer", async () => {
    await abrirCardapio(usuario("gerente", { produtos: true }));
    await waitFor(() => card("X-Burger"));
    expect(screen.queryByText(AVISO)).toBeNull();
    expect(chave("X-Burger")).toBeEnabled();
    expect(chave("X-Burger")).toHaveAttribute("title", "Está no cardápio online. Clique para tirar do ar.");
    const c = await waitFor(() => card("Combo Salada"));
    expect(within(c).getByRole("switch")).toHaveAttribute("title", "Está no cardápio online. Clique para tirar do ar só do site.");
    expect(screen.getByText(/Use a chave para tirar um combo só do site/)).toBeInTheDocument();
  });

  // Ajuste 1 da revisão: o produto sem descrição dizia "clique em editar para
  // caprichar" também para o caixa, que não tem o botão Editar.
  it("nenhum texto da aba convida o caixa a clicar, nem o do produto sem descrição", async () => {
    await abrirCardapio(usuario("caixa", { produtos: true }));
    await waitFor(() => card("Combo Salada"));
    expect(within(card("X-Burger")).getByText("Sem descrição.")).toBeInTheDocument();
    expect(within(card("X-Burger")).queryByRole("button", { name: /editar/i })).toBeNull();
    for (const texto of textosDaAba()) {
      expect(texto).not.toMatch(/clique/i);
    }
  });

  it("com o cardápio vazio, o caixa não é mandado a clicar num botão que não tem", async () => {
    listarProdutosDelivery.mockResolvedValue({ data: [], error: null });
    await abrirCardapio(usuario("caixa", { produtos: true }));
    expect(await screen.findByText("Nenhum produto no delivery ainda")).toBeInTheDocument();
    expect(screen.getByText("A gerência ainda não pôs produtos no cardápio online.")).toBeInTheDocument();
    for (const texto of textosDaAba()) {
      expect(texto).not.toMatch(/clique|use .Importar/i);
    }
  });

  it("para a gerência, o produto sem descrição segue chamando para editar", async () => {
    await abrirCardapio(usuario("gerente", { produtos: true }));
    await waitFor(() => card("X-Burger"));
    expect(within(card("X-Burger")).getByText("Sem descrição, clique em editar para caprichar.")).toBeInTheDocument();
  });
});
