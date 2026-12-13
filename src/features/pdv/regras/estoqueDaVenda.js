// Quanto cada produto sai do estoque numa venda (R-07 da revisão de 2026-12).
// A venda usa para baixar e o cancelamento usa para devolver: uma conta só,
// para os dois lados nunca discordarem.
import { calcularBaixasProdutosCombo, calcularBaixasEscolhas } from "@/features/cardapio/regras/combos";
import { itensNaoCancelados } from "@/features/comandas/regras/comandaItens";

/**
 * @param {Array<object>} itens itens da venda (shape do carrinho)
 * @returns {Record<string, number>} produto → quantidade, na unidade de consumo
 */
export function estoqueDaVenda(itens) {
  const todos = Array.isArray(itens) ? itens : [];
  const ativos = itensNaoCancelados(todos).filter((i) => i.id);
  const delta = {};
  for (const item of ativos) {
    delta[item.id] = (delta[item.id] ?? 0) + (item.qty ?? 1);
  }
  // Combos com múltiplos produtos: cada produto além do principal baixa o seu.
  for (const b of calcularBaixasProdutosCombo(ativos)) {
    delta[b.produtoId] = (delta[b.produtoId] ?? 0) + b.qtd;
  }
  // Grupos de escolha: cada opção escolhida é um produto real. O combo
  // flexível tem id nulo, por isso a fonte aqui é a lista inteira.
  for (const b of calcularBaixasEscolhas(todos)) {
    delta[b.produtoId] = (delta[b.produtoId] ?? 0) + b.qtd;
  }
  return delta;
}
