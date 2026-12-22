// Quando dois cadastros de fornecedor são o mesmo (rodada 236, ajuste 1).

/**
 * O CNPJ (que pode ter letras desde 2026, menos nos dois últimos) ou o CPF sem
 * pontuação, ou "" quando o que está escrito não é um. O campo é livre: quem
 * não tem escreve "isento", "não tem" ou só zeros, e isso não identifica ninguém.
 * Quem anota junto ("11.222.333/0001-81 (matriz)") continua tendo CNPJ.
 */
function documento(texto) {
  const escrito = String(texto ?? "").toUpperCase();
  const inteiro = escrito.replace(/[^0-9A-Z]/g, "");
  const anotado = escrito.match(/(?<![0-9A-Z])(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}|\d{3}\.?\d{3}\.?\d{3}-?\d{2})(?![0-9A-Z])/)?.[0].replace(/\D/g, "");
  const codigo = anotado ?? (/^(\d{11}|[0-9A-Z]{12}\d{2})$/.test(inteiro) ? inteiro : "");
  return soRepete(codigo) ? "" : codigo;
}
const soRepete = (codigo) => /^(.)\1*$/.test(codigo);
/** Campo sem número nenhum que identifique alguém: só ele recebe o CNPJ da nota. */
const semNumero = (texto) => {
  const digitos = String(texto ?? "").replace(/\D/g, "");
  return digitos === "" || soRepete(digitos);
};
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
  if (doNovo && semNumero(atual.cnpj)) completo.cnpj = novo.cnpj;
  return { atual, completo };
}
