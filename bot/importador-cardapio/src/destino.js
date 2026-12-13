// Nome do arquivo depois de processado (P-16 da revisão de 2026-12): a data
// e a hora entram no nome, então um "cardapio.xlsx" de hoje não apaga o de
// ontem em processados/ ou erros/.

const dois = (n) => String(n).padStart(2, "0");

/**
 * @param {string} nome nome original, só o arquivo
 * @param {Date} [agora]
 * @returns {string}
 */
export function nomeDeDestino(nome, agora = new Date()) {
  const carimbo = `${agora.getFullYear()}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())} ${dois(agora.getHours())}-${dois(agora.getMinutes())}-${dois(agora.getSeconds())}`;
  const ponto = nome.lastIndexOf(".");
  if (ponto <= 0) return `${nome} ${carimbo}`;
  return `${nome.slice(0, ponto)} ${carimbo}${nome.slice(ponto)}`;
}
