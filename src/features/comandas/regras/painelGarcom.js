// Painel do Garçom (Palm) — C3.
//
// Duas responsabilidades, ambas puras e testáveis isoladamente:
//   1. Total pessoal do garçom no caixa atual (Bloco 1) — soma dos itens
//      lançados por ele desde a abertura do caixa. Fonte: os lançamentos
//      (launched_at nos itens + garcom/created_by na comanda). A venda
//      finalizada NÃO guarda o garçom que lançou (só o cashier que cobrou),
//      então o total vem das comandas (abertas em `pending` e, quando o
//      registro carrega o garçom, também das vendas).
//   2. Radar de oportunidades por categoria (Bloco 2) — cards quando uma
//      comanda aberta tem um grupo mas falta outro esperado. As regras são
//      declarativas (REGRAS_OPORTUNIDADE) — dá pra adicionar regra nova sem
//      tocar na lógica.

/**
 * A comanda foi lançada por este garçom? Casa por nome (garcom) ou por
 * login (created_by) — o Palm grava os dois ao abrir a comanda.
 */
export function pertenceAoGarcom(comanda, { nome, username } = {}) {
  if (!comanda) return false;
  if (nome && comanda.garcom && comanda.garcom === nome) return true;
  if (username && comanda.created_by && comanda.created_by === username) return true;
  return false;
}

/**
 * Soma os itens lançados pelo garçom desde `desde` (abertura do caixa).
 * Cada item conta se seu launched_at (fallback: lancado_em, do item que veio de
 * outra comanda pelo celular, e created_at da comanda) for >= desde. Ignora itens
 * cancelados. Filtrar por timestamp faz o "reset" ao reabrir o caixa ser automático,
 * sem contador armazenado.
 *
 * @param {Array<object>} comandas - comandas (pending e/ou vendas)
 * @param {{nome?:string, username?:string, desde?:string|number|Date}} ctx
 * @returns {{total:number, itens:number, comandas:number}}
 */
export function totalLancamentosGarcom(comandas, { nome, username, desde } = {}) {
  const desdeMs = desde ? new Date(desde).getTime() : 0;
  let total = 0, itens = 0, comandasContadas = 0;
  for (const c of Array.isArray(comandas) ? comandas : []) {
    if (!pertenceAoGarcom(c, { nome, username })) continue;
    let contou = false;
    for (const it of Array.isArray(c.items) ? c.items : []) {
      if (it?.cancelado) continue;
      const marco = it?.launched_at || it?.lancado_em || c.created_at || c.at;
      const t = marco ? new Date(marco).getTime() : 0;
      if (t >= desdeMs) {
        const qtd = it.qty ?? 1;
        total += (Number(it.price) || 0) * qtd;
        itens += qtd;
        contou = true;
      }
    }
    if (contou) comandasContadas += 1;
  }
  return { total, itens, comandas: comandasContadas };
}

// ── Bloco 2 — Radar de oportunidades ────────────────────────────────

/**
 * Regras declarativas de lacuna de categoria. Uma regra dispara quando a
 * comanda tem TODOS os grupos de `seTem` (ou ALGUM de `seTemAlgum`) e NÃO tem
 * NENHUM de `seFaltamTodos`.
 * Adicionar uma regra nova é só acrescentar um objeto aqui.
 */
export const REGRAS_OPORTUNIDADE = [
  {
    id: "comida-sem-bebida",
    seTem: ["comida"],
    seFaltamTodos: ["bebida", "cafe"],
    tem: "comida",
    falta: "bebida",
  },
  {
    id: "comida-sem-sobremesa",
    seTem: ["comida"],
    seFaltamTodos: ["sobremesa"],
    tem: "comida",
    falta: "sobremesa",
  },
  {
    // Mesa que só bebeu (bebida ou café): o garçom oferece uma porção.
    id: "bebida-sem-comida",
    seTemAlgum: ["bebida", "cafe"],
    seFaltamTodos: ["comida"],
    tem: "bebida",
    falta: "comida",
  },
];

