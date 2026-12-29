// Um uuid v4 em qualquer navegador (ajuste da revisão de segurança da rodada 336).
//
// `crypto.randomUUID` só existe em contexto seguro (https ou localhost), e o Safari do
// iPhone só ganhou a função na 15.4. O PDV aberto pelo IP da rede local do restaurante
// não é contexto seguro: chamar a função ali derruba a tela que a chama no desenho. A
// reserva monta o uuid v4 com `crypto.getRandomValues`, que existe fora do contexto
// seguro, e só sem Crypto nenhum usa Math.random (navegador em que, de qualquer forma,
// não há segredo a guardar). Antes, esta mesma função morava repetida em
// deliveryDispositivo.js e em chaveDaImportacao.js.

/** @returns {string} uuid v4 */
export function novoUuid() {
  const c = typeof crypto !== "undefined" ? crypto : null;
  if (typeof c?.randomUUID === "function") return c.randomUUID();

  const bytes = new Uint8Array(16);
  if (typeof c?.getRandomValues === "function") c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);

  bytes[6] = (bytes[6] & 0x0f) | 0x40; // versão 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variante RFC 4122
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
