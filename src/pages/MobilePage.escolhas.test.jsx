// @vitest-environment jsdom
//
// Rodada 195 (varredura de 2026-12-17, C8): no celular do garçom, o produto
// que no caixa pede sabor, ponto ou tamanho entrava com um toque, sem a
// escolha e pelo preço base. A cozinha recebia "1x Refrigerante" sem saber
// qual, e a conta saía sem o acréscimo. Aqui o caminho inteiro na tela: tocar,
// escolher, ver no carrinho e lançar com a escolha gravada no item.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, waitFor, within } from "@testing-library/react";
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
const buscarAberta = vi.hoisted(() => vi.fn());
vi.mock("@/features/comandas/dados/comandas", async (original) => ({
  ...(await original()),
  buscarComandaAbertaPorNumero: buscarAberta,
}));
vi.mock("@/hooks/useTravaComanda", () => ({
  useTravaComanda: () => ({ bloqueio: null }),
}));
const listarCombosParaVenda = vi.hoisted(() => vi.fn());
const carregarTodosGrupos = vi.hoisted(() => vi.fn());
vi.mock("@/features/cardapio/dados/combos", async (original) => ({
  ...(await original()),
  listarCombosParaVenda: (...a) => listarCombosParaVenda(...a),
}));
vi.mock("@/features/cardapio/dados/gruposEscolha", async (original) => ({
  ...(await original()),
  carregarTodosGrupos: (...a) => carregarTodosGrupos(...a),
}));

import { setAppMock } from "@/test/mockApp";
import { guardarTokenDeTeste } from "@/test/sessaoDeTeste";
import MobilePage from "./MobilePage";

const SUCO = { id: 2, name: "Suco", price: 9, category: "Bebidas" };
const REFRI = { id: 10, name: "Refrigerante", price: 6, category: "Bebidas" };
const COCA = { id: 11, name: "Coca", price: 6, category: "Opções" };
const FANTA = { id: 12, name: "Fanta", price: 6, category: "Opções" };
const GRUPO = {
  id: "g-refri", nome: "Qual refrigerante?", minimo: 1, maximo: 1, origem: "lista",
  regraPreco: "soma", ordem: 0,
  itens: [{ produtoId: COCA.id, preco: 2 }, { produtoId: FANTA.id, preco: 0 }],
};

let updatePending, addPending;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  addPending = vi.fn(() => Promise.resolve({ error: null }));
  window.localStorage.clear();
  buscarAberta.mockResolvedValue({ data: null, error: null });
  listarCombosParaVenda.mockResolvedValue({ data: [], error: null });
  carregarTodosGrupos.mockResolvedValue({ porProduto: { [REFRI.id]: [GRUPO] }, porCombo: {}, error: null });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const comandaSete = () => ({
  id: "ORDEM7", comanda: "7", mesa: "", apelido: null, status: "open",
  items: [], total: 0, garcom: "Bruno", created_at: new Date().toISOString(),
});

const cartao = (nome) => within(document.querySelector(".pedido-tab__grade")).getByRole("button", { name: new RegExp(nome) });

async function montar() {
  setAppMock({
    caixaAberto: true, loading: false, pending: [comandaSete()], sales: [],
    products: [SUCO, REFRI, COCA, FANTA], updatePending, addPending, addLancada: vi.fn(),
  });
  return render(<MemoryRouter><MobilePage /></MemoryRouter>);
}

const carregado = () => waitFor(() => expect(cartao("Suco")).toBeEnabled());
const textoCarrinho = () => screen.getByRole("button", { name: "Abrir carrinho do pedido" }).textContent;

