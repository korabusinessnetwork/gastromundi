// Identificador deste aparelho (D-16), guardado no navegador. Serve para a
// trava de comanda saber que é a mesma pessoa, mas em OUTRO aparelho. Não é
// segredo nem identifica ninguém: é um sorteio local.

const CHAVE = "kora.aparelho.id";
const FORMATO = /^[a-z0-9]{12}$/;

let emMemoria = null;

function sortear() {
  const bytes = new Uint8Array(9);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => (b % 36).toString(36)).join("").padEnd(12, "0").slice(0, 12);
}

/** @returns {string} 12 caracteres [a-z0-9], o mesmo enquanto o navegador guardar */
export function idDoAparelho() {
  try {
    const guardado = localStorage.getItem(CHAVE);
    if (guardado && FORMATO.test(guardado)) return guardado;
    const novo = sortear();
    localStorage.setItem(CHAVE, novo);
    return novo;
  } catch {
    // Sem storage (aba privada): vale enquanto a página estiver aberta.
    emMemoria = emMemoria ?? sortear();
    return emMemoria;
  }
}
