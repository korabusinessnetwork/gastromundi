// Uma aba por vez (rodada 0.4 da revisão de 2026-12, D-04).
//
// Com duas abas do sistema abertas no mesmo computador, as duas drenavam a
// mesma fila ao mesmo tempo e reenviavam a mesma operação duas vezes. A trava
// do navegador (Web Locks) deixa uma aba drenar; a outra pula a vez e tenta na
// próxima rodada. Onde o navegador não tem a trava, executa direto, como antes.

const locksDoNavegador = () => (typeof navigator !== "undefined" && navigator?.locks?.request ? navigator.locks : null);

/**
 * @param {string} nome
 * @param {() => Promise<void>} tarefa
 * @param {{request: Function}|null} [locks]
 * @returns {Promise<boolean>} true se executou, false se outra aba estava com a trava
 */
export async function comTravaEntreAbas(nome, tarefa, locks = locksDoNavegador()) {
  if (!locks) {
    await tarefa();
    return true;
  }
  return locks.request(`kora:${nome}`, { ifAvailable: true }, async (trava) => {
    if (!trava) return false;
    await tarefa();
    return true;
  });
}
