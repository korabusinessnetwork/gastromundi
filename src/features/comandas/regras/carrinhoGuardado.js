// ── O pedido sendo montado guardado no aparelho (rodada 314) ─────────
// O carrinho do celular (o pedido que o garçom está montando, antes de escolher
// a comanda) vivia só na memória da tela e sumia ao recarregar, fechar o
// navegador, tocar em "Verificar de novo" ou no botão de sem internet. Agora ele
// vai para o aparelho a cada mudança, como o pedido em espera da rodada 281: a
// mesma validade, o mesmo item (só o que a comanda usa) e a mesma conferência do
// que volta, que vêm de `esperasGuardadas.js` sem cópia. Estas funções puras
// decidem o que vai, o que volta e o que a tela diz. Quem lê e grava é
// `@/features/comandas/dados/carrinhoGuardado`.

import {
  HORAS_DE_VALIDADE, PEDIDO_DA_MESA_FICA_NA_ABA, doPedidoDaMesa, foraDaValidade, itensDoGuardado, itensParaGuardar,
} from "@/features/comandas/regras/esperasGuardadas";
import { podeJuntarNaTransferencia } from "@/features/comandas/regras/juntarNaTransferencia";
import { comOsCamposFechados } from "@/features/comandas/regras/observacaoDoItem";
import { rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";

const plural = (n, um, varios) => (n === 1 ? um : varios);

/** O maior nome de comanda que a marca do lançamento aceita; o maior que isso não vai nem volta. */
const MAIOR_COMANDA = 60;

/**
 * A comanda para onde o carrinho estava sendo lançado (ajuste 1 da revisão),
 * quando é um texto que dá para mostrar; senão null.
 */
function comandaDoLancamento(comanda) {
  return typeof comanda === "string" && comanda.trim() !== "" && comanda.length <= MAIOR_COMANDA ? comanda : null;
}

/** Onde a comanda entra na frase (ajuste da revisão): "na Comanda 12", "na comanda Balcão". */
const naComanda = (comanda) => `na ${rotuloNaFrase(comanda)}`;

/**
 * As marcas do carrinho que dizem que ele pode já ter ido para alguma comanda, só
 * quando valem: `lancandoNa` (ajuste 1 da revisão) e `levadoAoCaixa` (ajuste da
 * revisão, o botão de sem internet). Só fazem sentido com item no carrinho.
 */
function marcasDoLancamento(carrinho) {
  const marcas = {};
  const lancandoNa = comandaDoLancamento(carrinho?.lancandoNa);
  if (lancandoNa) marcas.lancandoNa = lancandoNa;
  if (carrinho?.levadoAoCaixa === true) marcas.levadoAoCaixa = true;
  return marcas;
}

/**
 * O item pode já ter ido para uma comanda com o carrinho marcado: ele voltou do aparelho
 * (`doAparelho`), ou estava no carrinho quando a pessoa tocou no botão da página do Wi-Fi
 * do caixa sem a página recarregar depois (`levadoAoCaixa`, a marca no item, só da tela).
 */
const podeJaTerIdo = (item) => item?.doAparelho === true || item?.levadoAoCaixa === true;

/**
 * As marcas do lançamento que o carrinho mantém depois de uma mudança (ajuste da revisão da
 * rodada 315): todas, enquanto sobrar nele algum item que pode já ter ido para a comanda.
 * Pôr outro item, mudar a quantidade ou tirar o que saiu da venda não as tira; limpar,
 * lançar ou tirar o último desses itens, sim. Na rodada 314 qualquer mudança as tirava, e
 * quem montava de novo a pizza que acabou, como a tela pede, perdia o aviso com o resto do
 * pedido ainda no carrinho.
 *
 * @param {{ lancandoNa?: string, levadoAoCaixa?: true } | null} carrinho o de antes da mudança
 * @param {object[]} itens os de depois
 * @returns {{ lancandoNa?: string, levadoAoCaixa?: true }}
 */
export const marcasQueFicam = (carrinho, itens) => (itens.some(podeJaTerIdo) ? marcasDoLancamento(carrinho) : {});

/**
 * O que vai para o aparelho: a hora da última mudança e, de cada item, só o que
 * a comanda usa. Carrinho vazio não vai (null): a chave sai do aparelho. O
 * carrinho sem hora recebe a de agora.
 *
 * As marcas do carrinho vão junto, e o carrinho que voltou com elas as leva de novo,
 * para o aviso não se perder num segundo recarregar:
 * - `pedidoDaMesa: true` (ajuste 1 da revisão) no lugar do item do pedido da mesa
 *   (rodada 320), que não vai; desde o ajuste da revisão, também quando ela veio do
 *   aparelho (o item já não está), até o carrinho mudar, e o carrinho só com ela vai
 *   sem item, até a tela principal mostrar o aviso;
 * - `lancandoNa`, a comanda para onde o carrinho estava sendo lançado, posta pela
 *   camada de dados durante o lançamento (ajuste 1 da revisão);
 * - `levadoAoCaixa: true`, posta pela camada de dados no toque do botão de sem
 *   internet, que leva à página do Wi-Fi do caixa (ajuste da revisão).
 * As duas últimas ficam até sair do carrinho o que pode já ter ido (`marcasQueFicam`).
 *
 * @param {{ itens: object[], guardadoEm: number|null, pedidoDaMesa?: true, lancandoNa?: string, levadoAoCaixa?: true } | null} carrinho o carrinho da tela
 * @param {number} agora ms
 * @returns {{ guardadoEm: number, itens: object[], pedidoDaMesa?: true, lancandoNa?: string, levadoAoCaixa?: true } | null}
 */
export function carrinhoParaGuardar(carrinho, agora) {
  const itens = itensParaGuardar(carrinho?.itens);
  const daMesa = carrinho?.pedidoDaMesa === true || (Array.isArray(carrinho?.itens) && carrinho.itens.some(doPedidoDaMesa));
  if (itens.length === 0 && !daMesa) return null;
  const vai = { guardadoEm: Number.isFinite(carrinho.guardadoEm) ? carrinho.guardadoEm : agora, itens };
  if (daMesa) vai.pedidoDaMesa = true;
  return itens.length ? { ...vai, ...marcasDoLancamento(carrinho) } : vai;
}

/**
 * O que volta do aparelho. Nunca lança: o item que não dá para usar fica de
 * fora, e o carrinho sem item bom não volta. O carrinho de mais de
 * `HORAS_DE_VALIDADE` (ou com a hora no futuro além disso, o relógio do
 * aparelho mexido) não volta e diz que venceu.
 *
 * As marcas voltam dentro do carrinho, só quando valem (ajuste da revisão): o
 * carrinho só com `pedidoDaMesa` volta sem item, para a tela dizer onde o pedido
 * está e gravar de novo até mostrar o aviso.
 *
 * @param {unknown} guardado
 * @param {number} agora ms
 * @returns {{ carrinho: { guardadoEm: number, itens: object[], pedidoDaMesa?: true, lancandoNa?: string, levadoAoCaixa?: true } | null, vencido: boolean }}
 */
export function carrinhoDoGuardado(guardado, agora) {
  const nada = { carrinho: null, vencido: false };
  if (!Number.isFinite(guardado?.guardadoEm) || !Array.isArray(guardado.itens)) return nada;
  if (foraDaValidade(guardado.guardadoEm, agora)) return { carrinho: null, vencido: true };
  const itens = itensDoGuardado(guardado.itens);
  const daMesa = guardado.pedidoDaMesa === true;
  if (itens.length === 0 && !daMesa) return nada;
  const carrinho = { guardadoEm: guardado.guardadoEm, itens };
  if (daMesa) carrinho.pedidoDaMesa = true;
  return { carrinho: itens.length ? { ...carrinho, ...marcasDoLancamento(guardado) } : carrinho, vencido: false };
}

/**
 * O carrinho que a tela montou antes de saber de quem era, junto do que voltou
 * do aparelho. O mesmo item soma a quantidade, pela regra da transferência: com
 * outro preço ou outra observação é outra linha (rodada 343), e a que ainda está
 * sendo escrita conta. O resto entra depois. A hora é a da tela, a
 * mudança mais recente. As marcas do lançamento do que voltou ficam: a tela só
 * acrescentou item (ajuste da revisão da rodada 315). Não mexe nas entradas.
 *
 * @param {{ itens: object[], guardadoEm: number|null }} daTela
 * @param {{ itens: object[], guardadoEm: number|null, lancandoNa?: string, levadoAoCaixa?: true }} guardado
 * @returns {{ itens: object[], guardadoEm: number|null, lancandoNa?: string, levadoAoCaixa?: true }}
 */
export function juntarCarrinhos(daTela, guardado) {
  const tela = Array.isArray(daTela?.itens) ? comOsCamposFechados(daTela.itens) : [];
  const lidos = Array.isArray(guardado?.itens) ? guardado.itens : [];
  if (tela.length === 0) return guardado;
  if (lidos.length === 0) return daTela;
  const itens = [...lidos];
  for (const item of tela) {
    const j = itens.findIndex((i) => podeJuntarNaTransferencia(item, i));
    if (j >= 0) itens[j] = { ...itens[j], qty: itens[j].qty + item.qty };
    else itens.push(item);
  }
  return { ...marcasDoLancamento(guardado), itens, guardadoEm: daTela.guardadoEm ?? guardado.guardadoEm };
}

const SO_O_PEDIDO_DA_MESA =
  "Os itens do pedido da mesa não ficam guardados no celular: se ele ainda não foi lançado, toque em Ver pedido na aba Comandas.";
// Decisão do dono de 2026-12-26 ("Como o garçom desiste do pedido?", resposta "Aviso
// da volta oferece limpar"): como o "Revise e envie." das esperas. A frase inteira
// fica escrita num lugar só, porque o manual do celular a cita entre aspas.
const VOLTOU = "O pedido que você estava montando voltou. Confira e lance, ou limpe o carrinho.";
const CONFIRA_E_LANCE = "Confira e lance, ou limpe o carrinho.";
const CONFIRA_NA_COMANDA = "Confira se ele já está na comanda: se não estiver, lance; se estiver, limpe o carrinho.";
// Com outros itens, o "Ver pedido" é barrado pela rodada 320 (há um pedido no
// carrinho): primeiro lançar ou limpar o que voltou.
const DEPOIS_O_PEDIDO_DA_MESA = "Depois, se o pedido da mesa ainda não foi lançado, toque em Ver pedido na aba Comandas.";

/**
 * O aviso de quando o carrinho guardado volta para a tela, ou foi descartado
 * por ter passado da validade; null quando não há nada a dizer.
 *
 * Toda volta com item termina convidando a conferir e lançar, ou limpar
 * (decisão do dono, ajuste da revisão). O carrinho que pode já ter ido para
 * uma comanda (estava sendo lançado quando a página recarregou, ou foi levado
 * para a página do Wi-Fi do caixa) diz onde, e pede para conferir a comanda
 * antes. O que tinha itens do pedido da mesa diz que eles não voltam e o passo
 * completo até o pedido.
 *
 * @param {{ voltou: boolean, vencido: boolean, pedidoDaMesa?: boolean, lancandoNa?: string|null, levadoAoCaixa?: boolean } | null} volta
 * @returns {string|null}
 */
export function textoDoCarrinhoQueVoltou(volta) {
  if (!volta?.voltou) {
    if (volta?.vencido) return `O pedido que você estava montando tinha mais de ${HORAS_DE_VALIDADE} horas e foi descartado.`;
    return volta?.pedidoDaMesa ? SO_O_PEDIDO_DA_MESA : null;
  }
  const lancandoNa = comandaDoLancamento(volta.lancandoNa);
  const levado = volta.levadoAoCaixa === true;
  if (!volta.pedidoDaMesa && !lancandoNa && !levado) return VOLTOU;
  const partes = [volta.pedidoDaMesa
    ? "O pedido que você estava montando voltou, sem os itens do pedido da mesa, que não ficam guardados no celular."
    : "O pedido que você estava montando voltou."];
  if (lancandoNa) partes.push(`Ele estava sendo lançado ${naComanda(lancandoNa)} quando a página recarregou.`);
  if (levado) {
    partes.push(lancandoNa
      ? "Ele também foi levado para a página do Wi-Fi do caixa."
      : "Ele foi levado para a página do Wi-Fi do caixa e pode já ter sido lançado por lá.");
  }
  partes.push(lancandoNa || levado ? CONFIRA_NA_COMANDA : CONFIRA_E_LANCE);
  if (volta.pedidoDaMesa) partes.push(DEPOIS_O_PEDIDO_DA_MESA);
  return partes.join(" ");
}

/**
 * A linha fixa do lançamento e do carrinho quando ele pode já ter ido para uma
 * comanda (ajuste da revisão). O aviso da volta some em segundos, e o garçom pode
 * lançar depois; a marca fica no carrinho enquanto ele tiver algum item que pode já
 * ter ido (`marcasQueFicam`), e a linha com ela.
 *
 * @param {{ lancandoNa?: string|null, levadoAoCaixa?: boolean } | null} marca
 * @returns {string|null}
 */
export function avisoDoCarrinhoMarcado(marca) {
  const lancandoNa = comandaDoLancamento(marca?.lancandoNa);
  const levado = marca?.levadoAoCaixa === true;
  if (lancandoNa && levado) {
    return `Este pedido pode já estar ${naComanda(lancandoNa)}, ou ter sido lançado pela página do Wi-Fi do caixa. Confira antes de lançar.`;
  }
  if (lancandoNa) return `Este pedido pode já estar ${naComanda(lancandoNa)}. Confira antes de lançar.`;
  if (levado) return "Este pedido pode já ter sido lançado pela página do Wi-Fi do caixa. Confira na comanda antes de lançar.";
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
 * Ajuste da revisão: os itens do pedido da mesa não ficam guardados. A pergunta
 * fala só dos outros e acrescenta onde o pedido da mesa continua; só com ele no
 * carrinho, não promete guardar nada.
 *
 * @param {number} qtd quantos itens (unidades) estão no carrinho
 * @param {boolean} guardado se o celular guardou o carrinho
 * @param {number} [daMesa] quantas dessas unidades vieram do pedido da mesa
 * @returns {string}
 */
export function textoDeSairComCarrinho(qtd, guardado, daMesa = 0) {
  const outros = qtd - daMesa;
  if (outros <= 0) return PEDIDO_DA_MESA_FICA_NA_ABA;
  const um = outros === 1;
  const ele = daMesa > 0 ? plural(outros, "o outro item", "os outros itens") : plural(outros, "ele", "eles");
  const mesa = daMesa > 0 ? ` ${PEDIDO_DA_MESA_FICA_NA_ABA}` : "";
  if (!guardado) {
    return `Não deu para guardar neste celular: se você sair sem lançar, ${ele} ${um ? "pode se perder" : "podem se perder"}.${mesa}`;
  }
  return `Se você sair sem lançar, ${ele} ${um ? "fica guardado" : "ficam guardados"} neste celular só para você e ${um ? "volta" : "voltam"} quando você entrar de novo, por até ${HORAS_DE_VALIDADE} horas.${mesa}`;
}
