// Regras de pagamento do caixa, usadas pelo PDV do computador e pela venda de
// balcão do celular. Refatoração 4.2: antes cada superfície tinha a sua cópia.
import { metodoUsaTef } from "@/features/pdv/regras/tef";
import { round2 } from "@/features/caixa/regras/vendas";

/** Meios de pagamento de quem ainda não escolheu os seus. */
export const METODOS_PADRAO = ["dinheiro", "credito", "debito", "pix"];

/**
 * TEF é só online: sem internet a maquininha não responde. Com o add-on de TEF
 * ligado, o método que passa por ela nasce bloqueado na hora de escolher, em vez
 * de deixar o operador cobrar e falhar depois (prevenção > erro).
 */
export function metodoBloqueadoSemRede(id, { redeOnline, tefLigado, metodosTef }) {
  return !redeOnline && Boolean(tefLigado) && metodoUsaTef(id, metodosTef);
}

/**
 * Troco de um pagamento em dinheiro, em centavos exatos. Nunca negativo: o que
 * falta não é troco. Sem o arredondamento, R$ 10 por uma conta de R$ 6,10
 * gravava 3.9000000000000004 na venda.
 */
export function trocoEmDinheiro(recebido, valor) {
  return Math.max(0, round2((Number(recebido) || 0) - (Number(valor) || 0)));
}

const recebidoNumero = (recebido) => round2(Number(String(recebido ?? "").replace(",", ".")) || 0);

/**
 * Rodada 1.3 da revisão de 2026-12 (R-12): a mesma regra de recebido e troco
 * no computador e no celular. Dinheiro com recebido em branco vale o valor
 * exato; nos outros métodos o recebido é o próprio valor.
 * @param {{metodo: string, valor: number, recebido?: number|string}} p
 */
export function linhaDePagamento({ metodo, valor, recebido }) {
  const v = round2(Number(valor) || 0);
  if (metodo !== "dinheiro") return { metodo, valor: v, recebido: v, troco: 0 };
  const digitado = recebidoNumero(recebido);
  const rec = digitado === 0 ? v : digitado;
  return { metodo, valor: v, recebido: rec, troco: trocoEmDinheiro(rec, v) };
}

/**
 * Quanto falta em dinheiro na mão. Só existe quando um valor menor que o
 * cobrado foi digitado: em branco é o valor exato.
 * @param {{metodo: string, valor: number, recebido?: number|string}} p
 */
export function faltaEmDinheiro({ metodo, valor, recebido }) {
  if (metodo !== "dinheiro") return 0;
  const digitado = recebidoNumero(recebido);
  if (digitado === 0) return 0;
  return Math.max(0, round2((Number(valor) || 0) - digitado));
}
