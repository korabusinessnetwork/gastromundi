// O que falta para fechar o caixa (rodada 1.3 da revisão de 2026-12, R-05).
//
// Regra do CAIXA.md: o fechamento exige a contagem de cada forma de pagamento,
// e diferença acima do limite exige justificativa. Zero também é contagem,
// por isso precisa ser digitado: campo vazio é forma que ninguém contou.

import { daForma } from "@/utils/pagamentos";

/** Diferença até este valor (em reais) fecha sem justificativa. */
export const LIMITE_SEM_JUSTIFICATIVA = 1;

/**
 * @param {{meios: string[], conferido: Record<string, string|undefined>, diferenca: number, observacao: string, limite?: number}} p
 * @returns {{faltamContar: string[], precisaJustificar: boolean, podeFechar: boolean}}
 */
export function conferirFechamento({ meios, conferido, diferenca, observacao, limite = LIMITE_SEM_JUSTIFICATIVA }) {
  const faltamContar = meios.filter((m) => String(daForma(conferido, m) ?? "").trim() === "");
  const precisaJustificar = Math.abs(Number(diferenca) || 0) > limite + 0.005 && !String(observacao ?? "").trim();
  return { faltamContar, precisaJustificar, podeFechar: faltamContar.length === 0 && !precisaJustificar };
}
