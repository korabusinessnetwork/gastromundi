import { normalizarTexto } from "@/features/importacao/regras/planilha";

/**
 * Confere o nome de uma forma de pagamento criada pelo estabelecimento, ao
 * criar ou ao renomear. Duas formas com o mesmo nome confundem o caixa e o
 * relatório; a comparação ignora acento e maiúscula, como as buscas.
 *
 * @param {string} bruto - o que foi digitado
 * @param {{id: string, label: string}[]} todos - todas as formas, do sistema e criadas
 * @param {string} [idAtual] - ao renomear, a forma que está sendo editada
 * @returns {{ nome: string, erro: string|null }}
 */
export function validarNomeMetodo(bruto, todos, idAtual) {
  const nome = String(bruto ?? "").trim().replace(/\s+/g, " ");
  if (!nome) return { nome, erro: "Digite o nome da forma de pagamento." };
  const alvo = normalizarTexto(nome);
  const repetido = (todos ?? []).some((m) => m.id !== idAtual && normalizarTexto(m.label) === alvo);
  if (repetido) return { nome, erro: "Já existe uma forma de pagamento com esse nome." };
  return { nome, erro: null };
}
