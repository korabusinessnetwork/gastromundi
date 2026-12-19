import { describe, it, expect } from "vitest";
import { baixasDaVendaDelivery } from "./estoqueDoDelivery";
import { montarVendaLegada } from "@/features/caixa/regras/vendas";
import { estoqueDaVenda } from "@/features/pdv/regras/estoqueDaVenda";

// TD039 (20270212). A entrega do delivery baixa o estoque pela lista `estoque`
// que registrar_venda_delivery devolve; o cancelamento no caixa devolve pela
// venda relida do banco, cujos itens trazem `venda_itens.composicao`. As duas
// pontas usam a mesma conta (estoqueDaVenda): com a composição gravada a
// partir da mesma lista, a devolução tem de ser igual à baixa.
//
// Os dados são os do cenário de banco
// scripts/cenarios-banco/103-delivery-venda-com-composicao.sql: a lista que a
// função devolve e as linhas de venda_itens que ela grava para o mesmo pedido.
const ESTOQUE = [
  {
    nome: "Hambúrguer A", qtd: 2, produto_id: 101, combo_id: null, principal_id: null,
    produtos: [], subprodutos: [],
    escolhas: [{ produto_id: 103, nome: "Bacon A", qtd: 3 }, { produto_id: 104, nome: "Calabresa A", qtd: 1 }],
  },
  {
    nome: "Combo A", qtd: 1, produto_id: null, combo_id: "c0000000-0000-0000-0000-0000000000c1", principal_id: 101,
    produtos: [{ produto_id: 102, nome: "Refrigerante A", quantidade: 1 }],
    subprodutos: [{ subproduto_id: "5a000000-0000-0000-0000-000000000001", nome: "Batata A", quantidade: 2, controla_estoque: true }],
    escolhas: [],
  },
  {
    nome: "Monte A", qtd: 1, produto_id: null, combo_id: "c0000000-0000-0000-0000-0000000000c2", principal_id: null,
    produtos: [], subprodutos: [],
    escolhas: [{ produto_id: 105, nome: "Coca A", qtd: 1 }],
  },
  {
    nome: "Refrigerante A", qtd: 3, produto_id: 102, combo_id: null, principal_id: null,
    produtos: [], subprodutos: [], escolhas: [],
  },
];

const ITENS_GRAVADOS = [
  { product_id: 101, nome: "Hambúrguer A", preco: 10, qtd: 2,
    composicao: { produtos: [], escolhas: [{ produtoId: 103, qtd: 3, nome: "Bacon A" }, { produtoId: 104, qtd: 1, nome: "Calabresa A" }] } },
  { product_id: 101, nome: "Combo A", preco: 20, qtd: 1,
    composicao: { produtos: [{ id: 102, quantidade: 1, nome: "Refrigerante A" }], escolhas: [] } },
  { product_id: null, nome: "Monte A", preco: 0, qtd: 1,
    composicao: { produtos: [], escolhas: [{ produtoId: 105, qtd: 1, nome: "Coca A" }] } },
  { product_id: 102, nome: "Refrigerante A", preco: 6, qtd: 3, composicao: null },
];

const relida = (itens) => montarVendaLegada({
  venda: { id: "dlv_1", comanda: "C1", total: 80, at: "2026-12-19T12:00:00Z", origem: "delivery" },
  itens,
  pagamentos: [{ metodo: "pix", valor: 80 }],
});

describe("venda do delivery: o cancelamento devolve o que a entrega baixou (TD039)", () => {
  it("a devolução pela venda relida é igual à baixa da entrega, produto a produto", () => {
    const baixa = baixasDaVendaDelivery(ESTOQUE).produtos;
    const devolucao = estoqueDaVenda(relida(ITENS_GRAVADOS).items);
    expect(baixa).toEqual({ 101: 3, 102: 4, 103: 6, 104: 2, 105: 1 });
    expect(devolucao).toEqual(baixa);
  });

  it("sem a composição (a venda gravada antes da 20270212), a devolução perde o combo e as escolhas", () => {
    const semComposicao = ITENS_GRAVADOS.map((item) => ({ ...item, composicao: null }));
    expect(estoqueDaVenda(relida(semComposicao).items)).toEqual({ 101: 3, 102: 3 });
  });
});
