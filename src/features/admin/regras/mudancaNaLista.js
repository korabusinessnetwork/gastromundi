// Uma mudança só (incluir, editar ou excluir um item) sobre a lista que está no
// banco agora (rodada 236). As listas da Área Admin são gravadas inteiras, e
// gravar a cópia da tela apagava o que outro aparelho tinha feito nela.

const comChavesEmOrdem = (valor) => {
  if (Array.isArray(valor)) return valor.map(comChavesEmOrdem);
  if (!valor || typeof valor !== "object") return valor;
  return Object.fromEntries(Object.keys(valor).sort().map((k) => [k, comChavesEmOrdem(valor[k])]));
};

/** O mesmo item para o banco: o `jsonb` não guarda a ordem dos campos nem campo sem valor. */
export const mesmoItem = (a, b) => JSON.stringify(comChavesEmOrdem(a)) === JSON.stringify(comChavesEmOrdem(b));

const porDataMaisRecente = (a, b) => new Date(b.data) - new Date(a.data);

/** A ordem gravada de cada lista; quem não está aqui fica na ordem em que entrou. */
const ORDEM = { compras: porDataMaisRecente };

/**
 * @param {string} chave - a lista (uma das chaves de `config`)
 * @param {object[]} lista - como está no banco agora
 * @param {object} mudanca
 * @param {object|null} mudanca.antes - o item como a tela o mostrava; `null` ao incluir
 * @param {object|null} mudanca.depois - o item como deve ficar; `null` ao excluir
 * @param {object[]} [mudanca.tentativas] - versões que ESTA tela já mandou e não soube se
 *   chegaram. Encontrar uma delas no banco não é mudança de outro aparelho.
 * @param {(lista: object[], novo: object) => {atual: object, completo: object}|null} [mudanca.reconhecer] -
 *   ao incluir, quando o mesmo cadastro pode já estar no banco com outro `id`: o que a regra
 *   achar não entra de novo, e só ganha o que faltava nele
 * @returns {{lista: object[], mudou: boolean, conflito: "mudou"|"excluido"|null, existente?: object}}
 *   com conflito, a lista volta como está no banco e nada deve ser gravado
 */
export function mudarItemNaLista(chave, lista, { antes, depois, tentativas = [], reconhecer }) {
  const alvo = antes ?? depois;
  // Os três cadastros nascem com `id`. Item antigo sem ele é achado pelo
  // conteúdo: todos os sem `id` pareceriam o mesmo.
  const atual = lista.find((i) => (alvo.id ? i?.id === alvo.id : mesmoItem(i, alvo)));
  const parado = (conflito = null) => ({ lista, mudou: false, conflito });

  const achado = !antes && reconhecer ? reconhecer(lista, depois) : null;
  if (achado) {
    const { atual: existente, completo } = achado;
    if (mesmoItem(existente, completo)) return { ...parado(), existente };
    return { lista: lista.map((i) => (i === existente ? completo : i)), mudou: true, conflito: null, existente: completo };
  }

  if (!atual) {
    if (antes && !antes.id) return parado("mudou");
    if (antes) return parado(depois ? "excluido" : null);
  } else {
    if (depois && mesmoItem(atual, depois)) return parado();
    if (![antes, ...tentativas].some((v) => v && mesmoItem(atual, v))) return parado("mudou");
  }

  let nova;
  if (!atual) nova = [...lista, depois];
  else if (depois) nova = lista.map((i) => (i === atual ? depois : i));
  else nova = lista.filter((i) => i !== atual);
  return { lista: ORDEM[chave] ? nova.sort(ORDEM[chave]) : nova, mudou: true, conflito: null };
}
