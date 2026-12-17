// @vitest-environment jsdom
//
// Rodada 199 (TD031): no PDV rápido do hub Mais, o produto que no caixa pede
// sabor, ponto ou tamanho entrava no carrinho com um toque, sem a escolha e
// pelo preço base. A venda saía sem o acréscimo e o comprovante sem dizer
// qual. Aqui o caminho inteiro na tela, como na aba Pedido do garçom (rodada
// 195): tocar, escolher, ver no carrinho e cobrar com a escolha no item.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, waitFor, within } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
const finalizarPagamento = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("@/features/pdv/hooks/useFinalizarPagamento", () => ({
  useFinalizarPagamento: () => ({ finalizarPagamento }),
}));
vi.mock("@/features/impressao/regras/drivers", () => ({ imprimirDocumento: vi.fn(() => Promise.resolve({ ok: true })) }));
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
import PdvModulo from "./PdvModulo";

const SUCO = { id: 2, name: "Suco", price: 9, category: "Bebidas" };
const REFRI = { id: 10, name: "Refrigerante", price: 6, category: "Bebidas" };
const COCA = { id: 11, name: "Coca", price: 6, category: "Opções" };
const FANTA = { id: 12, name: "Fanta", price: 6, category: "Opções" };
const GRUPO = {
  id: "g-refri", nome: "Qual refrigerante?", minimo: 1, maximo: 1, origem: "lista",
  regraPreco: "soma", ordem: 0,
  itens: [{ produtoId: COCA.id, preco: 2 }, { produtoId: FANTA.id, preco: 0 }],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  listarCombosParaVenda.mockResolvedValue({ data: [], error: null });
  carregarTodosGrupos.mockResolvedValue({ porProduto: { [REFRI.id]: [GRUPO] }, porCombo: {}, error: null });
  setAppMock({
    caixaAberto: true, products: [SUCO, REFRI, COCA, FANTA], estoque: [],
    currentUser: { id: 1, username: "caixa1", name: "Caixa", role: "caixa", permissions: { pdv: true } },
    redeOnline: true,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const clicar = async (alvo) => { await act(async () => { fireEvent.click(alvo); }); };
const cartao = (nome) =>
  within(document.querySelector(".pdv-modulo__grade")).getByRole("button", { name: new RegExp(nome) });
const montar = () => render(<PdvModulo onVoltar={vi.fn()} />);
const carregado = () => waitFor(() => expect(cartao("Suco")).toBeEnabled());
const carrinho = () => screen.queryByRole("heading", { name: "No carrinho" })?.closest("section") ?? null;

/** Toca no refrigerante, escolhe o sabor e adiciona. */
function adicionarRefri(sabor) {
  fireEvent.click(cartao("Refrigerante"));
  const folha = screen.getByRole("dialog", { name: "Refrigerante" });
  fireEvent.click(within(folha).getByRole("button", { name: new RegExp(sabor) }));
  fireEvent.click(within(folha).getByRole("button", { name: "Adicionar ao pedido" }));
}

describe("PDV rápido do celular, produto com escolha", () => {
  it("tocar no produto com grupo abre as escolhas e não põe nada no carrinho", async () => {
    montar();
    await carregado();
    fireEvent.click(cartao("Refrigerante"));
    const folha = screen.getByRole("dialog", { name: "Refrigerante" });
    expect(within(folha).getByText("Qual refrigerante?")).toBeInTheDocument();
    expect(carrinho()).toBeNull();
  });

  it("a escolha obrigatória trava o adicionar, e o item entra com a escolha e o preço dela", async () => {
    montar();
    await carregado();
    fireEvent.click(cartao("Refrigerante"));
    const folha = screen.getByRole("dialog", { name: "Refrigerante" });
    expect(within(folha).getByRole("button", { name: /Faça as escolhas obrigatórias/ })).toBeDisabled();

    fireEvent.click(within(folha).getByRole("button", { name: /Coca/ }));
    fireEvent.click(within(folha).getByRole("button", { name: "Adicionar ao pedido" }));

    expect(screen.queryByRole("dialog", { name: "Refrigerante" })).not.toBeInTheDocument();
    // O carrinho mostra qual foi a escolha, para o operador conferir com o cliente.
    expect(within(carrinho()).getByText("Coca")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Cobrar/ })).toHaveTextContent(/8,00/);
  });

  it("a venda cobrada leva a escolha no item e o preço com ela", async () => {
    montar();
    await carregado();
    adicionarRefri("Coca");
    await clicar(screen.getByRole("button", { name: /^Cobrar/ }));
    await clicar(screen.getByRole("button", { name: /Pix/ }));
    await clicar(screen.getByRole("button", { name: "Confirmar pagamento" }));

    expect(finalizarPagamento).toHaveBeenCalledTimes(1);
    const [, itens, dados] = finalizarPagamento.mock.calls[0];
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ id: REFRI.id, name: "Refrigerante", price: 8, qty: 1 });
    expect(itens[0].combo.escolhas).toEqual([
      { produtoId: COCA.id, nome: "Coca", qtd: 1, preco: 2, grupoId: "g-refri", regra: "soma" },
    ]);
    expect(dados.total).toBe(8);
  });

  it("Coca e Fanta do mesmo produto ficam em linhas separadas, cada uma com o seu preço", async () => {
    montar();
    await carregado();
    adicionarRefri("Coca");
    adicionarRefri("Fanta");

    const lista = carrinho();
    expect(within(lista).getByText("Coca")).toBeInTheDocument();
    expect(within(lista).getByText("Fanta")).toBeInTheDocument();
    expect(lista.querySelectorAll(".pdv-modulo__item")).toHaveLength(2);
    expect(screen.getByRole("button", { name: /^Cobrar/ })).toHaveTextContent(/14,00/);
    // O cartão conta as duas linhas do mesmo produto.
    expect(cartao("Refrigerante")).toHaveTextContent(/^2/);
  });

  it("os botões de quantidade dizem de qual escolha é a linha, para quem usa leitor de tela", async () => {
    montar();
    await carregado();
    adicionarRefri("Coca");
    adicionarRefri("Fanta");

    expect(screen.getByRole("button", { name: "Mais Refrigerante, Coca" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remover Refrigerante, Fanta" })).toBeInTheDocument();
  });

  it("o cartão do produto com escolha diz o preço a partir de, como no computador", async () => {
    montar();
    await carregado();
    expect(cartao("Refrigerante")).toHaveTextContent(/a partir de/);
    expect(cartao("Suco")).not.toHaveTextContent(/a partir de/);
  });

  it("produto sem grupo continua entrando com um toque", async () => {
    montar();
    await carregado();
    fireEvent.click(cartao("Suco"));
    expect(screen.queryByRole("dialog", { name: "Suco" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Cobrar/ })).toHaveTextContent(/9,00/);
  });
});

describe("PDV rápido do celular, opções que não carregaram", () => {
  it("se as opções não carregam, avisa, trava os produtos e libera depois de tentar de novo", async () => {
    carregarTodosGrupos.mockResolvedValueOnce({ porProduto: {}, porCombo: {}, error: { message: "sem rede" } });
    montar();

    const aviso = await screen.findByRole("alert");
    expect(aviso).toHaveTextContent(/opções/);
    expect(cartao("Suco")).toBeDisabled();
    expect(cartao("Refrigerante")).toBeDisabled();
    fireEvent.click(cartao("Refrigerante"));
    expect(screen.queryByRole("dialog", { name: "Refrigerante" })).not.toBeInTheDocument();
    expect(carrinho()).toBeNull();

    fireEvent.click(within(aviso).getByRole("button", { name: "Tentar de novo" }));
    await carregado();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(cartao("Refrigerante"));
    expect(screen.getByRole("dialog", { name: "Refrigerante" })).toBeInTheDocument();
  });

  it("enquanto as opções carregam, os produtos ficam travados e a tela diz por quê", () => {
    carregarTodosGrupos.mockReturnValue(new Promise(() => {}));
    montar();
    expect(screen.getByText(/Carregando as opções dos produtos/).closest("[role='status']")).not.toBeNull();
    expect(cartao("Suco")).toBeDisabled();
  });

  it("sem internet, com as opções guardadas no aparelho, os produtos continuam liberados e a tela diz que usa as guardadas", async () => {
    guardarTokenDeTeste();
    const primeira = montar();
    await carregado(); // carga boa: fica guardada no aparelho
    primeira.unmount();

    carregarTodosGrupos.mockResolvedValue({ porProduto: {}, porCombo: {}, error: { message: "Failed to fetch" } });
    montar();
    await screen.findByText(/usando as que estão guardadas neste aparelho/);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(cartao("Suco")).toBeEnabled();
    fireEvent.click(cartao("Refrigerante"));
    expect(screen.getByRole("dialog", { name: "Refrigerante" })).toBeInTheDocument();
  });
});
