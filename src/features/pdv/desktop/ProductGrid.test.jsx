// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within, cleanup } from "@testing-library/react";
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

// Rodada 231: o prato que a cozinha avisou que acabou continua na grade, com
// quem avisou e a hora, em vez de sumir sem explicação, e não entra no pedido.
describe("ProductGrid, produto que a cozinha avisou que acabou", () => {
  const agora = new Date();
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(agora);
  const aviso = { id: "a1", produto_id: 20, acabou_em: agora.toISOString(), acabou_por: "Bea", volta_em: null, voltou_em: null };
  const BATATA = { id: 20, name: "Batata frita", price: 25, category: "Porções", active: true, codigo_barras: "7891", acabou: aviso };
  const LIVRE = { id: 21, name: "Mandioca", price: 20, category: "Porções", active: true };

  it("aparece travado, com Acabou, quem avisou e a hora, e o toque não põe no pedido", () => {
    const onAdd = vi.fn();
    render(<ProductGrid products={[BATATA, LIVRE]} onAdd={onAdd} />);
    const cartao = screen.getByRole("button", { name: /Batata frita/ });
    expect(cartao).toBeDisabled();
    expect(cartao).toHaveTextContent("Acabou");
    expect(cartao).toHaveTextContent(`Bea avisou às ${hora}`);
    fireEvent.click(cartao);
    expect(onAdd).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Mandioca/ }));
    expect(onAdd).toHaveBeenCalledWith(LIVRE);
  });

  it("a categoria só com o que acabou continua no menu de categorias", () => {
    render(<ProductGrid products={[BATATA]} onAdd={vi.fn()} />);
    expect(within(abrirCategorias()).getByRole("button", { name: "Porções" })).toBeInTheDocument();
    expect(screen.queryByText("Seu cardápio ainda está vazio")).not.toBeInTheDocument();
  });

  it("Enter com o código de barras não adiciona e deixa o aviso na tela", () => {
    const onAdd = vi.fn();
    render(<ProductGrid products={[BATATA, LIVRE]} onAdd={onAdd} />);
    const campo = screen.getByRole("searchbox", { name: /Buscar produto/ });
    fireEvent.change(campo, { target: { value: "7891" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Batata frita/ })).toHaveTextContent("Acabou");
  });

  it("o desligado pelo dono continua fora da grade, mesmo com aviso", () => {
    render(<ProductGrid products={[{ ...BATATA, active: false }, LIVRE]} onAdd={vi.fn()} />);
    expect(screen.queryByText("Batata frita")).not.toBeInTheDocument();
  });

  it("combo que leva o que acabou trava dizendo o que falta; o de montar não", () => {
    const onAdd = vi.fn();
    const comBatata = { id: "c1", nome: "Combo da casa", item_principal_id: 21, modo: "combo", preco_total: 40, combo_produtos: [{ quantidade: 1, products: { id: 20, name: "Batata frita" } }] };
    const daBatata = { id: "c2", nome: "Combo batata", item_principal_id: 20, modo: "combo", preco_total: 30 };
    // O de montar com uma opção à venda (a Mandioca) abre as escolhas: o que
    // acabou numa opção só tira aquela opção (rodada 331 deu opção a ele,
    // porque o combo de montar sem nenhuma opção também trava).
    const PORCAO = { id: "g1", nome: "Porção", minimo: 1, maximo: 1, origem: "lista", regraPreco: "soma", itens: [{ produtoId: 20, preco: 0 }, { produtoId: 21, preco: 0 }] };
    const deMontar = { id: "c3", nome: "Monte o seu", item_principal_id: null, preco_total: 30, combo_produtos: [], grupos: [PORCAO] };
    render(<ProductGrid products={[BATATA, LIVRE]} combos={[comBatata, daBatata, deMontar]} onAdd={onAdd} />);
    for (const nome of [/Combo da casa/, /Combo batata/]) {
      const cartao = screen.getByRole("button", { name: nome });
      expect(cartao).toBeDisabled();
      expect(cartao).toHaveTextContent("Acabou: Batata frita");
      fireEvent.click(cartao);
    }
    expect(onAdd).not.toHaveBeenCalled();
    const monte = screen.getByRole("button", { name: /Monte o seu/ });
    expect(monte).toBeEnabled();
    fireEvent.click(monte);
    expect(document.querySelector(".seletor-escolhas__modal")).not.toBeNull();
  });
});

