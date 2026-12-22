// Quando dois cadastros de fornecedor são o mesmo (rodada 236, ajuste 1).

// O CNPJ pode ter letras desde 2026: só a pontuação sai.
const soCodigo = (cnpj) => String(cnpj ?? "").replace(/[^0-9a-z]/gi, "").toUpperCase();
const nomeLimpo = (nome) => String(nome ?? "").trim().toLowerCase();

export const mesmoNome = (a, b) => nomeLimpo(a) === nomeLimpo(b);

/**
 * Com CNPJ nos dois, manda o CNPJ: matriz e filial têm o mesmo nome. Faltando
 * em um deles, manda o nome.
 *
 * @param {{nome?: string, cnpj?: string|null}|null} a
 * @param {{nome?: string, cnpj?: string|null}|null} b
 * @returns {boolean}
 */
export function mesmoFornecedor(a, b) {
  const [cnpjA, cnpjB] = [soCodigo(a?.cnpj), soCodigo(b?.cnpj)];
  if (cnpjA && cnpjB) return cnpjA === cnpjB;
  return nomeLimpo(a?.nome) !== "" && mesmoNome(a?.nome, b?.nome);
}
