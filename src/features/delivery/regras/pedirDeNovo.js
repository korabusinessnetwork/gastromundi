// ──────────────────────────────────────────────────────────────────
// Pedir de novo: remonta a sacola a partir de um pedido antigo e do cardápio
// de HOJE (nome, preço, grupo e regra de cada escolha são os de agora; o
// pedido só diz o que foi escolhido e quantas vezes).
//
// Cada item do pedido termina em um de três lugares:
//   pronto   tudo o que foi escolhido existe e as regras de hoje fecham. Vai
//            para a sacola;
//   revisar  o item existe, mas alguma escolha saiu, mudou, falta ou não deu
//            para ler. NÃO entra sozinho: a pessoa abre o produto com o que
//            sobrou já marcado, vê o recado e confirma. Vale até para escolha
//            opcional: metade de uma pizza que saiu do cardápio viraria uma
//            pizza inteira do outro sabor sem ninguém perceber;
//   fora     não dá para pedir hoje. É avisado pelo nome, sem travar o resto.
//
// Funções puras. Quem valida e cobra continua sendo criar_pedido_delivery.
// ──────────────────────────────────────────────────────────────────
import {
  grupoSatisfeito,
  gruposSemRepetir,
  itemNoCardapio,
  montarLinhaDaSacola,
  produtoImpossivel,
  QTD_MAXIMA_DA_OPCAO,
  QTD_MAXIMA_DO_ITEM,
  unidadesDoGrupo,
} from "./carrinho";
import { escolhasPeloNome } from "./escolhasPeloNome";

// Depois disto, um pedido que a loja não marcou como entregue também é antigo:
// ninguém espera a comida por seis horas, e a etapa esquecida no painel não
// pode deixar o cliente sem o botão para sempre.
const ANTIGO_DEPOIS_DE_MS = 6 * 60 * 60 * 1000;

/**
 * O pedido já ficou para trás? Pedir de novo é para o que terminou: no pedido
 * que ainda está a caminho, o botão convidaria a mandar a mesma coisa duas
 * vezes. O agendado (rodada 300) conta a partir da hora marcada: antes dela ele
 * ainda está por vir.
 * @param {{status?: string, created_at?: string, agendado?: {em: string}|null}|null} pedido
 * @param {number} agora instante (ms) de agora
 * @returns {boolean}
 */
export function pedidoAntigo(pedido, agora) {
  if (pedido?.status === "entregue" || pedido?.status === "cancelado") return true;
  return Number(agora) - new Date(pedido?.agendado?.em ?? pedido?.created_at ?? NaN).getTime() >= ANTIGO_DEPOIS_DE_MS;
}

/**
 * O pedido trouxe o que falta para refazer a sacola? O servidor de antes da
 * 20270303 manda só nome e quantidade: ali não há como, e o botão não aparece.
 * `complementos` nulo (escolhas de pedido antigo que o servidor não conseguiu
 * ler) conta como veio: o item vai para revisão.
 * @param {{itens?: Array}|null} pedido
 * @returns {boolean}
 */
export function pedidoPodeSerRefeito(pedido) {
  const itens = pedido?.itens;
  return Array.isArray(itens) && itens.length > 0 && itens.every((i) => i?.complementos !== undefined);
}

/** A lista de escolhas está na forma [{id, qtd}] que o servidor devolve? */
function escolhasLegiveis(lista) {
  return Array.isArray(lista) && lista.every((c) => c?.id && Number.isInteger(c.qtd) && c.qtd >= 1);
}

/**
 * Distribui as escolhas do pedido pelos grupos de hoje: primeiro pelo id e, para
 * o id que não existe mais, pelo nome que o pedido guardou (escolhasPeloNome).
 * @returns {{selecoes: Record<string, Record<string, number>>, sumiram: number, mudou: boolean}}
 *   sumiram: opções que não existem mais neste item; mudou: escolhas que existem
 *   mas não cabem mais (máximo menor), ou que não dá para saber quais são hoje
 *   (a mesma opção em dois grupos, id novo sem nome que case). O grupo delas
 *   volta em branco.
 */