// Rodada 331 (TD087): o combo de montar (nada fixo) cujas escolhas
// obrigatórias ficaram sem opção à venda aparecia como os outros; o toque abria
// uma janela com "Nenhuma opção disponível." e o botão travado. Agora o cartão
// trava antes e diz o porquê, como o site, que tira o combo da vitrine.
describe("ProductGrid, combo de montar sem opção (rodada 331)", () => {
  const agora = new Date().toISOString();
  const aviso = { id: "a1", produto_id: 40, acabou_em: agora, acabou_por: "Bea", volta_em: null, voltou_em: null };
  const XSALADA = { id: 40, name: "X-Salada", price: 20, category: "Lanches", active: true, acabou: aviso };
  const XBACON = { id: 41, name: "X-Bacon", price: 24, category: "Lanches", active: true };
  const lanche = (itens) => ({ id: "g1", nome: "Lanche", minimo: 1, maximo: 1, origem: "lista", regraPreco: "soma", itens });
  const monte = (extra) => ({ id: "c9", nome: "Monte seu lanche", item_principal_id: null, preco_total: 30, combo_produtos: [], combo_subprodutos: [], ...extra });

  function cartaoDe(combo, products = [XSALADA, XBACON]) {
    const onAdd = vi.fn();
    render(<ProductGrid products={products} combos={[combo]} onAdd={onAdd} />);
    const cartao = screen.getByRole("button", { name: /Monte seu lanche/ });
    fireEvent.click(cartao);
    return { cartao, onAdd };
  }

  it("a única opção acabou: o cartão trava, diz o porquê no lugar do preço e o toque não abre nada", () => {
    const { cartao, onAdd } = cartaoDe(monte({ grupos: [lanche([{ produtoId: 40, preco: 0 }])] }));
    expect(cartao).toBeDisabled();
    expect(cartao).toHaveTextContent("Sem opção agora");
    expect(cartao).toHaveTextContent("Nenhuma opção das escolhas está à venda.");
    expect(cartao).not.toHaveTextContent("R$");
    expect(document.querySelector(".seletor-escolhas__modal")).toBeNull();
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("opções desligadas ou categoria só com o que não está à venda: também trava, sem opção agora", () => {
    const casos = [
      monte({ grupos: [lanche([{ produtoId: 41, preco: 0, ativo: false }])] }),
      monte({ grupos: [{ ...lanche([]), origem: "categoria", categoria: "Sobremesas" }] }),
    ];
    const PUDIM_DESLIGADO = { id: 42, name: "Pudim", price: 9, category: "Sobremesas", active: false };
    for (const combo of casos) {
      const { cartao, onAdd } = cartaoDe(combo, [XSALADA, XBACON, PUDIM_DESLIGADO]);
      expect(cartao).toBeDisabled();
      expect(cartao).toHaveTextContent("Sem opção agora");
      expect(onAdd).not.toHaveBeenCalled();
      cleanup();
    }
  });

  // Integração das rodadas 330 a 336 (27/12/2026): a categoria que não existe
  // mais (renomeada) caía em "Sem opção agora", como se algo estivesse pausado
  // hoje. Ela não volta sozinha: o cartão diz isso e o que fazer, como o painel
  // do delivery, antes das outras frases.
  it("a categoria da escolha que não existe mais: trava e diz para escolher a categoria de novo", () => {
    const sumiu = { ...lanche([]), id: "g2", origem: "categoria", categoria: "Sobremesas" };
    const casos = [
      monte({ grupos: [sumiu] }),
      // Com outra escolha obrigatória sem opção agora, a categoria vem primeiro.
      monte({ grupos: [lanche([{ produtoId: 40, preco: 0 }]), sumiu] }),
    ];
    for (const combo of casos) {
      const { cartao, onAdd } = cartaoDe(combo);
      expect(cartao).toBeDisabled();
      expect(cartao).toHaveTextContent("Categoria não existe mais");
      expect(cartao).toHaveTextContent("A categoria Sobremesas não existe mais. Escolha a categoria de novo no combo, em Cadastro Produtos, aba Combos.");
      expect(cartao).not.toHaveTextContent("Sem opção agora");
      expect(onAdd).not.toHaveBeenCalled();
      cleanup();
    }
  });

  // Integração das rodadas 330 a 336 (27/12/2026, resíduo da rodada 331): com a
  // carga das escolhas falhada, o combo chega sem grupos, e o cartão dizia
  // "Combo incompleto", o que é falso: o cadastro está certo, a carga é que
  // falhou. O cartão segue travado (o toque venderia o combo vazio) e diz o
  // mesmo que a faixa de cima, sem afirmar motivo de cadastro.
  it("as escolhas não carregaram: trava sem culpar o cadastro, com a frase da faixa", () => {
    const onAdd = vi.fn();
    render(<ProductGrid products={[XSALADA, XBACON]} combos={[monte({ grupos: [] })]} onAdd={onAdd} cargaOpcoes="erro" />);
    const cartao = screen.getByRole("button", { name: /Monte seu lanche/ });
    fireEvent.click(cartao);
    expect(cartao).toBeDisabled();
    expect(cartao).toHaveTextContent("Combos e opções de escolha não carregaram.");
    expect(cartao).not.toHaveTextContent("Combo incompleto");
    expect(cartao).not.toHaveTextContent("Complete este combo");
    expect(cartao).not.toHaveTextContent("Sem opção agora");
    expect(onAdd).not.toHaveBeenCalled();
  });

  // Revisão do ajuste da integração (27/12/2026): o "Tentar de novo" põe a
  // carga em "carregando" e deixa os combos da carga falhada, sem grupos.
  // Enquanto a nova tentativa não volta, a faixa some, e o cartão voltava a
  // dizer "Combo incompleto". Ele segue travado e diz que está carregando.
  it("as escolhas estão carregando de novo: trava sem culpar o cadastro", () => {
    const onAdd = vi.fn();
    render(<ProductGrid products={[XSALADA, XBACON]} combos={[monte({ grupos: [] })]} onAdd={onAdd} cargaOpcoes="carregando" />);
    const cartao = screen.getByRole("button", { name: /Monte seu lanche/ });
    fireEvent.click(cartao);
    expect(cartao).toBeDisabled();
    expect(cartao).toHaveTextContent("As opções de escolha estão carregando.");
    expect(cartao).not.toHaveTextContent("Combo incompleto");
    expect(cartao).not.toHaveTextContent("Complete este combo");
    expect(onAdd).not.toHaveBeenCalled();
  });

  // Ajuste da revisão da rodada 331 (A-1): o combo vazio de antes da 20270413 e
  // o só com escolhas opcionais diziam "Nenhuma opção das escolhas está à
  // venda." com todas as opções à venda. A frase era falsa e não dizia o que
  // fazer: o motivo é o cadastro, e é lá que se resolve.
  it("só escolha opcional ou combo vazio: trava como combo incompleto e diz onde completar", () => {
    const casos = [
      monte({ grupos: [{ ...lanche([{ produtoId: 41, preco: 0 }]), minimo: 0 }] }),
      monte({ grupos: [] }),
    ];
    for (const combo of casos) {
      const { cartao, onAdd } = cartaoDe(combo);
      expect(cartao).toBeDisabled();
      expect(cartao).toHaveTextContent("Combo incompleto");
      expect(cartao).toHaveTextContent("Complete este combo em Cadastro Produtos, aba Combos.");
      expect(cartao).not.toHaveTextContent("Sem opção agora");
      expect(cartao).not.toHaveTextContent("Nenhuma opção das escolhas está à venda.");
      expect(cartao).not.toHaveTextContent("R$");
      expect(onAdd).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it("com uma opção à venda, o cartão fica liberado e abre as escolhas", () => {
    const { cartao } = cartaoDe(monte({ grupos: [lanche([{ produtoId: 40, preco: 0 }, { produtoId: 41, preco: 0 }])] }));
    expect(cartao).toBeEnabled();
    expect(cartao).toHaveTextContent("R$ 30,00");
    expect(document.querySelector(".seletor-escolhas__modal")).not.toBeNull();
  });

  it("combo com produto fixo não entra nesta regra", () => {
    const { cartao } = cartaoDe(monte({ combo_produtos: [{ quantidade: 1, products: { id: 41, name: "X-Bacon" } }], grupos: [lanche([{ produtoId: 40, preco: 0 }])] }));
    expect(cartao).toBeEnabled();
    expect(cartao).not.toHaveTextContent("Sem opção agora");
  });
});

// Ajuste 1 da rodada 231: o aviso chega na hora, e pode chegar com a janela de
// escolhas aberta. O item entrava no pedido pela cópia que a janela guardava.
describe("ProductGrid, a cozinha avisa com a janela de escolhas aberta", () => {
  const agora = new Date();
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(agora);
  const aviso = { id: "a1", acabou_em: agora.toISOString(), acabou_por: "Bea", volta_em: null, voltou_em: null };
  const PIZZA = { id: 30, name: "Pizza grande", price: 0, category: "Pizzas", active: true };
  const CALABRESA = { id: 31, name: "Calabresa", price: 60, category: "Sabores", active: true };
  const BATATA = { id: 32, name: "Batata frita", price: 25, category: "Porções", active: true };
  const TODOS = [PIZZA, CALABRESA, BATATA];
  const SABOR = { id: "g1", nome: "Sabor", minimo: 1, maximo: 1, origem: "lista", regraPreco: "maior", itens: [{ produtoId: 31, preco: 0 }] };
  const COMBO = { id: "c1", nome: "Pizza com batata", item_principal_id: null, preco_total: 70, combo_produtos: [{ quantidade: 1, products: { id: 32, name: "Batata frita" } }], grupos: [SABOR] };
  const trocar = (id, campos) => TODOS.map((p) => (p.id === id ? { ...p, ...campos } : p));

  function abrir(nome) {
    const onAdd = vi.fn();
    const tela = (products) => <ProductGrid products={products} combos={[COMBO]} gruposPorProduto={{ 30: [SABOR] }} onAdd={onAdd} />;
    const { rerender } = render(tela(TODOS));
    fireEvent.click(screen.getByRole("button", { name: nome }));
    const janela = () => within(document.querySelector(".seletor-escolhas__modal"));
    fireEvent.click(janela().getByRole("button", { name: /^Calabresa/ }));
    expect(janela().getByRole("button", { name: "Adicionar ao pedido" })).toBeEnabled();
    return { onAdd, janela, confirmar: () => document.querySelector(".seletor-escolhas__confirmar"), chegarCatalogo: (p) => rerender(tela(p)) };
  }

  it("o sabor escolhido acaba: a pizza não entra sem sabor nem a R$ 0,00", () => {
    const { onAdd, confirmar, chegarCatalogo } = abrir(/^Pizza grande/);
    chegarCatalogo(trocar(31, { acabou: aviso }));
    expect(confirmar()).toBeDisabled();
    fireEvent.click(confirmar());
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("o próprio produto acaba: a janela diz quem avisou e a hora, e o botão trava", () => {
    const { onAdd, janela, confirmar, chegarCatalogo } = abrir(/^Pizza grande/);
    chegarCatalogo(trocar(30, { acabou: aviso }));
    expect(janela().getByRole("alert")).toHaveTextContent(`Pizza grande acabou. Bea avisou às ${hora}.`);
    expect(confirmar()).toBeDisabled();
    expect(confirmar()).toHaveTextContent("Fora da venda");
    fireEvent.click(confirmar());
    expect(onAdd).not.toHaveBeenCalled();
    chegarCatalogo(TODOS);
    fireEvent.click(confirmar());
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ id: 30, price: 60 }));
  });

  it("um produto que já vem no combo acaba: a janela diz qual, e o combo não entra", () => {
    const { onAdd, janela, confirmar, chegarCatalogo } = abrir(/Pizza com batata/);
    chegarCatalogo(trocar(32, { acabou: aviso }));
    expect(janela().getByRole("alert")).toHaveTextContent(`Batata frita acabou. Bea avisou às ${hora}.`);
    fireEvent.click(confirmar());
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("o produto que o dono desligou ou tirou do cadastro com a janela aberta também não entra", () => {
    const { onAdd, janela, confirmar, chegarCatalogo } = abrir(/^Pizza grande/);
    for (const products of [trocar(30, { active: false }), TODOS.filter((p) => p.id !== 30)]) {
      chegarCatalogo(products);
      expect(janela().getByRole("alert")).toHaveTextContent("Pizza grande não está mais à venda.");
      fireEvent.click(confirmar());
    }
    expect(onAdd).not.toHaveBeenCalled();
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
