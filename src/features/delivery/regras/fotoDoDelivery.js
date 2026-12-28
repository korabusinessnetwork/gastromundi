// ──────────────────────────────────────────────────────────────────
// Endereço de foto que pode ir para o `src` de uma imagem no delivery.
//
// A prévia da foto escolhida no computador (URL.createObjectURL) e a foto
// já salva (o link público do bucket) vão direto para o `src`. Sem conferir,
// qualquer texto vindo da tela ou do banco iria junto, inclusive um endereço
// `javascript:` ou com aspas e sinais de HTML (alerta do CodeQL "DOM text
// reinterpreted as HTML", PR #286). Daqui só sai endereço de imagem que o
// navegador não executa:
//   - `blob:`, a prévia local que o próprio navegador criou;
//   - `https://` e `http://`, a foto salva (http só aparece no banco local de
//     desenvolvimento).
// Qualquer outra coisa vira "" e a tela mostra o quadro de "sem foto".
// ──────────────────────────────────────────────────────────────────

const FOTO_SALVA = /^https?:\/\/[^/]/i;
const PREVIA_LOCAL = /^blob:/i;
// Espaço, aspas, sinais de HTML e barra invertida não existem num endereço
// que o bucket ou o navegador geram; com eles, o texto não é usado.
const FORA_DO_ENDERECO = /[\s<>"'`\\]/;

function limpo(url) {
  if (typeof url !== "string") return "";
  const t = url.trim();
  if (!t || FORA_DO_ENDERECO.test(t)) return "";
  return t;
}

/**
 * O que pode ir para o `src` da imagem: a prévia local ou a foto salva.
 * @param {unknown} url
 * @returns {string} o endereço, ou "" quando ele não é de imagem segura
 */
export function srcDaFoto(url) {
  const t = limpo(url);
  if (!t) return "";
  if (!PREVIA_LOCAL.test(t) && !FOTO_SALVA.test(t)) return "";
  return t;
}

/**
 * O que pode ser gravado como foto no banco: só a foto salva no bucket
 * (http ou https). A prévia `blob:` só vale na aba que a criou.
 * @param {unknown} url
 * @returns {string|null}
 */
export function fotoParaGravar(url) {
  const t = limpo(url);
  if (!t || !FOTO_SALVA.test(t)) return null;
  return t;
}
