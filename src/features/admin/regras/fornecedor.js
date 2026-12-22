// Quando dois cadastros de fornecedor são o mesmo (rodada 236, ajuste 1).

/**
 * O CNPJ (que pode ter letras desde 2026, menos nos dois últimos) ou o CPF sem
 * pontuação, ou "" quando o que está escrito não é um. O campo é livre: quem
 * não tem escreve "isento", "não tem" ou só zeros, e isso não identifica ninguém.
 */
function documento(texto) {
  const codigo = String(texto ?? "").replace(/[^0-9a-z]/gi, "").toUpperCase();
  const temForma = /^(\d{11}|[0-9A-Z]{12}\d{2})$/.test(codigo);
  return temForma && !/^(.)\1+$/.test(codigo) ? codigo : "";
}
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
  const [docA, docB] = [documento(a?.cnpj), documento(b?.cnpj)];
  if (docA && docB) return docA === docB;
  return nomeLimpo(a?.nome) !== "" && mesmoNome(a?.nome, b?.nome);
}

/**
 * O fornecedor da nota que já está cadastrado, e como ele fica com o que
 * faltava nele: o CNPJ, quando só a nota traz um, e o `id` do cadastro antigo
 * que não tem, porque é pelo `id` que a nota escolhe o fornecedor.
 *
 * @param {object[]} lista - como está no banco
 * @param {object} novo
 * @returns {{atual: object, completo: object}|null} `null` quando é fornecedor novo
 */
export function reconhecerFornecedor(lista, novo) {
  const doNovo = documento(novo.cnpj);
  // O mesmo CNPJ primeiro: um de mesmo nome e sem CNPJ pode vir antes na lista.
  const atual = lista.find((f) => doNovo && documento(f?.cnpj) === doNovo) ?? lista.find((f) => mesmoFornecedor(f, novo));
  if (!atual) return null;
  const completo = { ...atual, id: atual.id || novo.id };
  if (doNovo && !documento(atual.cnpj)) completo.cnpj = novo.cnpj;
  return { atual, completo };
}
