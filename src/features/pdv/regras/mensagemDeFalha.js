// Frase que o caixa lê quando algo falha no PDV.
//
// Recusa de propósito (RAISE EXCEPTION do banco, código P0001, ou um Error que
// o próprio PDV montou em português) passa na íntegra: é ela que diz o que
// corrigir ("Comanda em uso por Ana"). Texto técnico (falha de rede, política
// de acesso, coluna inexistente, erro de JavaScript) vira o recado genérico,
// para o caixa nunca ler "Failed to fetch" ou "violates row-level security".

const PADROES_TECNICOS = [
  /failed to fetch/i, /networkerror/i, /load failed/i, /network request/i,
  /violates/i, /permission denied/i, /\bpolicy\b/i, /schema cache/i,
  /duplicate key/i, /null value/i, /syntax error/i, /\bjwt\b/i, /timeout/i,
  /does not exist/i, /\bundefined\b/i, /\bnull\b/i, /cannot read/i,
  /is not a function/i, /unexpected token/i, /\bPGRST/i, /\bfetch\b/i,
  /\berror\b/i, /\bfailed\b/i,
];

/**
 * @param {unknown} erro  Error, PostgrestError ou { message, code }
 * @param {string} recado frase genérica quando a mensagem não serve ao caixa
 * @returns {string} sempre uma frase em português, nunca vazia
 */
export function mensagemDeFalha(erro, recado) {
  const texto = typeof erro?.message === "string" ? erro.message.trim() : "";
  if (!texto) return recado;
  const codigo = erro?.code;
  if (codigo && codigo !== "P0001") return recado;
  if (PADROES_TECNICOS.some((padrao) => padrao.test(texto))) return recado;
  return texto;
}
