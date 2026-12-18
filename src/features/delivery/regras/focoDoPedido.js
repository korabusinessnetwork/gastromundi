/**
 * O foco do pedido que o aviso de pedido novo (ou a notificação do sistema)
 * mandou abrir (revisão do delivery de 2026-12-18). A central guarda o último
 * foco enquanto o app estiver aberto, então quem o usa para mudar a tela
 * (destacar o cartão no computador, trocar o filtro do módulo do celular) só
 * pode agir logo depois do toque. Sem isso, o módulo aberto pelo Mais à noite
 * caía na etapa do pedido que alguém tocou de manhã.
 */

/** Por quanto tempo depois do toque o foco ainda muda a tela. */
export const FOCO_VALE_MS = 8000;

/**
 * O foco é do toque que acabou de acontecer? Pura (`agora` injetável).
 *
 * @param {{ em?: number }|null|undefined} foco
 * @param {number} [agora] milissegundos, como Date.now()
 * @returns {boolean}
 */
export function focoRecente(foco, agora = Date.now()) {
  const em = foco?.em;
  return typeof em === "number" && Number.isFinite(em) && agora - em <= FOCO_VALE_MS;
}
