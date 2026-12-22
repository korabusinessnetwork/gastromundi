// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import ProductGrid from "./ProductGrid";

/**
 * O PDV do primeiro dia.
 *
 * Estabelecimento recém-provisionado abre o PDV com zero produto. Até aqui a
 * tela dizia "Nenhum produto nesta categoria" — uma frase que mente (não há
 * categoria nenhuma) e não diz o que fazer. É a primeira tela que o cliente
 * comprado vê, e ela precisa apontar o próximo passo sozinha
 * (CLAUDE.md, princípio nº 1).
 *
 * Os dois vazios são coisas diferentes e não podem voltar a se confundir:
 * catálogo vazio orienta o cadastro; categoria vazia é só filtro sem
 * resultado.
 */

const PRODUTO = { id: 1, name: "Café", price: 5, category: "Bebidas" };

// As categorias moram só no menu do botão Categorias (pedido do dono,
// 2026-12-22): a fileira de categorias ao lado do botão saiu.
function abrirCategorias() {
  fireEvent.click(screen.getByRole("button", { name: "Categorias" }));
  return screen.getByRole("dialog", { name: "Escolher categoria" });
}

describe("ProductGrid, catálogo vazio (estabelecimento novo)", () => {
  it("explica o vazio e aponta onde cadastrar", () => {
    render(<ProductGrid products={[]} onAdd={vi.fn()} />);

    expect(screen.getByText("Seu cardápio ainda está vazio")).toBeInTheDocument();
    expect(screen.getByText(/Cadastro Produtos/)).toBeInTheDocument();
    expect(screen.queryByText("Nenhum produto nesta categoria")).not.toBeInTheDocument();
  });

  it("não mostra a barra de categorias com o catálogo vazio", () => {
    // Menu que não filtra nada só disputa atenção com a orientação.
    render(<ProductGrid products={[]} onAdd={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Categorias" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Todos" })).not.toBeInTheDocument();
  });
});

describe("ProductGrid, categoria vazia (catálogo com itens)", () => {
  it("mantém a mensagem de filtro e a barra de categorias", () => {
    // Com produto cadastrado a barra existe e nenhuma categoria fica vazia
    // por padrão — o que importa aqui é que o texto de catálogo vazio NÃO
    // aparece quando há cardápio.
    render(<ProductGrid products={[PRODUTO]} onAdd={vi.fn()} />);

    const menu = abrirCategorias();
    expect(within(menu).getByRole("button", { name: "Todos" })).toBeInTheDocument();
    expect(within(menu).getByRole("button", { name: "Bebidas" })).toBeInTheDocument();
    expect(screen.queryByText("Seu cardápio ainda está vazio")).not.toBeInTheDocument();
  });
});

describe("ProductGrid, produto desabilitado no cadastro", () => {
  // O catálogo do AppContext traz os desabilitados junto de propósito —
  // senão eles sumiriam da tela de cadastro e não haveria como religá-los.
  // O corte é aqui, na tela que vende: se esta filtragem cair, o item
  // "acabou hoje" volta a ser vendido no balcão.
  const PARADO = { id: 2, name: "Chopp", price: 12, category: "Bebidas", active: false };

  it("não é oferecido para venda", () => {
    render(<ProductGrid products={[PRODUTO, PARADO]} onAdd={vi.fn()} />);
    expect(screen.getByText("Café")).toBeInTheDocument();
    expect(screen.queryByText("Chopp")).not.toBeInTheDocument();
  });

  it("uma categoria só de desabilitados não vira aba vazia", () => {
    const soParado = { id: 3, name: "Vinho", price: 60, category: "Vinhos", active: false };
    render(<ProductGrid products={[PRODUTO, soParado]} onAdd={vi.fn()} />);
    const menu = abrirCategorias();
    expect(within(menu).getByRole("button", { name: "Bebidas" })).toBeInTheDocument();
    expect(within(menu).queryByRole("button", { name: "Vinhos" })).not.toBeInTheDocument();
  });

  it("catálogo inteiro desabilitado orienta o cadastro, não diz 'categoria vazia'", () => {
    // Sem isto a tela mostraria a barra de categorias e um vazio de filtro,
    // como se fosse só a aba errada — e o dono não saberia o que houve.
    render(<ProductGrid products={[PARADO]} onAdd={vi.fn()} />);
    expect(screen.getByText("Seu cardápio ainda está vazio")).toBeInTheDocument();
  });

  it("produto sem o campo `active` continua à venda (cadastro antigo)", () => {
    render(<ProductGrid products={[PRODUTO]} onAdd={vi.fn()} />);
    expect(screen.getByText("Café")).toBeInTheDocument();
  });
});

