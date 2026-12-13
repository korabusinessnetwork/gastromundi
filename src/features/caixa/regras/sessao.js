// Sessão de caixa: de quando o caixa abriu até agora (R-14, uma regra só).
import { diaLocalISO, inicioDoDiaNoFuso } from "@/utils/datas";

/**
 * Início da conferência: a hora em que o caixa foi aberto. Sem sessão
 * registrada, ou com um valor ilegível guardado na config, cai no começo
 * do dia no fuso do estabelecimento.
 *
 * O guarda é o ponto: `new Date("qualquer coisa").getTime()` devolve NaN, e
 * toda comparação `>= NaN` é false. Uma abertura ilegível fazia o filtro
 * descartar TODAS as vendas: o modal dizia "0 vendas hoje", gravava
 * totalVendas 0 no fechamento e mostrava o caixa cheio como sobra.
 *
 * @param {string|number|null|undefined} sessaoAbertaEm
 * @param {number} [agora] timestamp de referência (injetável para teste)
 * @returns {number} timestamp em ms
 */
export function inicioSessao(sessaoAbertaEm, agora = Date.now()) {
  const abertura = sessaoAbertaEm == null || sessaoAbertaEm === ""
    ? NaN
    : new Date(sessaoAbertaEm).getTime();
  if (Number.isFinite(abertura)) return abertura;
  // Meia-noite no fuso do estabelecimento (R-08), não no do aparelho.
  return inicioDoDiaNoFuso(diaLocalISO(new Date(agora)));
}

/**
 * Vendas desta sessão de caixa, sem as canceladas.
 *
 * @param {Array<object>} vendas
 * @param {string|number|null|undefined} sessaoAbertaEm
 * @param {number} [agora]
 * @returns {Array<object>}
 */
export function vendasDaSessao(vendas, sessaoAbertaEm, agora = Date.now()) {
  const inicio = inicioSessao(sessaoAbertaEm, agora);
  return (vendas ?? []).filter((v) => v && !v.cancelada && new Date(v.at).getTime() >= inicio);
}
