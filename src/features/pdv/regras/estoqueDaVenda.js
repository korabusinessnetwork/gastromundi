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

const RESPOSTAS_COM_BAIXA = ["devolvido", "nao_saiu", "ja_devolvido", "a_conferir"];

// Os produtos que só entram na conta pelos outros produtos do combo sem
// principal. Antes da rodada 331 (TD088) nenhuma versão do app os baixava, e o
// delivery só os baixa desde a 20270510.
function soDoComboSemPrincipal(itens) {
  const todos = Array.isArray(itens) ? itens : [];
  const naoCancelados = itensNaoCancelados(todos);
  const comId = naoCancelados.filter((i) => i.id);
  const deOutroJeito = new Set([
    ...comId.map((i) => String(i.id)),
    ...calcularBaixasProdutosCombo(comId).map((b) => String(b.produtoId)),
    ...calcularBaixasEscolhas(todos).map((b) => String(b.produtoId)),
  ]);
  return new Set(calcularBaixasProdutosCombo(naoCancelados.filter((i) => !i.id))
    .map((b) => String(b.produtoId))
    .filter((id) => !deOutroJeito.has(id)));
}

/**
 * A devolução do cancelamento com só o que pode ter saído do estoque na lista a
 * conferir (ajuste da revisão da rodada 331). O produto da conta do app que o
 * banco (`estoque_devolver_da_venda`, 20270412) não achou baixa da venda vai
 * para `naoSaiu` quando:
 * - o banco achou outras baixas da venda (`baixas_da_venda` > 0): a venda é da
 *   versão que baixa pela chave da venda, então o que não tem baixa não saiu
 *   (a baixa que falhou não tirou nada, e a que ainda está na fila sem internet
 *   não desconta quando chega, pela marca do cancelamento);
 * - ou o produto só vem dos outros produtos do combo sem principal, que nenhuma
 *   versão de antes da rodada baixava.
 * A venda antiga, de chave aleatória, continua mandando conferir o resto: lá o
 * banco não sabe o que saiu. O que o banco achou e não sabe quanto saiu, e a
 * devolução sem a resposta do banco, não mudam.
 *
 * @param {ReturnType<typeof import("@/features/estoque/regras/devolucaoDaVenda").lerDevolucaoDaVenda>} devolucao
 * @param {any} estoqueDoBanco a parte "estoque" da resposta do cancelamento
 * @param {Array<object>} itens itens da venda (shape do carrinho)
 */
export function conferirSoOQueSaiu(devolucao, estoqueDoBanco, itens) {
  if (!devolucao?.peloBanco) return devolucao;
  const comBaixa = new Set(RESPOSTAS_COM_BAIXA
    .flatMap((chave) => (Array.isArray(estoqueDoBanco?.[chave]) ? estoqueDoBanco[chave] : []))
    .map((item) => String(item?.produto_id)));
  const achouBaixas = Number(estoqueDoBanco?.baixas_da_venda) > 0;
  const soDoCombo = soDoComboSemPrincipal(itens);
  const naoSaiu = (linha) => {
    const id = String(linha.produto_id);
    return !comBaixa.has(id) && (achouBaixas || soDoCombo.has(id));
  };
  return {
    ...devolucao,
    aConferir: devolucao.aConferir.filter((linha) => !naoSaiu(linha)),
    naoSaiu: [...devolucao.naoSaiu, ...devolucao.aConferir.filter(naoSaiu)],
  };
}