describe("ProductGrid, busca e quantidade no pedido", () => {
  const COCA = { id: 10, name: "Coca-Cola Lata", price: 7, category: "Bebidas", active: true, codigo_barras: "7894900011517" };
  const PAO  = { id: 11, name: "Pão de Queijo", price: 5, category: "Salgados", active: true };

  it("a busca acha em qualquer categoria, sem acento", () => {
    render(<ProductGrid products={[COCA, PAO]} onAdd={vi.fn()} />);
    fireEvent.change(screen.getByRole("searchbox", { name: /Buscar produto/ }), { target: { value: "pao" } });
    expect(screen.getByText("Pão de Queijo")).toBeInTheDocument();
    expect(screen.queryByText("Coca-Cola Lata")).toBeNull();
  });

  it("Enter com o código de barras adiciona o produto e limpa a busca", () => {
    const onAdd = vi.fn();
    render(<ProductGrid products={[COCA, PAO]} onAdd={onAdd} />);
    const campo = screen.getByRole("searchbox", { name: /Buscar produto/ });
    fireEvent.change(campo, { target: { value: "7894900011517" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(onAdd).toHaveBeenCalledWith(COCA);
    expect(campo).toHaveValue("");
  });

  it("busca sem resultado diz o que fazer", () => {
    render(<ProductGrid products={[COCA, PAO]} onAdd={vi.fn()} />);
    fireEvent.change(screen.getByRole("searchbox", { name: /Buscar produto/ }), { target: { value: "pizza" } });
    expect(screen.getByText(/Nenhum produto com/)).toBeInTheDocument();
  });

  it("o cartão mostra quantas unidades já estão no pedido", () => {
    render(<ProductGrid products={[COCA, PAO]} onAdd={vi.fn()} noCarrinho={{ 10: 3 }} />);
    expect(screen.getByRole("button", { name: "Coca-Cola Lata, 3 no pedido" })).toBeInTheDocument();
  });
});

// Rodada 203 (TD033): a regra de vendável do garçom (produtoVendavel, rodada
// 192) passa a valer aqui. A grade cortava só o produto desligado e oferecia
// insumo e item de produção, que no resto do sistema não são cardápio (o
// servidor não os publica no delivery, combo e grupo de escolha não os
// aceitam, e os impostos de venda nem os listam).
describe("ProductGrid, só o que se vende (rodada 203, TD033)", () => {
  const CAFE    = { id: 20, name: "Café", price: 5, category: "Bebidas", active: true, codigo_barras: "111" };
  const FARINHA = { id: 21, name: "Farinha de trigo", price: 0, category: "Insumo", active: true, codigo_barras: "222" };
  const MOLHO   = { id: 22, name: "Molho da casa", price: 12, category: "Produção", active: true, codigo_barras: "333" };
  // A categoria escrita de outro jeito é a mesma categoria de sistema.
  const MASSA   = { id: 23, name: "Massa fresca", price: 9, category: " producao ", active: true };

  it("insumo e item de produção ligados não aparecem, e as categorias deles não viram aba", () => {
    render(<ProductGrid products={[CAFE, FARINHA, MOLHO, MASSA]} onAdd={vi.fn()} />);
    expect(screen.getByText("Café")).toBeInTheDocument();
    expect(screen.queryByText("Farinha de trigo")).not.toBeInTheDocument();
    expect(screen.queryByText("Molho da casa")).not.toBeInTheDocument();
    expect(screen.queryByText("Massa fresca")).not.toBeInTheDocument();
    const menu = abrirCategorias();
    expect(within(menu).getByRole("button", { name: "Bebidas" })).toBeInTheDocument();
    expect(within(menu).queryByRole("button", { name: "Insumo" })).not.toBeInTheDocument();
    expect(within(menu).queryByRole("button", { name: "Produção" })).not.toBeInTheDocument();
  });

  it("a busca não acha insumo nem item de produção", () => {
    render(<ProductGrid products={[CAFE, FARINHA, MOLHO]} onAdd={vi.fn()} />);
    const campo = screen.getByRole("searchbox", { name: /Buscar produto/ });
    fireEvent.change(campo, { target: { value: "molho" } });
    expect(screen.queryByText("Molho da casa")).not.toBeInTheDocument();
    expect(screen.getByText(/Nenhum produto com/)).toBeInTheDocument();
  });

  it("o Enter com o código ou o nome de um insumo ou item de produção não põe nada no pedido", () => {
    const onAdd = vi.fn();
    render(<ProductGrid products={[CAFE, FARINHA, MOLHO]} onAdd={onAdd} />);
    const campo = screen.getByRole("searchbox", { name: /Buscar produto/ });
    for (const termo of ["222", "333", "farinha", "molho da casa"]) {
      fireEvent.change(campo, { target: { value: termo } });
      fireEvent.keyDown(campo, { key: "Enter" });
    }
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("o produto vendável continua: o toque e o Enter com o código põem no pedido", () => {
    const onAdd = vi.fn();
    render(<ProductGrid products={[CAFE, FARINHA, MOLHO]} onAdd={onAdd} />);
    fireEvent.click(screen.getByRole("button", { name: /Café/ }));
    const campo = screen.getByRole("searchbox", { name: /Buscar produto/ });
    fireEvent.change(campo, { target: { value: "111" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(onAdd.mock.calls).toEqual([[CAFE], [CAFE]]);
  });

  it("catálogo só com insumo e item de produção orienta o cadastro", () => {
    // Quem começa cadastrando os insumos da ficha técnica ainda não tem
    // nada para vender: a tela diz onde cadastrar, não mostra a farinha.
    render(<ProductGrid products={[FARINHA, MOLHO]} onAdd={vi.fn()} />);
    expect(screen.getByText("Seu cardápio ainda está vazio")).toBeInTheDocument();
  });
});

// Pedido do dono (2026-12-22): na barra fica só o botão Categorias. Com dezenas
// de categorias, a fileira ao lado mostrava as primeiras e escondia o resto.
describe("ProductGrid, só o botão Categorias", () => {
  const COCA = { id: 30, name: "Coca-Cola Lata", price: 7, category: "Bebidas", active: true };
  const PAO  = { id: 31, name: "Pão de Queijo", price: 5, category: "Salgados", active: true };

  it("a barra mostra o botão Categorias e nenhuma categoria solta", () => {
    render(<ProductGrid products={[COCA, PAO]} onAdd={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Categorias" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Todos" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Bebidas" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salgados" })).not.toBeInTheDocument();
  });

  it("a categoria escolhida no menu filtra, fica à vista e um toque volta a todos", () => {
    render(<ProductGrid products={[COCA, PAO]} onAdd={vi.fn()} />);
    fireEvent.click(within(abrirCategorias()).getByRole("button", { name: "Salgados" }));

    expect(screen.getByText("Pão de Queijo")).toBeInTheDocument();
    expect(screen.queryByText("Coca-Cola Lata")).toBeNull();
    const ativa = screen.getByRole("button", { name: "Mostrando Salgados. Toque para ver todos os produtos" });
    expect(ativa).toHaveTextContent("Salgados");

    fireEvent.click(ativa);
    expect(screen.getByText("Coca-Cola Lata")).toBeInTheDocument();
    expect(screen.getByText("Pão de Queijo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mostrando/ })).not.toBeInTheDocument();
  });

  it("com Todos escolhido não aparece categoria ativa", () => {
    render(<ProductGrid products={[COCA, PAO]} onAdd={vi.fn()} />);
    fireEvent.click(within(abrirCategorias()).getByRole("button", { name: "Todos" }));
    expect(screen.queryByRole("button", { name: /Mostrando/ })).not.toBeInTheDocument();
  });
});

// O realce do toque some depois de 150 ms. Se o cartão sai da tela antes (troca
// de comanda, fim do teste), o temporizador não pode ficar pendente: na suíte
// ele disparava depois de o ambiente fechar ("window is not defined").
describe("ProductGrid, realce do toque", () => {
  const COCA = { id: 40, name: "Coca-Cola Lata", price: 7, category: "Bebidas", active: true };
  const COMBO = { id: 41, nome: "Combo Lanche", preco_total: 20, item_principal_id: null, itens: [] };

  it("não deixa temporizador pendente quando o cartão sai da tela", () => {
    vi.useFakeTimers();
    try {
      const { unmount } = render(<ProductGrid products={[COCA]} combos={[COMBO]} onAdd={vi.fn()} />);
      fireEvent.click(screen.getByText("Coca-Cola Lata"));
      fireEvent.click(screen.getByText("Combo Lanche"));
      unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
