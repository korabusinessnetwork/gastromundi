// Onde a pilha de avisos do app começa, no alto da tela (rodada 348). No celular ela tem quase a largura toda, e no mesmo
// alto podem estar o pedido novo do delivery, o "lançar pelo Wi-Fi do caixa" e a frase do pedido da mesa que espera a
// pessoa ler. Nenhum deles fica por baixo dela, nem por cima: ela desce para depois do que estiver no caminho.

/** A distância entre a pilha e o aviso de que ela desce. */
export const FOLGA = 8;

/**
 * @typedef {{ top: number, bottom: number, left: number, right: number }} Caixa
 * @param {Caixa[]} meus os avisos da pilha
 * @param {Caixa[]} outros os outros avisos do alto que estão na tela
 * @returns {number} quantos pixels a pilha desce; zero é o lugar de sempre, que mora no CSS
 */
export function quantoAPilhaDesce(meus, outros) {
  const noCaminho = outros.filter((o) => o.bottom > o.top && meus.some((eu) => eu.right > o.left && eu.left < o.right));
  return Math.max(0, ...noCaminho.map((o) => Math.ceil(o.bottom + FOLGA)));
}
