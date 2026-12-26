// ── O pedido sendo montado guardado no aparelho (rodada 314) ─────────
// O carrinho do celular (o pedido que o garçom está montando, antes de escolher
// a comanda) vivia só na memória da tela e sumia ao recarregar, fechar o
// navegador, tocar em "Verificar de novo" ou no botão de sem internet. Agora ele
// vai para o aparelho a cada mudança, como o pedido em espera da rodada 281: a
// mesma validade, o mesmo item (só o que a comanda usa) e a mesma conferência do
// que volta, que vêm de `esperasGuardadas.js` sem cópia. Estas funções puras
// decidem o que vai, o que volta e o que a tela diz. Quem lê e grava é
// `@/features/comandas/dados/carrinhoGuardado`.

import { mesmoItemDeVenda } from "@/features/cardapio/regras/combos";
import {
  HORAS_DE_VALIDADE, foraDaValidade, itensDoGuardado, itensParaGuardar,
} from "@/features/comandas/regras/esperasGuardadas";

const plural = (n, um, varios) => (n === 1 ? um : varios);

/**
 * O que vai para o aparelho: a hora da última mudança e, de cada item, só o que
 * a comanda usa. Carrinho vazio não vai (null): a chave sai do aparelho. O
 * carrinho sem hora recebe a de agora.
 *
 * @param {{ itens: object[], guardadoEm: number|null } | null} carrinho o carrinho da tela
 * @param {number} agora ms
 * @returns {{ guardadoEm: number, itens: object[] } | null}
 */
export function carrinhoParaGuardar(carrinho, agora) {
  const itens = itensParaGuardar(carrinho?.itens);
  if (itens.length === 0) return null;
  return { guardadoEm: Number.isFinite(carrinho.guardadoEm) ? carrinho.guardadoEm : agora, itens };
}

/**
 * O que volta do aparelho. Nunca lança: o item que não dá para usar fica de
 * fora, e o carrinho sem item bom não volta. O carrinho de mais de
 * `HORAS_DE_VALIDADE` (ou com a hora no futuro além disso, o relógio do
 * aparelho mexido) não volta e diz que venceu.
 *
 * @param {unknown} guardado
 * @param {number} agora ms
 * @returns {{ carrinho: { guardadoEm: number, itens: object[] } | null, vencido: boolean }}
 */
export function carrinhoDoGuardado(guardado, agora) {
  const nada = { carrinho: null, vencido: false };
  if (!Number.isFinite(guardado?.guardadoEm) || !Array.isArray(guardado.itens)) return nada;
  if (foraDaValidade(guardado.guardadoEm, agora)) return { carrinho: null, vencido: true };
  const itens = itensDoGuardado(guardado.itens);
  return itens.length ? { carrinho: { guardadoEm: guardado.guardadoEm, itens }, vencido: false } : nada;
}

/**
 * O carrinho que a tela montou antes de saber de quem era, junto do que voltou
 * do aparelho. O mesmo item (mesmo produto e mesmas escolhas, a identidade do
 * carrinho) soma a quantidade; o resto entra depois. A hora é a da tela, a
 * mudança mais recente. Não mexe nas entradas.
 *
 * @param {{ itens: object[], guardadoEm: number|null }} daTela
 * @param {{ itens: object[], guardadoEm: number|null }} guardado
 * @returns {{ itens: object[], guardadoEm: number|null }}
 */
export function juntarCarrinhos(daTela, guardado) {
  const tela = Array.isArray(daTela?.itens) ? daTela.itens : [];
  const lidos = Array.isArray(guardado?.itens) ? guardado.itens : [];
  if (tela.length === 0) return guardado;
  if (lidos.length === 0) return daTela;
  const itens = [...lidos];
  for (const item of tela) {
    const j = itens.findIndex((i) => mesmoItemDeVenda(i, item));
    if (j >= 0) itens[j] = { ...itens[j], qty: itens[j].qty + item.qty };
    else itens.push(item);
  }
  return { itens, guardadoEm: daTela.guardadoEm ?? guardado.guardadoEm };
}

/**
 * O aviso de quando o carrinho guardado volta para a tela, ou foi descartado
 * por ter passado da validade; null quando não há nada a dizer.
 *
 * @param {{ voltou: boolean, vencido: boolean } | null} volta
 * @returns {string|null}
 */
export function textoDoCarrinhoQueVoltou(volta) {
  if (volta?.voltou) return "O pedido que você estava montando voltou.";
  if (volta?.vencido) return `O pedido que você estava montando tinha mais de ${HORAS_DE_VALIDADE} horas e foi descartado.`;
  return null;
}

/** O aviso de quando o aparelho não guardou o carrinho (sem espaço, bloqueado, ou o login de outra conta). */
export const NAO_GUARDOU_O_CARRINHO =
  "Não deu para guardar neste celular o pedido que você está montando. Lance antes de sair ou recarregar.";

/**
 * O que a pergunta de sair com itens no carrinho (`SairComCarrinho`, rodada
 * 293) explica: se sair sem lançar, o carrinho fica guardado para a mesma
 * pessoa, ou, se o celular não guardou, pode se perder.
 *
 * @param {number} qtd quantos itens (unidades) estão no carrinho
 * @param {boolean} guardado se o celular guardou o carrinho
 * @returns {string}
 */
export function textoDeSairComCarrinho(qtd, guardado) {
  const um = qtd === 1;
  if (!guardado) {
    return `Não deu para guardar neste celular: se você sair sem lançar, ${plural(qtd, "ele pode se perder", "eles podem se perder")}.`;
  }
  return `Se você sair sem lançar, ${um ? "ele fica guardado" : "eles ficam guardados"} neste celular só para você e ${um ? "volta" : "voltam"} quando você entrar de novo, por até ${HORAS_DE_VALIDADE} horas.`;
}
