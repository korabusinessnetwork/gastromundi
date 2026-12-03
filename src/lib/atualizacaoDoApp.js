/**
 * Atualização do app sem recarregar no meio do trabalho.
 *
 * Antes o service worker era "autoUpdate": chegou versão nova, a página
 * recarregava na hora, mesmo com alguém enviando o certificado digital ou
 * lançando uma comanda. O envio morria calado (relato do dono, 2026-12-03).
 *
 * Agora: versão nova chega com a aba escondida, entra sozinha (ninguém está
 * vendo). Chega com a aba na frente, aparece o aviso "Versão nova do sistema
 * pronta" com o botão Atualizar, e nada recarrega sem a pessoa tocar.
 */

let atualizar = null;
let haVersaoNova = false;
const ouvintes = new Set();

/**
 * Chamado pelo registro do service worker quando há versão nova esperando.
 *
 * @param {(recarregar?: boolean) => unknown} aplicar  o updateSW do vite-plugin-pwa
 * @param {{doc?: Document}} [opcoes]
 */
export function versaoNovaPronta(aplicar, { doc = globalThis.document } = {}) {
  atualizar = aplicar;
  if (doc?.visibilityState === "hidden") {
    aplicar(true);
    return "aplicada";
  }
  haVersaoNova = true;
  for (const fn of ouvintes) fn(true);
  return "avisada";
}

/** A tela pede para atualizar agora (botão do aviso). */
export function atualizarAgora() {
  if (atualizar) atualizar(true);
}

/** A tela escuta: `fn(true)` quando houver versão nova. Devolve o cancelamento. */
export function aoHaverVersaoNova(fn) {
  ouvintes.add(fn);
  if (haVersaoNova) fn(true);
  return () => ouvintes.delete(fn);
}

/** Só para teste. */
export function _zerar() {
  atualizar = null;
  haVersaoNova = false;
  ouvintes.clear();
}
