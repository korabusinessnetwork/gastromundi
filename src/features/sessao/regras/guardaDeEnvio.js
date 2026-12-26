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

export const ESPERE_PARA_SAIR = "O pedido está sendo lançado. Espere terminar para sair.";
export const ESPERE_PARA_TROCAR_DE_TELA = "O pedido está sendo lançado. Espere terminar para trocar de tela.";

/** O título da pergunta do Sair com pedido guardado neste computador. */
export const PERGUNTA_DA_FILA = "Sair com pedidos guardados?";
/**
 * O que a pergunta explica. Sem número: a conta da fila é de operações, e não do
 * que a pessoa fez (rodada 293, g19). Termina na instrução do aviso fixo do
 * pedido guardado (`textoDeGuardadosSemInternet`, rodada 281).
 */
export const EXPLICACAO_DA_FILA = "Sem internet, há pedidos guardados neste computador que ainda não foram lançados. "
  + "Eles só são enviados quando a internet voltar, com alguém no sistema neste computador. Continue no sistema até lá.";

/**
 * O que a sessão tem para enviar: o da fila do estabelecimento dela, menos o que
 * espera outra coisa (a mensalidade, ou alguém do caixa entrar). É a mesma conta
 * do indicador de internet (`CoordenacaoDaCarga`): a pergunta aparece quando ele
 * diz "Sem internet, há pedidos guardados para enviar".
 *
 * @param {{ pendenciasDaSessao?: number, esperaDaFila?: { quantidade?: number }|null }} fila
 * @returns {number}
 */
export function pedidosPorEnviar({ pendenciasDaSessao = 0, esperaDaFila = null } = {}) {
  return Math.max(0, (Number(pendenciasDaSessao) || 0) - (Number(esperaDaFila?.quantidade) || 0));
}

/**
 * Se o Sair pergunta pela fila antes de sair. Só com pedido por enviar e sem
 * internet: o navegador sem rede, o computador que abriu sem alcançar o banco, ou
 * um lançamento daqui que foi para a fila (o link do provedor caído, com o
 * navegador dizendo que há internet). Com internet, a fila já está sendo enviada.
 * O que espera outra coisa não segura: continuar no sistema não o faria subir.
 *
 * @param {{ redeOnline?: boolean, abriuSemInternet?: boolean, foiParaAFila?: boolean,
 *   pendenciasDaSessao?: number, esperaDaFila?: { quantidade?: number }|null }} estado
 * @returns {boolean}
 */
export function filaSeguraASaida({ redeOnline, abriuSemInternet, foiParaAFila, pendenciasDaSessao, esperaDaFila } = {}) {
  if (pedidosPorEnviar({ pendenciasDaSessao, esperaDaFila }) === 0) return false;
  return redeOnline === false || Boolean(abriuSemInternet) || Boolean(foiParaAFila);
}
