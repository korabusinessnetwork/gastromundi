// Sessão de caixa: de quando o caixa abriu até agora (R-14, uma regra só).
import { diaLocalISO, inicioDoDiaNoFuso } from "@/utils/datas";
import { totalPorMetodo } from "@/utils/pagamentos";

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

/**
 * Folga para o relógio do aparelho que vendeu (ajuste da revisão de segurança
 * da rodada 213, B-01). A hora da venda é a do aparelho, e a do servidor pode
 * estar alguns minutos atrás: sem folga, a venda que acabou de entrar ficaria
 * fora da gaveta, e a retirada logo depois seria recusada. É a mesma folga da
 * registrar_movimento_caixa (migration 20270215, "interval '10 minutes'").
 */
export const TOLERANCIA_RELOGIO_MS = 10 * 60 * 1000;

/**
 * Quanto as vendas desta sessão puseram na gaveta: a parcela das vendas no
 * dinheiro da gaveta (dinheiroNaGaveta), com a mesma conta do banco
 * (registrar_movimento_caixa, migration 20270215). Das vendas da sessão, sem as
 * canceladas (vendasDaSessao), só as com a hora até agora mais a folga do
 * relógio, e de cada uma o dinheiro até o total dela. Sem os dois limites, uma
 * venda de total 0 datada em 2099 com um milhão em dinheiro contava em toda
 * sessão dali em diante. A venda sem pagamento em dinheiro não entra, como no
 * banco (que só soma as vendas com pagamento em dinheiro).
 *
 * @param {Array<object>} vendas
 * @param {string|number|null|undefined} sessaoAbertaEm
 * @param {number} [agora]
 * @returns {number}
 */
export function dinheiroDasVendasDaSessao(vendas, sessaoAbertaEm, agora = Date.now()) {
  const ate = agora + TOLERANCIA_RELOGIO_MS;
  return vendasDaSessao(vendas, sessaoAbertaEm, agora).reduce((soma, v) => {
    if (!(new Date(v.at).getTime() <= ate)) return soma;
    const dinheiro = totalPorMetodo(v).dinheiro;
    if (dinheiro === undefined) return soma;
    // O total nunca falta no banco (NOT NULL); sem ele aqui, como o least do
    // banco com nulo, vale o dinheiro.
    const total = Number(v.total);
    return soma + (Number.isFinite(total) ? Math.min(dinheiro, total) : dinheiro);
  }, 0);
}
