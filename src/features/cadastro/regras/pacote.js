/**
 * O pacote único do kora.codes, do lado do navegador.
 *
 * O preço NÃO mora aqui: mora em `supabase/functions/_shared/pacoteKora.js`,
 * que a Edge Function que cobra também importa. Assim a página de venda, o
 * cadastro e a cobrança nunca mostram valores diferentes. Para trocar o
 * preço, mude aquele arquivo.
 */
export { PACOTE_KORA, PERIODOS_ASSINATURA, periodoDaAssinatura, precoDoPeriodoCentavos } from "../../../../supabase/functions/_shared/pacoteKora.js";

/**
 * Preço em reais para a tela: "R$ 299" quando é inteiro, "R$ 299,90" quando
 * tem centavos.
 *
 * @param {number} valor
 * @returns {string}
 */
export function formatarPrecoPacote(valor) {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return "";
  const inteiro = Number.isInteger(numero);
  return `R$ ${numero.toLocaleString("pt-BR", {
    minimumFractionDigits: inteiro ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}
