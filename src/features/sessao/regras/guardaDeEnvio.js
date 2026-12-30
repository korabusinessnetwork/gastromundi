/**
 * A guarda de envio do computador (rodada 334, TD086, resíduo da rodada 293).
 *
 * Só a tela de vender sabia que um lançamento estava correndo. Com o caixa
 * fechado ou a tela conectando ao caixa no meio dele, ou a pessoa em outra tela,
 * o Sair saía na hora e o lançamento gravava depois; sem internet, o pedido
 * ficava na fila do computador até alguém entrar nele. O layout agora sabe dos
 * lançamentos em curso (a Frente de Caixa avisa ao começar e ao terminar) e
 * segura o Sair e a troca de tela pelo menu com as frases abaixo, as do Voltar da
 * rodada 293 com o que a pessoa pediu no fim.
 *
 * Sem internet, o pedido que foi para a fila deste computador só sobe com alguém
 * no sistema (rodada 281). O Sair com pedido por enviar pergunta antes, com o
 * caminho dessa regra: continuar no sistema até a internet voltar.
 */

import {
  pendenciasDaSessao, opEsperaQuemGrava, MOTIVO_ESPERA_MENSALIDADE, MOTIVO_ESPERA_LOGIN,
} from "@/features/caixa/regras/esperaDaFila";
import { esperaOCaixa } from "@/features/comandas/regras/comandasDaFila";

export const ESPERE_PARA_SAIR = "O pedido está sendo lançado. Espere terminar para sair.";
export const ESPERE_PARA_TROCAR_DE_TELA = "O pedido está sendo lançado. Espere terminar para trocar de tela.";

/** O título da pergunta do Sair com pedido guardado neste computador. */
export const PERGUNTA_DA_FILA = "Sair com pedidos guardados?";
/**
 * O que a pergunta explica. Sem número: a conta da fila é de operações, e não do
 * que a pessoa fez (rodada 293, g19). Termina na instrução do aviso fixo do
 * pedido guardado (`textoDeGuardadosSemInternet`, rodada 281).
 *
 * Não afirma "sem internet" (segundo ajuste da revisão): a pergunta também
 * aparece com o link de volta, quando um lançamento seguinte já gravou no banco e
 * o pedido de antes ainda espera a passada do reenvio. A frase vale nos dois.
 */
export const EXPLICACAO_DA_FILA = "Há pedidos guardados neste computador que ainda não foram lançados. "
  + "Eles são enviados assim que a internet responder, com alguém no sistema neste computador. Continue no sistema até lá.";

/**
 * Os pedidos guardados que continuar no sistema faria subir: a fila do
 * estabelecimento da sessão, sem o que está guardado (`pendenciasDaSessao`, a
 * conta do indicador de internet), sem a nota fiscal e sem o que espera outra
 * coisa.
 *
 * - A nota fiscal (`emitir_nfce`) não é pedido, e a que insiste na fila (o
 *   certificado faltando) fica lá com internet: contá-la mantinha a pergunta "Sem
 *   internet" com a internet de volta (ajuste da revisão, B-3 e A-2). Fica de fora
 *   como no `telaPorSubir` da `CoordenacaoDaCarga`.
 * - O que espera a mensalidade, alguém deste estabelecimento entrar de novo, ou
 *   alguém do caixa entrar (`esperaDaFila`, a mesma regra de `resumoDaEspera`) não
 *   sobe com a pessoa no sistema. Nem a comanda que o banco recusou ao garçom (rodada
 *   342), que `pendenciasDaSessao` conta para o indicador poder dizer que ela espera.
 *
 * @param {any[]} ops a fila deste computador
 * @param {{ tenant?: string|null, cargo?: string|null, esperaDaFila?: { motivo?: string|null }|null }} sessao
 * @returns {number}
 */
export function pedidosPorEnviar(ops, { tenant = null, cargo = null, esperaDaFila = null } = {}) {
  if (!Array.isArray(ops)) return 0;
  const motivo = esperaDaFila?.motivo;
  if (motivo === MOTIVO_ESPERA_MENSALIDADE || motivo === MOTIVO_ESPERA_LOGIN) return 0;
  const pedidos = ops.filter((op) => op?.tipo !== "emitir_nfce" && !esperaOCaixa(op) && !opEsperaQuemGrava(op, ops, cargo));
  return pendenciasDaSessao(pedidos, tenant);
}

/**
 * Se o Sair pergunta pela fila antes de sair. Só com pedido por enviar e sem
 * internet: o navegador sem rede, o computador que abriu sem alcançar o banco, ou
 * um lançamento daqui que foi para a fila (o link do provedor caído, com o
 * navegador dizendo que há internet), até a fila subir. Com internet, a fila já
 * está sendo enviada.
 *
 * @param {{ redeOnline?: boolean, abriuSemInternet?: boolean, foiParaAFila?: boolean, porEnviar?: number }} estado
 * @returns {boolean}
 */
export function filaSeguraASaida({ redeOnline, abriuSemInternet, foiParaAFila, porEnviar = 0 } = {}) {
  if (!(Number(porEnviar) > 0)) return false;
  return redeOnline === false || Boolean(abriuSemInternet) || Boolean(foiParaAFila);
}
