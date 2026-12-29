// ──────────────────────────────────────────────────────────────────
// Cabeçalhos de segurança e de cache para a Cloudflare, a partir do vercel.json
//
// A Vercel lê os cabeçalhos do `vercel.json`; a Cloudflare (Workers com
// arquivos estáticos) lê um arquivo `_headers` na pasta publicada. Para não
// existirem duas cópias da política de segurança (CSP, HSTS, frame DENY) que
// um dia divergem, o `_headers` é GERADO do `vercel.json` na hora do build da
// Cloudflare (scripts/cloudflare/build.sh). O `vercel.json` continua sendo a
// fonte única.
//
// Só converte os padrões de caminho que o vercel.json usa hoje: caminho
// literal (`/index.html`) e "tudo abaixo de" (`/(.*)`, `/assets/(.*)`). Padrão
// diferente faz o build falhar, em vez de publicar um cabeçalho que não casa
// com nada e deixar o site sem a proteção sem ninguém perceber.
// ──────────────────────────────────────────────────────────────────

// Limites do arquivo `_headers` na Cloudflare (documentação de Workers,
// "Headers"): até 100 regras e 2.000 caracteres por linha.
export const LIMITE_REGRAS = 100;
export const LIMITE_LINHA = 2000;

/**
 * Converte o `source` de uma regra do vercel.json para o padrão do `_headers`.
 * @param {string} source - ex.: "/(.*)", "/assets/(.*)", "/index.html"
 * @returns {string} ex.: "/*", "/assets/*", "/index.html"
 */
export function caminhoParaCloudflare(source) {
  const caminho = String(source ?? "");
  if (!caminho.startsWith("/")) {
    throw new Error(`Caminho do vercel.json sem barra inicial: "${caminho}"`);
  }
  // "(.*)" só no fim do caminho vira o curinga "*" da Cloudflare.
  const convertido = caminho.endsWith("(.*)") ? caminho.slice(0, -4) + "*" : caminho;
  // Sobrou expressão regular ou parâmetro nomeado: não há tradução segura.
  if (/[()[\]{}?+|\\:]/.test(convertido) || convertido.slice(0, -1).includes("*")) {
    throw new Error(`Padrão do vercel.json sem tradução para a Cloudflare: "${caminho}"`);
  }
  return convertido;
}

/**
 * Monta o conteúdo do arquivo `_headers` a partir do objeto do vercel.json.
 * @param {{ headers?: Array<{ source: string, headers: Array<{ key: string, value: string }> }> }} vercel
 * @returns {string} texto do `_headers`
 */
export function gerarCabecalhosCloudflare(vercel) {
  const regras = Array.isArray(vercel?.headers) ? vercel.headers : [];
  if (regras.length === 0) {
    throw new Error("O vercel.json não tem cabeçalhos: nada para levar para a Cloudflare.");
  }
  if (regras.length > LIMITE_REGRAS) {
    throw new Error(`São ${regras.length} regras; a Cloudflare aceita até ${LIMITE_REGRAS}.`);
  }

  const blocos = regras.map((regra) => {
    const linhas = [caminhoParaCloudflare(regra.source)];
    for (const { key, value } of regra.headers ?? []) {
      if (!key || value == null || /[\r\n]/.test(String(value))) {
        throw new Error(`Cabeçalho inválido em "${regra.source}": "${key}"`);
      }
      const linha = `  ${key}: ${value}`;
      if (linha.length > LIMITE_LINHA) {
        throw new Error(`O cabeçalho ${key} passa de ${LIMITE_LINHA} caracteres, o limite da Cloudflare.`);
      }
      linhas.push(linha);
    }
    return linhas.join("\n");
  });

  return blocos.join("\n\n") + "\n";
}