/** "bebida" · "bebida e sobremesa" · "bebida, sobremesa e café" */
function juntarEmLista(itens) {
  if (itens.length <= 1) return itens[0] ?? "";
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

/**
 * Grupos presentes numa comanda, a partir da categoria de cada item e do
 * mapa categoria→grupo. Usa a categoria atual do produto (`produtosPorId`) e
 * cai para a categoria gravada no item quando o produto não está no catálogo.
 *
 * @param {object} comanda
 * @param {Record<string,string>} categoriaGrupo - { [categoria]: grupo }
 * @param {Record<string|number,object>} [produtosPorId]
 * @returns {Set<string>}
 */
export function gruposDaComanda(comanda, categoriaGrupo = {}, produtosPorId = {}) {
  const grupos = new Set();
  for (const it of Array.isArray(comanda?.items) ? comanda.items : []) {
    if (it?.cancelado) continue;
    // A categoria atual do produto vem primeiro: o item guarda a categoria do
    // momento em que foi lançado, e se o dono corrigiu o cadastro depois (o
    // suco que estava em "Sem Categoria"), o Radar tem de enxergar a correção.
    // A cópia do item só vale quando o produto saiu do catálogo.
    const categoria = produtosPorId[it?.id]?.category ?? it?.category;
    const grupo = categoria != null ? categoriaGrupo[categoria] : null;
    if (grupo) grupos.add(grupo);
  }
  return grupos;
}

/**
 * Cards de oportunidade de uma comanda aberta, aplicando REGRAS_OPORTUNIDADE.
 *
 * As lacunas que partem do mesmo "já pediu" viram UM card só — a comanda 8
 * não aparece duas vezes (uma por bebida, outra por sobremesa); vira
 * "pediu comida e não pediu bebida e sobremesa". Menos cards repetidos =
 * o garçom lê o radar de relance.
 *
 * @returns {Array<{comandaId, comanda, mesa, regraId, faltas, rotulo}>}
 */
export function oportunidadesDaComanda(comanda, categoriaGrupo = {}, produtosPorId = {}, regras = REGRAS_OPORTUNIDADE, gruposOferecidos = null) {
  const grupos = gruposDaComanda(comanda, categoriaGrupo, produtosPorId);
  if (grupos.size === 0) return [];

  // agrupa as regras que dispararam pelo que a comanda JÁ tem
  const porTem = new Map();
  for (const regra of regras) {
    const temTodos = regra.seTemAlgum
      ? regra.seTemAlgum.some((g) => grupos.has(g))
      : regra.seTem.every((g) => grupos.has(g));
    const faltamTodos = regra.seFaltamTodos.every((g) => !grupos.has(g));
    if (!temTodos || !faltamTodos) continue;
    // Não sugere o que o cardápio não tem: sem nenhum produto de sobremesa à
    // venda, "não pediu sobremesa" seria só ruído no radar do garçom.
    if (gruposOferecidos && !regra.seFaltamTodos.some((g) => gruposOferecidos.has(g))) continue;
    const tem = regra.tem ?? (regra.seTem ?? regra.seTemAlgum).join(" e ");
    if (!porTem.has(tem)) porTem.set(tem, { ids: [], faltas: [] });
    const acc = porTem.get(tem);
    acc.ids.push(regra.id);
    acc.faltas.push(regra.falta ?? regra.seFaltamTodos[0]);
  }

  return [...porTem.entries()].map(([tem, { ids, faltas }]) => ({
    comandaId: comanda.id,
    comanda: comanda.comanda,
    mesa: comanda.mesa ?? null,
    regraId: ids.join("+"),
    faltas,
    rotulo: `pediu ${tem} e não pediu ${juntarEmLista(faltas)}`,
  }));
}

/**
 * Radar completo: percorre as comandas abertas (com itens) e devolve todos
 * os cards de oportunidade. Não faz I/O — recebe o pendingLocal já em memória
 * (item 6: usa o realtime existente, sem canal novo nem polling).
 *
 * @param {Array<object>} comandas - comandas abertas
 * @param {Record<string,string>} categoriaGrupo
 * @param {Array<object>} [products]
 * @returns {Array<object>} cards
 */
export function radarOportunidades(comandas, categoriaGrupo = {}, products = []) {
  const produtosPorId = {};
  for (const p of Array.isArray(products) ? products : []) produtosPorId[p.id] = p;
  // Grupos que o cardápio oferece de fato: algum produto à venda numa categoria
  // ligada ao grupo. Sem a lista de produtos, não filtra (comportamento antigo).
  let gruposOferecidos = null;
  if (Array.isArray(products) && products.length > 0) {
    gruposOferecidos = new Set();
    for (const p of products) {
      if (p?.active === false) continue;
      const g = categoriaGrupo[p?.category];
      if (g) gruposOferecidos.add(g);
    }
  }
  const cards = [];
  for (const c of Array.isArray(comandas) ? comandas : []) {
    const temItens = Array.isArray(c?.items) && c.items.some((it) => !it?.cancelado);
    if (!temItens) continue;
    cards.push(...oportunidadesDaComanda(c, categoriaGrupo, produtosPorId, REGRAS_OPORTUNIDADE, gruposOferecidos));
  }
  return cards;
}

/**
 * O radar sabe o bastante do cardápio para sugerir algo? Precisa de alguma
 * categoria à venda ligada a comida e alguma a bebida ou café: todas as
 * regras partem de um desses lados para sugerir o outro. Sem isso o painel
 * diria "nenhuma oportunidade" para sempre, e quem olha acha que o radar
 * está quebrado (relato do dono, 2026-12-05).
 *
 * @param {Record<string,string>} categoriaGrupo - { [categoria]: grupo }
 * @param {Array<object>} [products] - sem a lista, olha só o mapa
 * @returns {{pronto: boolean, falta: Array<"comida"|"bebida">}}
 */
export function radarConfigurado(categoriaGrupo = {}, products = null) {
  const grupos = new Set();
  if (Array.isArray(products) && products.length > 0) {
    for (const p of products) {
      if (p?.active === false) continue;
      const g = categoriaGrupo?.[p?.category];
      if (g) grupos.add(g);
    }
  } else {
    for (const g of Object.values(categoriaGrupo ?? {})) if (g) grupos.add(g);
  }
  const falta = [];
  if (!grupos.has("comida")) falta.push("comida");
  if (!grupos.has("bebida") && !grupos.has("cafe")) falta.push("bebida");
  return { pronto: falta.length === 0, falta };
}
