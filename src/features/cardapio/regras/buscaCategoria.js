import { normalizarTexto } from "@/features/importacao/regras/planilha";

/**
 * A lista de categorias do cadastro de produto, filtrada pelo que foi digitado.
 * Sem diferença de acento, maiúscula ou espaço, como todas as buscas do
 * sistema. O que começa com o termo vem antes do que só o contém.
 *
 * `criar` é o texto digitado, limpo, quando ele não é nenhuma categoria que já
 * existe: é o que a tela oferece criar. Escrito de outro jeito ("cafes" para
 * "Cafés") conta como existente, para não nascer categoria repetida.
 *
 * @param {string[]} categorias
 * @param {string} termo
 * @returns {{ lista: string[], criar: string|null }}
 */
export function filtrarCategorias(categorias, termo) {
  const limpo = String(termo ?? "").trim().replace(/\s+/g, " ");
  if (!limpo) return { lista: categorias, criar: null };
  const t = normalizarTexto(limpo);
  const comeca = [];
  const contem = [];
  for (const cat of categorias) {
    const n = normalizarTexto(cat);
    if (n.startsWith(t)) comeca.push(cat);
    else if (n.includes(t)) contem.push(cat);
  }
  const existe = categorias.some((cat) => normalizarTexto(cat) === t);
  return { lista: [...comeca, ...contem], criar: existe ? null : limpo };
}