describe("MobilePage, produto com escolha", () => {
  it("tocar no produto com grupo abre as escolhas e não põe nada no carrinho", async () => {
    await montar();
    await carregado();
    fireEvent.click(cartao("Refrigerante"));
    const folha = screen.getByRole("dialog", { name: "Refrigerante" });
    expect(within(folha).getByText("Qual refrigerante?")).toBeInTheDocument();
    expect(textoCarrinho()).toMatch(/0 itens/);
  });

  it("a escolha obrigatória trava o adicionar, e o item entra com a escolha e o preço dela", async () => {
    await montar();
    await carregado();
    fireEvent.click(cartao("Refrigerante"));
    const folha = screen.getByRole("dialog", { name: "Refrigerante" });
    const botao = within(folha).getByRole("button", { name: /Faça as escolhas obrigatórias/ });
    expect(botao).toBeDisabled();

    fireEvent.click(within(folha).getByRole("button", { name: /Coca/ }));
    fireEvent.click(within(folha).getByRole("button", { name: "Adicionar ao pedido" }));

    expect(screen.queryByRole("dialog", { name: "Refrigerante" })).not.toBeInTheDocument();
    expect(textoCarrinho()).toMatch(/1 item/);
    expect(textoCarrinho()).toMatch(/8,00/);
    // O carrinho mostra qual foi a escolha, para o garçom conferir.
    fireEvent.click(screen.getByRole("button", { name: "Abrir carrinho do pedido" }));
    const carrinho = screen.getByRole("dialog", { name: "Carrinho" });
    expect(within(carrinho).getByText("Coca")).toBeInTheDocument();
  });

  it("o item lançado na comanda leva a escolha e o preço com ela", async () => {
    await montar();
    await carregado();
    fireEvent.click(cartao("Refrigerante"));
    const folha = screen.getByRole("dialog", { name: "Refrigerante" });
    fireEvent.click(within(folha).getByRole("button", { name: /Coca/ }));
    fireEvent.click(within(folha).getByRole("button", { name: "Adicionar ao pedido" }));

    fireEvent.click(screen.getByRole("button", { name: "Abrir carrinho do pedido" }));
    fireEvent.click(screen.getByRole("button", { name: "Lançar pedido" }));
    const teclado = screen.getByRole("group", { name: "Teclado numérico da comanda" });
    fireEvent.click(within(teclado).getByRole("button", { name: "7" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Adicionar à Comanda" }));
    });

    const [, patch] = updatePending.mock.calls[0];
    expect(patch.items).toHaveLength(1);
    expect(patch.items[0]).toMatchObject({ id: REFRI.id, name: "Refrigerante", price: 8, qty: 1 });
    expect(patch.items[0].combo.escolhas).toEqual([
      { produtoId: COCA.id, nome: "Coca", qtd: 1, preco: 2, grupoId: "g-refri", regra: "soma" },
    ]);
    expect(patch.total).toBe(8);
  });

  it("o cartão do produto com escolha diz o preço a partir de, como no computador", async () => {
    await montar();
    await carregado();
    expect(cartao("Refrigerante")).toHaveTextContent(/a partir de/);
    expect(cartao("Suco")).not.toHaveTextContent(/a partir de/);
  });

  it("produto sem grupo continua entrando com um toque", async () => {
    await montar();
    await carregado();
    fireEvent.click(cartao("Suco"));
    expect(screen.queryByRole("dialog", { name: "Suco" })).not.toBeInTheDocument();
    expect(textoCarrinho()).toMatch(/1 item/);
    expect(textoCarrinho()).toMatch(/9,00/);
  });

  it("se as opções não carregam, avisa, trava os produtos e libera depois de tentar de novo", async () => {
    carregarTodosGrupos.mockResolvedValueOnce({ porProduto: {}, porCombo: {}, error: { message: "sem rede" } });
    await montar();

    const aviso = await screen.findByRole("alert");
    expect(aviso).toHaveTextContent(/opções/);
    expect(cartao("Suco")).toBeDisabled();
    expect(cartao("Refrigerante")).toBeDisabled();
    fireEvent.click(cartao("Refrigerante"));
    expect(screen.queryByRole("dialog", { name: "Refrigerante" })).not.toBeInTheDocument();
    expect(textoCarrinho()).toMatch(/0 itens/);

    fireEvent.click(within(aviso).getByRole("button", { name: "Tentar de novo" }));
    await carregado();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(cartao("Refrigerante"));
    expect(screen.getByRole("dialog", { name: "Refrigerante" })).toBeInTheDocument();
  });

  // Ajuste da revisão: a fila de espera juntava pelo id do produto, então a
  // segunda espera da mesma comanda virava "2 Coca" e a conta saía a mais.
  it("duas esperas da mesma comanda, uma com Coca e outra com Fanta, viram duas linhas com o preço de cada", async () => {
    await montar();
    await carregado();

    const esperarComSabor = (sabor) => {
      fireEvent.click(cartao("Refrigerante"));
      const folha = screen.getByRole("dialog", { name: "Refrigerante" });
      fireEvent.click(within(folha).getByRole("button", { name: new RegExp(sabor) }));
      fireEvent.click(within(folha).getByRole("button", { name: "Adicionar ao pedido" }));
      fireEvent.click(screen.getByRole("button", { name: "Abrir carrinho do pedido" }));
      fireEvent.click(screen.getByRole("button", { name: "Lançar pedido" }));
      const teclado = screen.getByRole("group", { name: "Teclado numérico da comanda" });
      fireEvent.click(within(teclado).getByRole("button", { name: "7" }));
      fireEvent.click(screen.getByRole("button", { name: /Deixar em espera/ }));
    };
    esperarComSabor("Coca");
    esperarComSabor("Fanta");

    fireEvent.click(screen.getByRole("button", { name: /1 pedido em espera/ }));
    const folhaEsperas = screen.getByRole("dialog", { name: "Pedidos em espera" });
    // O garçom vê qual sabor está em cada linha antes de enviar.
    expect(within(folhaEsperas).getByText("1× Refrigerante (Coca), 1× Refrigerante (Fanta)")).toBeInTheDocument();
    expect(within(folhaEsperas).getAllByText(/14,00/).length).toBeGreaterThan(0);

    await act(async () => {
      fireEvent.click(within(folhaEsperas).getByRole("button", { name: /Enviar todos/ }));
    });
    const [, patch] = updatePending.mock.calls[0];
    expect(patch.items.map((i) => [i.combo.escolhas[0].nome, i.qty, i.price])).toEqual([
      ["Coca", 1, 8],
      ["Fanta", 1, 6],
    ]);
    expect(patch.total).toBe(14);
  });

  // Ajuste da revisão: aberto sem internet, o celular travava o cardápio
  // inteiro e o garçom não tinha como lançar nada, nem o que vai para a fila.
  it("sem internet, com as opções guardadas no aparelho, o cardápio continua liberado e diz que usa as guardadas", async () => {
    guardarTokenDeTeste();
    const primeira = await montar();
    await carregado(); // carga boa: fica guardada no aparelho
    primeira.unmount();

    carregarTodosGrupos.mockResolvedValue({ porProduto: {}, porCombo: {}, error: { message: "Failed to fetch" } });
    await montar();
    await screen.findByText(/usando as que estão guardadas neste aparelho/);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(cartao("Suco")).toBeEnabled();
    fireEvent.click(cartao("Refrigerante"));
    expect(screen.getByRole("dialog", { name: "Refrigerante" })).toBeInTheDocument();
  });

  it("enquanto as opções carregam, os produtos ficam travados e a tela diz por quê", async () => {
    carregarTodosGrupos.mockReturnValue(new Promise(() => {}));
    await montar();
    // O aviso do rodapé (Toast) também é "status"; aqui vale o da grade.
    expect(screen.getByText(/Carregando as opções dos produtos/).closest("[role='status']")).not.toBeNull();
    expect(cartao("Suco")).toBeDisabled();
  });
});
