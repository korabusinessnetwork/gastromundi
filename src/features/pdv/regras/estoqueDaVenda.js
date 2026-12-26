// Quanto cada produto sai do estoque numa venda (R-07 da revisão de 2026-12).
// A venda usa para baixar e o cancelamento usa para devolver: uma conta só,
// para os dois lados nunca discordarem.
import { calcularBaixasProdutosCombo, calcularBaixasEscolhas, calcularBaixasSubprodutos } from "@/features/cardapio/regras/combos";
import { itensNaoCancelados } from "@/features/comandas/regras/comandaItens";

/**
 * @param {Array<object>} itens itens da venda (shape do carrinho)
 * @returns {Record<string, number>} produto → quantidade, na unidade de consumo
 */
export function estoqueDaVenda(itens) {
  const todos = Array.isArray(itens) ? itens : [];
  const naoCancelados = itensNaoCancelados(todos);
  const delta = {};
  // O produto de cada item; no combo, o principal. O combo sem principal e o
  // item avulso não têm produto aqui.
  for (const item of naoCancelados.filter((i) => i.id)) {
    delta[item.id] = (delta[item.id] ?? 0) + (item.qty ?? 1);
  }
  // Os outros produtos que vêm fixos no combo, com ou sem principal. Rodada
  // 331 (TD088): a lista era só a dos itens com id, e o combo sem principal
  // (id nulo) vendia a batata fixa sem baixá-la.
  for (const b of calcularBaixasProdutosCombo(naoCancelados)) {
    delta[b.produtoId] = (delta[b.produtoId] ?? 0) + b.qtd;
  }
  // Grupos de escolha: cada opção escolhida é um produto real. O combo
  // flexível tem id nulo, por isso a fonte aqui é a lista inteira.
  for (const b of calcularBaixasEscolhas(todos)) {
    delta[b.produtoId] = (delta[b.produtoId] ?? 0) + b.qtd;
  }
  return delta;
}

/**
 * Os subprodutos que a venda tira do estoque: os do combo, com ou sem
 * principal, só os que controlam estoque (calcularBaixasSubprodutos). Rodada
 * 331: o PDV passava só os itens com id, e o combo sem principal não baixava os
 * dele; o delivery já baixava. O cancelamento não devolve subproduto (não há
 * entrada de subproduto no banco).
 *
 * @param {Array<object>} itens itens da venda (shape do carrinho)
 * @returns {Array<{subprodutoId: string, nome: string, qtd: number}>}
 */
export function subprodutosDaVenda(itens) {
  return calcularBaixasSubprodutos(itensNaoCancelados(Array.isArray(itens) ? itens : []));
}
