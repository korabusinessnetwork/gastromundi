// R-07: a mesma conta de "quanto cada produto saiu do estoque" vale para a
// venda (baixa) e para o cancelamento (devolve).
import { describe, it, expect } from "vitest";
import { estoqueDaVenda, subprodutosDaVenda } from "./estoqueDaVenda";

describe("estoqueDaVenda", () => {
  it("soma por produto, sem itens cancelados nem sem produto", () => {
    const itens = [
      { id: 1, name: "Café", qty: 2 },
      { id: 1, name: "Café", qty: 1 },
      { id: 2, name: "Pão", qty: 3, cancelado: true },
      { id: null, name: "Avulso", qty: 1 },
    ];
    expect(estoqueDaVenda(itens)).toEqual({ 1: 3 });
  });

  it("produto sem quantidade conta 1", () => {
    expect(estoqueDaVenda([{ id: 7, name: "Suco" }])).toEqual({ 7: 1 });
  });
});

// Rodada 331 (TD088): o combo sem principal (id nulo) baixava só as escolhas.
// Os outros produtos que vêm fixos nele ficavam de fora, porque a conta
// filtrava o item pelo id do principal.
describe("estoqueDaVenda, combo sem produto principal (rodada 331)", () => {
  const monteSeu = (over = {}) => ({
    id: null, name: "Monte seu lanche", qty: 2,
    combo: {
      comboId: "c1",
      produtos: [{ id: 102, nome: "Batata", quantidade: 1 }],
      escolhas: [{ produtoId: 105, nome: "Coca", qtd: 1 }],
    },
    ...over,
  });

  it("baixa os outros produtos fixos do combo e as escolhas, vezes a quantidade do item", () => {
    expect(estoqueDaVenda([monteSeu()])).toEqual({ 102: 2, 105: 2 });
  });

  it("o mesmo produto fixo no combo, escolhido e vendido avulso entra numa conta só, sem baixar duas vezes", () => {
    const itens = [
      monteSeu({ qty: 1, combo: { comboId: "c1", produtos: [{ id: 102, nome: "Batata", quantidade: 1 }], escolhas: [{ produtoId: 102, nome: "Batata", qtd: 1 }] } }),
      { id: 102, name: "Batata", qty: 1 },
    ];
    expect(estoqueDaVenda(itens)).toEqual({ 102: 3 });
  });

  it("o combo sem principal cancelado antes de fechar a conta não baixa nada", () => {
    expect(estoqueDaVenda([monteSeu({ cancelado: true })])).toEqual({});
  });

  it("o combo com principal continua baixando o principal e os outros produtos uma vez só", () => {
    const comPrincipal = {
      id: 101, name: "Combo X", qty: 1,
      combo: { comboId: "c2", produtos: [{ id: 102, nome: "Batata", quantidade: 2 }], escolhas: [] },
    };
    expect(estoqueDaVenda([comPrincipal])).toEqual({ 101: 1, 102: 2 });
  });
});

describe("subprodutosDaVenda (rodada 331)", () => {
  const batata = { id: "s1", nome: "Batata", quantidade: 2, controla_estoque: true };
  const guardanapo = { id: "s2", nome: "Guardanapo", quantidade: 1, controla_estoque: false };

  it("o combo sem principal também baixa os subprodutos que controlam estoque", () => {
    const itens = [{ id: null, name: "Monte seu", qty: 3, combo: { subprodutos: [batata, guardanapo], escolhas: [] } }];
    expect(subprodutosDaVenda(itens)).toEqual([{ subprodutoId: "s1", nome: "Batata", qtd: 6 }]);
  });

  it("soma o combo com principal e o sem principal, e deixa de fora o cancelado", () => {
    const itens = [
      { id: 101, name: "Combo X", qty: 1, combo: { subprodutos: [batata] } },
      { id: null, name: "Monte seu", qty: 1, combo: { subprodutos: [batata] } },
      { id: null, name: "Monte seu", qty: 5, cancelado: true, combo: { subprodutos: [batata] } },
    ];
    expect(subprodutosDaVenda(itens)).toEqual([{ subprodutoId: "s1", nome: "Batata", qtd: 4 }]);
  });
});