function distribuirEscolhas(grupos, escolhas, texto) {
  const lugares = new Map();
  for (const grupo of grupos) {
    for (const opcao of grupo.itens ?? []) {
      const id = String(opcao?.id);
      lugares.set(id, [...(lugares.get(id) ?? []), { grupo, opcao }]);
    }
  }

  const peloId = [];
  const semId = [];
  let mudou = false;
  for (const { id, qtd } of escolhas) {
    const donos = lugares.get(String(id)) ?? [];
    if (donos.length === 0) semId.push({ id, qtd });
    else if (donos.length > 1) mudou = true;
    else peloId.push({ ...donos[0], qtd });
  }

  let achadas = peloId;
  let sumiram = 0;
  if (semId.length > 0) {
    const peloNome = escolhasPeloNome({ grupos, peloId, semId, texto });
    achadas = [...peloId, ...peloNome.achadas];
    sumiram = peloNome.sumiram;
    mudou ||= peloNome.duvida;
  }

  const selecoes = {};
  for (const { grupo, opcao, qtd } of achadas) {
    selecoes[grupo.id] = { ...selecoes[grupo.id], [String(opcao.id)]: qtd };
  }

  for (const g of grupos) {
    const escolha = selecoes[g.id];
    if (!escolha) continue;
    const max = Number(g.max) > 0 ? Number(g.max) : Infinity; // 0 = sem limite
    const passou = unidadesDoGrupo(escolha) > max || Object.values(escolha).some((n) => n > QTD_MAXIMA_DA_OPCAO);
    if (passou) {
      delete selecoes[g.id];
      mudou = true;
    }
  }
  return { selecoes, sumiram, mudou };
}

/** Por que o item espera a pessoa, em uma ou duas frases do dia a dia. */
function montarRecado({ legiveis, sumiram, mudou, faltam, escolhas }) {
  const partes = [];
  if (!legiveis) partes.push("Não conseguimos trazer as escolhas deste pedido antigo, confira o item.");
  if (sumiram === 1) partes.push("Uma escolha deste item não está mais disponível.");
  if (sumiram > 1) partes.push(`${sumiram} escolhas deste item não estão mais disponíveis.`);
  if (mudou) partes.push("As opções deste item mudaram desde o pedido.");
  if (faltam.length > 0) partes.push(`Falta escolher: ${faltam.join(", ")}.`);
  // O texto que o servidor escreveu no pedido: é o que dá nome ao que saiu.
  const eram = String(escolhas ?? "").trim();
  if (eram && (!legiveis || sumiram > 0 || mudou)) partes.push(`No pedido era: ${eram}.`);
  return partes.join(" ");
}

/**
 * Um item do pedido antigo contra o cardápio de hoje.
 * @param {{nome?: string, qtd?: number, produto_id?: (number|null), combo_id?: (string|null),
 *   complementos?: (Array<{id: string, qtd: number}>|null), escolhas?: (string|null), obs?: (string|null)}} item
 * @param {{produtos?: Array, combos?: Array}|null} cardapio
 * @returns {{situacao: "pronto", nome: string, linha: object}
 *   | {situacao: "revisar", nome: string, item: object, produto: object, selecoes: object, qtd: number, obs: string, recado: string}
 *   | {situacao: "fora", nome: string}}
 */
export function refazerItem(item, cardapio) {
  const produto = itemNoCardapio(item, cardapio);
  // Obrigatório sem opção nenhuma é o "Indisponível no momento" da vitrine:
  // abrir o produto não resolveria.
  if (!produto || produtoImpossivel(produto)) {
    return { situacao: "fora", nome: String(item?.nome ?? "").trim() || "Item sem nome" };
  }

  const grupos = gruposSemRepetir(produto.grupos ?? []);
  const legiveis = escolhasLegiveis(item.complementos);
  const { selecoes, sumiram, mudou } = distribuirEscolhas(
    grupos,
    legiveis ? item.complementos : [],
    item.escolhas
  );
  const faltam = grupos.filter((g) => !grupoSatisfeito(g, unidadesDoGrupo(selecoes[g.id]))).map((g) => g.nome);
  const qtd = Math.min(QTD_MAXIMA_DO_ITEM, Math.max(1, Math.trunc(Number(item.qtd)) || 1));
  const obs = String(item.obs ?? "").trim();

  if (legiveis && sumiram === 0 && !mudou && faltam.length === 0) {
    return { situacao: "pronto", nome: produto.nome, linha: montarLinhaDaSacola(produto, selecoes, { qtd, obs }) };
  }
  return {
    situacao: "revisar",
    nome: produto.nome,
    item,
    produto,
    selecoes,
    qtd,
    obs,
    recado: montarRecado({ legiveis, sumiram, mudou, faltam, escolhas: item.escolhas }),
  };
}

/**
 * O pedido inteiro contra o cardápio de hoje.
 * @param {{itens?: Array}} pedido
 * @param {{produtos?: Array, combos?: Array}|null} cardapio
 * @returns {{linhas: Array, revisar: Array, fora: string[]}}
 *   linhas: prontas para a sacola; revisar: os itens que esperam a pessoa
 *   (refazerItem); fora: os nomes do que não dá para pedir hoje, sem repetir.
 */
export function refazerPedido(pedido, cardapio) {
  const itens = (pedido?.itens ?? []).map((i) => refazerItem(i, cardapio));
  return {
    linhas: itens.filter((i) => i.situacao === "pronto").map((i) => i.linha),
    revisar: itens.filter((i) => i.situacao === "revisar"),
    fora: [...new Set(itens.filter((i) => i.situacao === "fora").map((i) => i.nome))],
  };
}
