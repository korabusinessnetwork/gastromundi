// A espera do celular que voltou porque a comanda fechou em outro aparelho (rodada 348, ajuste 3 da revisão). O número é do
// cartão de papel, e pode já ser de outro cliente: ela sai do envio em lote até a pessoa dizer o que fazer, pôr na comanda,
// trocar a comanda ou tirar da lista. A marca `comandaFechada` vai para o aparelho com ela. De quem a comanda é agora
// (`aberta`) não vai: depois de recarregar, o primeiro toque confere outra vez.
import { deQuemE } from "@/features/comandas/regras/deQuemEAComanda";
import { COMANDA_FECHADA, textoDaComandaFechada } from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { adicionarEspera, removerEspera } from "@/features/comandas/regras/pedidosEmEspera";
import { carimbarEspera } from "@/features/comandas/regras/esperasGuardadas";
import { rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";

/** Se ela vai no "Enviar todos". */
export const vaiNoLote = (espera) => !espera.comandaFechada;

/** @returns {object[]} a lista com `mudanca` só na espera parada desta comanda */
export const mudarParada = (lista, comanda, mudanca) => lista.map((e) => (e.comanda === comanda && e.comandaFechada ? { ...e, ...mudanca } : e));

/**
 * O que a falha de um envio deixa na espera, além da frase.
 *
 * @param {{ code?: string, aberta?: object }} erro o do provedor
 */
export const marcaDaFalha = (erro) => (erro?.code === COMANDA_FECHADA ? { comandaFechada: true, aberta: erro.aberta ?? null } : {});

/** A frase da linha: a do envio, ou a de sempre quando ela voltou do aparelho. */
export const fraseDaParada = ({ comanda, erro }) => erro ?? textoDaComandaFechada(comanda);

/** O que o botão faz, com a comanda e de quem ela é: um toque só, depois de lido. */
export function textoDePorNaComanda({ comanda, aberta }) {
  const qual = rotuloNaFrase(comanda);
  if (aberta === undefined) return `Ver a ${qual} agora`;
  return aberta ? `Pôr na ${qual}${aberta.curto ? `, ${aberta.curto}` : ""}` : `Abrir a ${qual} de novo`;
}

export const semSaberDeQuemE = (comanda) =>
  `Sem internet, não dá para saber de quem é a ${rotuloNaFrase(comanda)} agora. Quando ela voltar, toque de novo, ou troque a comanda.`;
/** Outro pedido estava a caminho do banco quando chegou a vez dela. */
export const NAO_FOI_AGORA = "Este pedido ainda não foi lançado. Toque de novo.";
export const JA_HA_UMA_PARADA = (comanda) =>
  `Já há um pedido da ${rotuloNaFrase(comanda)} parado na lista de espera. Resolva ele antes, para os dois não se misturarem.`;

/**
 * O que a troca vai fazer, embaixo do número digitado. A mesa é a que a comanda vai ter: se já há uma espera para ela, as duas
 * viram uma, e quem diz a mesa é a junção (`trocarAComanda`), que fica com a da que já estava lá.
 *
 * @param {string} de a comanda da espera
 * @param {string} para o número digitado
 * @param {object[]} esperas
 * @param {object|null|undefined} aberta a comanda aberta com esse número, se a tela a conhece
 * @returns {{ pode: boolean, texto: string }}
 */
export function situacaoDaTroca(de, para, esperas, aberta) {
  if (!para || para === de) return { pode: false, texto: "Digite o número de outra comanda." };
  if (esperas.some((e) => e.comanda === para && e.comandaFechada)) return { pode: false, texto: JA_HA_UMA_PARADA(para) };
  const qual = rotuloNaFrase(para);
  const juntas = esperas.some((e) => e.comanda === para);
  if (aberta) return { pode: true, texto: `A ${qual} está aberta: ${deQuemE(aberta)}.${juntas ? " Já há um pedido em espera para ela, e os dois vão juntos." : ""}` };
  const { mesa: escrita, daComanda } = trocarAComanda(esperas, de, para, 0).find((e) => e.comanda === para) ?? {};
  const mesa = escrita || daComanda?.mesa;
  const abre = `vai ser aberta, ${mesa ? `na mesa ${mesa}.` : "sem mesa. Para pôr a mesa, abra a comanda depois e toque em “Informar mesa”."}`;
  return { pode: true, texto: juntas ? `Já há um pedido em espera para a ${qual}, e os dois vão juntos. Ela ${abre}` : `A ${qual} ${abre}` };
}

/**
 * Passa a espera para outra comanda, com os itens, as observações, as escolhas, e a mesa e o nome que a pessoa escreveu para
 * ela. Ela volta para o envio em lote. Se a outra já tem uma espera, as duas viram uma, como no "Deixar em espera".
 *
 * O que era da comanda de antes (`daComanda`, rodada 347) fica com ela: quem troca pode ter errado o número, e a mesa e o nome
 * de outro cliente iriam para a conta deste, sem ninguém ver (terceiro ajuste da revisão).
 *
 * @param {object[]} lista
 * @param {string} de
 * @param {string} para
 * @param {number} agora ms
 * @param {{ podeSomarEm?: (item: object) => boolean }} [regra] de `adicionarEspera`
 */
export function trocarAComanda(lista, de, para, agora, regra) {
  const espera = lista.find((e) => e.comanda === de);
  if (!espera || de === para) return lista;
  const { erro: _erro, comandaFechada: _parada, aberta: _aberta, daComanda: _dela, guardadaEm = 0, ...resto } = espera;
  // A hora é a da última mudança, e muda com ela: é a versão da espera.
  return carimbarEspera(adicionarEspera(removerEspera(lista, de), { ...resto, comanda: para }, regra), para, Math.max(agora, guardadaEm + 1));
}
