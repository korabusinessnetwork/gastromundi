import { describe, it, expect } from "vitest";
import { itensDeEstoqueDoDelivery, baixasDaVendaDelivery } from "./estoqueDoDelivery";

// O formato é o que registrar_venda_delivery (20270205) devolve no campo
// `estoque` quando a venda nasce. O cenário de banco
// scripts/cenarios-banco/96-delivery-venda-completa.sql confere o lado do
// servidor com estes mesmos casos.
const HAMBURGUER = {
  nome: "Hambúrguer", qtd: 2, produto_id: 101, combo_id: null, principal_id: null,
  produtos: [], subprodutos: [],
  escolhas: [
    { produto_id: 103, nome: "Bacon", qtd: 3 },
    { produto_id: 104, nome: "Calabresa", qtd: 1 },
  ],
};
const COMBO = {
  nome: "Combo", qtd: 1, produto_id: null, combo_id: "c1", principal_id: 101,
  produtos: [{ produto_id: 102, nome: "Refrigerante", quantidade: 1 }],
  subprodutos: [
    { subproduto_id: "s1", nome: "Batata", quantidade: 2, controla_estoque: true },
    { subproduto_id: "s2", nome: "Guardanapo", quantidade: 1, controla_estoque: false },
  ],
  escolhas: [],
};
const MONTE_SEU = {
  nome: "Monte seu", qtd: 3, produto_id: null, combo_id: "c2", principal_id: null,
  produtos: [], subprodutos: [],
  escolhas: [{ produto_id: 105, nome: "Coca", qtd: 1 }],
};

describe("itensDeEstoqueDoDelivery", () => {
  it("produto avulso vira item do carrinho com as escolhas", () => {
    expect(itensDeEstoqueDoDelivery([HAMBURGUER])).toEqual([{
      id: 101, name: "Hambúrguer", qty: 2,
      combo: { escolhas: [{ produtoId: 103, nome: "Bacon", qtd: 3 }, { produtoId: 104, nome: "Calabresa", qtd: 1 }] },
    }]);
  });

  it("combo baixa pelo produto principal, com produtos e subprodutos", () => {
    const [item] = itensDeEstoqueDoDelivery([COMBO]);
    expect(item.id).toBe(101);
    expect(item.combo.comboId).toBe("c1");
    expect(item.combo.produtos).toEqual([{ id: 102, nome: "Refrigerante", quantidade: 1 }]);
    expect(item.combo.subprodutos).toEqual([
      { id: "s1", nome: "Batata", quantidade: 2, controla_estoque: true },
      { id: "s2", nome: "Guardanapo", quantidade: 1, controla_estoque: false },
    ]);
  });

  it("combo sem principal fica sem id, com as escolhas", () => {
    const [item] = itensDeEstoqueDoDelivery([MONTE_SEU]);
    expect(item.id).toBeNull();
    expect(item.combo.escolhas).toEqual([{ produtoId: 105, nome: "Coca", qtd: 1 }]);
  });

  it("produto sem nada escolhido não leva combo nenhum", () => {
    expect(itensDeEstoqueDoDelivery([{ nome: "Água", qtd: 1, produto_id: 7 }])).toEqual([
      { id: 7, name: "Água", qty: 1 },
    ]);
  });

  it("lista ausente, item nulo ou sem quantidade não quebra nem baixa", () => {
    expect(itensDeEstoqueDoDelivery(undefined)).toEqual([]);
    expect(itensDeEstoqueDoDelivery(null)).toEqual([]);
    expect(itensDeEstoqueDoDelivery([null, { produto_id: 1, qtd: 0 }, { produto_id: 2 }])).toEqual([]);
  });
});

describe("baixasDaVendaDelivery (a mesma conta do PDV)", () => {
  it("soma produto, escolhas vezes a quantidade do item, produtos do combo e o principal", () => {
    const { produtos } = baixasDaVendaDelivery([HAMBURGUER, COMBO, MONTE_SEU]);
    expect(produtos).toEqual({
      101: 3,  // 2 hambúrgueres avulsos + o principal do combo
      102: 1,  // refrigerante do combo
      103: 6,  // 3 porções de bacon em cada um dos 2 hambúrgueres
      104: 2,  // 1 calabresa em cada um dos 2
      105: 3,  // 1 coca em cada um dos 3 "monte seu"
    });
  });

  it("subproduto só baixa quando controla estoque, vezes a quantidade do combo", () => {
    const { subprodutos } = baixasDaVendaDelivery([{ ...COMBO, qtd: 2 }]);
    expect(subprodutos).toEqual([{ subprodutoId: "s1", nome: "Batata", qtd: 4 }]);
  });

  // Rodada 331 (TD088): o combo sem principal baixava só as escolhas; os
  // outros produtos fixos dele ficavam de fora, no PDV e no delivery.
  it("combo sem principal baixa os outros produtos fixos, as escolhas e os subprodutos, sem repetir", () => {
    const semPrincipal = {
      ...MONTE_SEU, qtd: 2,
      produtos: [{ produto_id: 102, nome: "Refrigerante", quantidade: 1 }, { produto_id: 106, nome: "Batata", quantidade: 2 }],
      subprodutos: [{ subproduto_id: "s1", nome: "Molho", quantidade: 1, controla_estoque: true }],
      escolhas: [{ produto_id: 102, nome: "Refrigerante", qtd: 1 }],
    };
    const { produtos, subprodutos } = baixasDaVendaDelivery([semPrincipal]);
    expect(produtos).toEqual({ 102: 4, 106: 4 });
    expect(subprodutos).toEqual([{ subprodutoId: "s1", nome: "Molho", qtd: 2 }]);
  });

  it("venda sem lista (a segunda chamada, que já existia) não baixa nada", () => {
    expect(baixasDaVendaDelivery(undefined)).toEqual({ produtos: {}, subprodutos: [] });
  });
});
