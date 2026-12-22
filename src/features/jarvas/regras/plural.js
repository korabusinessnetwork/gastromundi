// Plural e números por extenso nas respostas prontas do Jarvas (rodada 217).
// A resposta nunca escreve "item(ns)": 1 item, 3 itens.

const QUANTIDADE = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

/** Número de unidades na tela: "1.532", "2,5". Lixo vira 0. */
export function formatarQuantidade(valor) {
  const n = Number(valor);
  return QUANTIDADE.format(Number.isFinite(n) ? n : 0);
}

/**
 * "1 item", "3 itens", "1.532 vendas".
 * @param {number} quantidade
 * @param {string} singular
 * @param {string} plural
 */
export function plural(quantidade, singular, plural) {
  const n = Number(quantidade);
  const q = Number.isFinite(n) ? n : 0;
  return `${formatarQuantidade(q)} ${Math.abs(q) === 1 ? singular : plural}`;
}

/** ["Pix", "Crédito", "Dinheiro"] vira "Pix, Crédito e Dinheiro". */
export function listaEmFrase(itens) {
  const lista = (Array.isArray(itens) ? itens : []).filter((x) => typeof x === "string" && x);
  if (lista.length <= 1) return lista[0] ?? "";
  return `${lista.slice(0, -1).join(", ")} e ${lista.at(-1)}`;
}
