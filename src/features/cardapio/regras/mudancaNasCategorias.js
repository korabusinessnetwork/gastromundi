// Uma categoria só (criar, renomear ou excluir) sobre a lista que está no banco
// agora (rodada 254). As categorias do estabelecimento são gravadas numa lista
// inteira, e gravar a cópia da tela apagava as que outro aparelho tinha criado.

/**
 * @param {string[]} lista - como está no banco agora
 * @param {object} mudanca
 * @param {string} [mudanca.antes] - o nome atual; sem ele, é categoria nova
 * @param {string} [mudanca.depois] - o nome que passa a valer; sem ele, a categoria sai
 * @param {boolean} [mudanca.naTela] - se a lista que a tela carregou tinha `antes`. Uma categoria pode
 *   existir só nos produtos, sem estar na lista: aí não há o que mudar nela, e isso não é erro
 * @param {boolean} [mudanca.depoisNaTela] - se a lista que a tela carregou já tinha `depois`. O nome novo que
 *   apareceu depois é a mesma mudança feita em outro aparelho; o que já existia não prova nada
 * @param {boolean} [mudanca.sumiram] - se a tela mostrava produtos em `antes` e no banco não há mais nenhum
 * @param {boolean} [mudanca.jaForam] - se todos eles já estão em `depois`: está como a pessoa pediu
 * @returns {{lista: string[], mudou: boolean, saiu: boolean}} `saiu`: a categoria estava na tela e não
 *   está mais no banco (mudou de nome ou foi excluída em outro aparelho). Nada deve ser gravado
 */
export function mudarCategoriaNaLista(lista, { antes, depois, naTela = false, depoisNaTela = false, sumiram = false, jaForam = false }) {
  const parado = (saiu = false) => ({ lista, mudou: false, saiu });
  const jaTem = depois !== undefined && lista.includes(depois);
  if (antes === undefined) return jaTem ? parado() : { lista: [...lista, depois], mudou: true, saiu: false };
  if (!lista.includes(antes)) {
    const mesmaMudanca = jaTem && !depoisNaTela;
    return parado(!jaForam && (sumiram || (naTela && !mesmaMudanca)));
  }
  const nova = depois === undefined || jaTem ? lista.filter((c) => c !== antes) : lista.map((c) => (c === antes ? depois : c));
  return { lista: nova, mudou: true, saiu: false };
}
