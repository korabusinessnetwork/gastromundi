import { describe, it, expect } from "vitest";
import { composicaoDoItem, comboDaComposicao, nomeDoProdutoNaVenda, TETO_DA_COMPOSICAO_EM_BYTES } from "./composicaoDoItem";
import { estoqueDaVenda } from "@/features/pdv/regras/estoqueDaVenda";
import { montarItemCombo } from "@/features/cardapio/regras/combos";

// TD038 (rodada 206): a parte do combo que a conta do estoque usa vai junto
// com o item da venda (venda_itens.composicao, 20270206), para a venda relida
// do banco devolver no cancelamento o mesmo que a venda tirou.

/** Combo como o PDV monta: principal, outro produto, subproduto e escolhas com preço e grupo. */
const comboCompleto = () => ({
  ...montarItemCombo({
    id: "c1",
    nome: "Combo Casal",
    preco_total: 50,
    item_principal_id: 101,
    combo_produtos: [{ quantidade: 2, products: { id: 102, name: "Refrigerante" } }],
    combo_subprodutos: [{ quantidade: 1, subprodutos: { id: "s1", nome: "Batata", controla_estoque: true } }],
  }, [{ produtoId: 103, nome: "Cheddar", qtd: 1, preco: 4, grupoId: "g1", regra: "soma" }]),
  qty: 2,
});

describe("composicaoDoItem, o que a conta do estoque usa", () => {
  it("guarda só os produtos e as escolhas, com id, quantidade e nome", () => {
    expect(composicaoDoItem(comboCompleto())).toEqual({
      produtos: [{ id: 102, quantidade: 2, nome: "Refrigerante" }],
      escolhas: [{ produtoId: 103, qtd: 1, nome: "Cheddar" }],
    });
  });

  it("item sem combo, ou combo sem produto nem escolha, não tem composição", () => {
    expect(composicaoDoItem({ id: 1, name: "X", price: 10, qty: 1 })).toBeNull();
    expect(composicaoDoItem({ id: 1, combo: { comboId: "c1", subprodutos: [{ id: "s1", quantidade: 1 }] } })).toBeNull();
    expect(composicaoDoItem({ id: 1, combo: { produtos: [], escolhas: [] } })).toBeNull();
    expect(composicaoDoItem(null)).toBeNull();
  });

  it("só escolhas (combo flexível, sem principal) guarda as escolhas e a lista de produtos vazia", () => {
    const flexivel = { id: null, qty: 1, combo: { escolhas: [{ produtoId: 7, nome: "Pastel", qtd: 2 }] } };
    expect(composicaoDoItem(flexivel)).toEqual({ produtos: [], escolhas: [{ produtoId: 7, qtd: 2, nome: "Pastel" }] });
  });

  it("descarta o que a conta do estoque também descartaria: sem produto ou com quantidade zero", () => {
    const item = { id: 1, qty: 1, combo: {
      produtos: [{ id: null, quantidade: 1 }, { id: 5, quantidade: 0 }, { id: 6, quantidade: "3" }],
      escolhas: [{ nome: "sem produto", qtd: 1 }, { produtoId: 8, qtd: -1 }, { produtoId: 9 }],
    } };
    expect(composicaoDoItem(item)).toEqual({
      produtos: [{ id: 6, quantidade: 3, nome: "" }],
      escolhas: [{ produtoId: 9, qtd: 1, nome: "" }],
    });
  });

  it("composição grande demais para o banco fica de fora, para a venda nunca ser recusada por causa dela", () => {
    const nomeComprido = "x".repeat(200);
    const escolhas = Array.from({ length: 100 }, (_, n) => ({ produtoId: n + 1, nome: nomeComprido, qtd: 1 }));
    const item = { id: 1, qty: 1, combo: { escolhas } };
    expect(new TextEncoder().encode(JSON.stringify({ produtos: [], escolhas })).length).toBeGreaterThan(TETO_DA_COMPOSICAO_EM_BYTES);
    expect(composicaoDoItem(item)).toBeNull();
  });
});

describe("comboDaComposicao, a volta do banco", () => {
  it("devolve produtos e escolhas no formato do combo do carrinho", () => {
    const composicao = { produtos: [{ id: 102, quantidade: 2, nome: "Refrigerante" }], escolhas: [{ produtoId: 103, qtd: 1, nome: "Cheddar" }] };
    expect(comboDaComposicao(composicao)).toEqual(composicao);
  });

  it("sem composição (venda antiga ou item sem combo) não há combo", () => {
    expect(comboDaComposicao(null)).toBeNull();
    expect(comboDaComposicao(undefined)).toBeNull();
    expect(comboDaComposicao({ produtos: [], escolhas: [] })).toBeNull();
    expect(comboDaComposicao([{ id: 1 }])).toBeNull();
    expect(comboDaComposicao("texto")).toBeNull();
  });

  it("lista que não é lista vira lista vazia", () => {
    expect(comboDaComposicao({ produtos: "x", escolhas: [{ produtoId: 1, qtd: 1, nome: "A" }] }))
      .toEqual({ produtos: [], escolhas: [{ produtoId: 1, qtd: 1, nome: "A" }] });
  });

  it("ida e volta: a conta do estoque do item relido é a mesma do item vendido", () => {
    const vendido = comboCompleto();
    const relido = { id: vendido.id, name: vendido.name, price: vendido.price, qty: vendido.qty, combo: comboDaComposicao(composicaoDoItem(vendido)) };
    expect(estoqueDaVenda([relido])).toEqual(estoqueDaVenda([vendido]));
    expect(estoqueDaVenda([relido])).toEqual({ 101: 2, 102: 4, 103: 2 });
  });
});

