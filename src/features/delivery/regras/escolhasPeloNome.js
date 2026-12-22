// ──────────────────────────────────────────────────────────────────
// Pedir de novo: acha pelo NOME a opção que o pedido antigo guardou com um id
// que não existe mais.
//
// Id que sumiu não quer dizer opção que saiu: o cadastro apaga e grava de novo
// os grupos de lista a cada vez que o produto ou o combo é salvo, mesmo que o
// dono só tenha mudado o preço. A opção continua lá, com outro id.
//
// O nome vem do texto que a criar_pedido_delivery escreve no item: primeiro os
// complementos, depois cada grupo de escolha com o nome dele na frente.
//   "2x Bacon, Ponto da carne: Ao ponto, Molhos: Barbecue, 3x Maionese"
// Só casa quando a pergunta E a opção têm o mesmo nome, sem repetição, e o texto
// conta as mesmas quantidades que a lista do pedido. Fora disso é dúvida.
// ──────────────────────────────────────────────────────────────────

/** O nome para comparar: sem acento, caixa nem espaço sobrando. */
const comparavel = (texto) =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/ ([,:])/g, "$1")
    .trim();

// Do maior para o menor: "Coca-Cola, 2 litros" antes de "Coca-Cola".
const nomesDe = (lista) =>
  [...new Set(lista.map((x) => comparavel(x?.nome)))].filter(Boolean).sort((a, b) => b.length - a.length);

/**
 * O texto do pedido aberto em entradas, uma por escolha. Os nomes que o
 * cardápio de hoje conhece são lidos inteiros, mesmo com vírgula dentro.
 * @returns {Array<{grupo: string, nome: string, qtd: number}>} grupo "" é o
 *   complemento, que o servidor escreve sem o nome da pergunta
 */
function lerTexto(texto, grupos) {
  const titulos = nomesDe(grupos);
  const opcoes = nomesDe(grupos.flatMap((g) => g.itens ?? []));
  const conhecida = (s) => opcoes.find((o) => s === o || s.startsWith(`${o}, `));
  // "2x bacon" vira ["2", "bacon"]. O nome que já começa assim ("2x suco") fica inteiro.
  const separarVezes = (s) => ((!conhecida(s) && /^(\d+)x (.+)$/.exec(s)) || [s, 1, s]).slice(1);

  const entradas = [];
  let grupo = "";
  let resto = comparavel(texto);
  while (resto) {
    let titulo = titulos.find((t) => resto.startsWith(`${t}: `));
    // Pergunta que não existe mais com esse nome: as opções dela não podem
    // cair na pergunta anterior. A opção com dois pontos no nome não é pergunta,
    // nem com a quantidade na frente ("2x promo: suco").
    if (!titulo && !conhecida(separarVezes(resto)[1])) titulo = /^([^,]+?): /.exec(resto)?.[1];
    if (titulo) {
      grupo = titulo;
      resto = resto.slice(titulo.length + 2);
    }
    const [vezes, semVezes] = separarVezes(resto);
    const nome = conhecida(semVezes) ?? semVezes.split(", ")[0];
    entradas.push({ grupo, nome, qtd: Number(vezes) });
    resto = semVezes.slice(nome.length + 2);
  }
  return entradas;
}

const quantidades = (lista) => lista.map((x) => x.qtd).sort((a, b) => a - b).join();

/**
 * @param {object} p
 * @param {Array} p.grupos os grupos de hoje, sem repetir
 * @param {Array<{grupo: object, opcao: object, qtd: number}>} p.peloId o que já foi achado pelo id
 * @param {Array<{qtd: number}>} p.semId as escolhas cujo id não existe mais
 * @param {string|null|undefined} p.texto o texto das escolhas gravado no pedido
 * @returns {{achadas: Array<{grupo: object, opcao: object, qtd: number}>, sumiram: number, duvida: boolean}}
 *   sumiram: quantas não existem mais no item, nem com outro id
 */
export function escolhasPeloNome({ grupos, peloId, semId, texto }) {
  const restantes = lerTexto(texto, grupos);
  for (const { grupo, opcao, qtd } of peloId) {
    const i = restantes.findIndex(
      (e) => e.nome === comparavel(opcao.nome) && e.qtd === qtd && ["", comparavel(grupo.nome)].includes(e.grupo)
    );
    if (i >= 0) restantes.splice(i, 1);
  }
  if (quantidades(restantes) !== quantidades(semId)) return { achadas: [], sumiram: 0, duvida: true };

  const achadas = [];
  let sumiram = 0;
  let duvida = false;
  for (const { grupo, nome, qtd } of restantes) {
    const comEsseNome = (g) => (g.itens ?? []).filter((c) => comparavel(c.nome) === nome);
    // Sem o nome da pergunta (complemento) nunca casa: não dá para saber qual era.
    const perguntas = grupo ? grupos.filter((g) => comparavel(g.nome) === grupo) : [];
    const opcoes = perguntas.length === 1 ? comEsseNome(perguntas[0]) : [];
    const repetida = [...peloId, ...achadas].some((a) => a.grupo === perguntas[0] && a.opcao === opcoes[0]);
    if (opcoes.length === 1 && !repetida) achadas.push({ grupo: perguntas[0], opcao: opcoes[0], qtd });
    else if (grupos.some((g) => comEsseNome(g).length > 0)) duvida = true;
    else sumiram += 1;
  }
  return { achadas, sumiram, duvida };
}
