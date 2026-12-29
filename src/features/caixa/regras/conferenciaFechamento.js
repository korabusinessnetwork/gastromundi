// O que falta para fechar o caixa (rodada 1.3 da revisão de 2026-12, R-05).
//
// Regra do CAIXA.md: o fechamento exige a contagem de cada forma de pagamento,
// e diferença acima do limite exige justificativa. Zero também é contagem,
// por isso precisa ser digitado: campo vazio é forma que ninguém contou.

import { daForma } from "@/utils/pagamentos";

/** Diferença até este valor (em reais) fecha sem justificativa. */
export const LIMITE_SEM_JUSTIFICATIVA = 1;

/**
 * @param {{meios: string[], conferido: Record<string, number|string|null|undefined>, diferenca: number, observacao: string, limite?: number}} p
 * @returns {{faltamContar: string[], ilegiveis: string[], precisaJustificar: boolean, podeFechar: boolean}}
 */
export function conferirFechamento({ meios, conferido, diferenca, observacao, limite = LIMITE_SEM_JUSTIFICATIVA }) {
  const faltamContar = meios.filter((m) => String(daForma(conferido, m) ?? "").trim() === "");
  // O campo de dinheiro entrega NaN quando o texto não dá para entender (rodada
  // 330): a forma foi digitada, mas não com um valor, e o caixa não fecha assim.
  const ilegiveis = meios.filter((m) => Number.isNaN(daForma(conferido, m)));
  const precisaJustificar = Math.abs(Number(diferenca) || 0) > limite + 0.005 && !String(observacao ?? "").trim();
  return {
    faltamContar,
    ilegiveis,
    precisaJustificar,
    podeFechar: faltamContar.length === 0 && ilegiveis.length === 0 && !precisaJustificar,
  };
}

/**
 * O que fazer com o valor que ficou fora da conferência. A forma que está no cadastro
 * (de fábrica ou criada pelo estabelecimento) só precisa ser ativada. A que não está,
 * como a apagada ou a que veio só na venda, não tem o que ativar: olha-se a venda.
 *
 * @param {Array<{nome: string, noCadastro: boolean}>} formas
 * @returns {string}
 */
export function ajudaDasFormasDeFora(formas) {
  const nomes = (noCadastro) => formas.filter((f) => f.noCadastro === noCadastro).map((f) => f.nome);
  const ativar = nomes(true);
  const conferir = nomes(false);
  const fora = "Fica fora da conferência do caixa.";
  if (conferir.length === 0) return `${fora} Ative o método em Configurações para conferi-lo aqui.`;
  if (ativar.length > 0) {
    return `${fora} Ative em Configurações para conferir aqui: ${ativar.join(", ")}. Não existe no cadastro, confira a venda em Relatórios, Vendas: ${conferir.join(", ")}.`;
  }
  return conferir.length === 1
    ? `${fora} Essa forma não existe no cadastro: confira a venda em Relatórios, Vendas.`
    : `${fora} Essas formas não existem no cadastro: confira as vendas em Relatórios, Vendas.`;
}