// Rodada 331 (TD088): o combo sem principal passou a baixar os outros
// produtos fixos dele. A composição já os guardava; a conta da venda relida
// (a do cancelamento) tem de dar a mesma da venda, com eles.
describe("combo sem principal, ida e volta (rodada 331)", () => {
  const monteSeu = () => ({
    ...montarItemCombo({
      id: "c2",
      nome: "Monte seu lanche",
      preco_total: 30,
      item_principal_id: null,
      combo_produtos: [{ quantidade: 1, products: { id: 102, name: "Batata" } }],
    }, [{ produtoId: 103, nome: "Cheddar", qtd: 1, preco: 0, grupoId: "g1", regra: "soma" }]),
    qty: 3,
  });

  it("a composição guarda os outros produtos do combo sem principal", () => {
    expect(composicaoDoItem(monteSeu())).toEqual({
      produtos: [{ id: 102, quantidade: 1, nome: "Batata" }],
      escolhas: [{ produtoId: 103, qtd: 1, nome: "Cheddar" }],
    });
  });

  it("a venda relida do banco dá a mesma conta da baixa, com os outros produtos e as escolhas", () => {
    const vendido = monteSeu();
    const relido = { id: null, name: vendido.name, price: vendido.price, qty: vendido.qty, combo: comboDaComposicao(composicaoDoItem(vendido)) };
    expect(estoqueDaVenda([relido])).toEqual(estoqueDaVenda([vendido]));
    expect(estoqueDaVenda([relido])).toEqual({ 102: 3, 103: 3 });
  });
});

describe("nomeDoProdutoNaVenda, o nome da lista a conferir", () => {
  const itens = [
    { id: 101, name: "Combo Casal", combo: { produtos: [{ id: 102, nome: "Refrigerante" }], escolhas: [{ produtoId: 103, nome: "Cheddar" }] } },
    { id: null, name: "Monte seu pastel", combo: { escolhas: [{ produtoId: 104, nome: "" }] } },
  ];

  it("acha o nome na linha do item, no produto do combo e na escolha", () => {
    expect(nomeDoProdutoNaVenda(itens, "101")).toBe("Combo Casal");
    expect(nomeDoProdutoNaVenda(itens, 102)).toBe("Refrigerante");
    expect(nomeDoProdutoNaVenda(itens, "103")).toBe("Cheddar");
  });

  it("sem nome na venda, null (a lista mostra o código do produto)", () => {
    expect(nomeDoProdutoNaVenda(itens, 104)).toBeNull();
    expect(nomeDoProdutoNaVenda(itens, 999)).toBeNull();
    expect(nomeDoProdutoNaVenda(undefined, 1)).toBeNull();
  });
});

// Revisão da rodada 206: o JS escreve número muito pequeno ou muito grande com
// expoente, e o jsonb o escreve por extenso (1e-300 vira 300 zeros), o que
// furaria o teto do banco e faria a venda inteira ser recusada. Infinity vira
// null no JSON e, relido, valeria 1. Quantidade assim não é de verdade: a
// composição é descartada, e o item se comporta como venda antiga.
describe("composicaoDoItem, quantidade fora do que o banco escreve igual", () => {
  it.each([
    ["infinita", Infinity],
    ["grande demais", 1e21],
    ["pequena demais", 1e-7],
  ])("quantidade %s no combo descarta a composição", (_caso, quantidade) => {
    expect(composicaoDoItem({ combo: { produtos: [{ id: 1, nome: "A", quantidade }], escolhas: [{ produtoId: 2, nome: "B", qtd: 1 }] } })).toBeNull();
    expect(composicaoDoItem({ combo: { produtos: [{ id: 1, nome: "A", quantidade: 1 }], escolhas: [{ produtoId: 2, nome: "B", qtd: quantidade }] } })).toBeNull();
  });

  // Não numérica já vira zero e sai, como na conta da baixa, que não baixou nada dela.
  it("quantidade não numérica sai da composição, como sai da baixa", () => {
    expect(composicaoDoItem({ combo: { produtos: [{ id: 1, nome: "A", quantidade: Number.NaN }], escolhas: [{ produtoId: 2, nome: "B", qtd: 1 }] } }))
      .toEqual({ produtos: [], escolhas: [{ produtoId: 2, qtd: 1, nome: "B" }] });
  });

  it("quantidade fracionada comum continua valendo", () => {
    expect(composicaoDoItem({ combo: { produtos: [{ id: 1, nome: "A", quantidade: 0.25 }], escolhas: [] } }))
      .toEqual({ produtos: [{ id: 1, quantidade: 0.25, nome: "A" }], escolhas: [] });
  });
});
