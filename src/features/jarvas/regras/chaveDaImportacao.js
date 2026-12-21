// A chave de cada importação de cardápio pelo Jarvas (ajuste 1 da revisão da
// rodada 218). Gerada no aparelho quando a gravação é montada e mandada igual
// no "Tentar de novo": se a primeira chamada gravou e só a resposta se perdeu,
// o banco devolve a importação que já existe em vez de cadastrar tudo de novo
// (jarvas_importar_cardapio, 20270218).
//
// `crypto.randomUUID` só existe em contexto seguro (https ou localhost), e o
// PDV aberto pelo IP da rede local do restaurante não é. A reserva monta o
// uuid v4 com `crypto.getRandomValues`, e só sem Crypto nenhum usa
// Math.random: a chave não é segredo, só precisa não repetir.

/** @returns {string} uuid v4 */
export function novaChaveDeImportacao() {
  const c = typeof crypto !== "undefined" ? crypto : null;
  if (c?.randomUUID) return c.randomUUID();

  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);

  bytes[6] = (bytes[6] & 0x0f) | 0x40; // versão 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variante RFC 4122
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
