// Ponte KORA: escolhas do produto (sabor, ponto, tamanho, adicionais).
//
// Rodada 200 (TD031). O celular passou a perguntar a escolha também quando
// lança pelo Wi-Fi do caixa, e a Ponte confere o que chegou pelo cardápio que
// o caixa mandou: o preço da escolha vem dos grupos do caixa, nunca do
// celular (a mesma regra do preço do produto, P-03).
//
// A Ponte não importa nada do app (ver ponte/README.md), então a conta mora
// aqui de novo, escrita igual à do sistema:
//   - regraValida, precoDaOpcao e resolverOpcoes: src/features/cardapio/dados/gruposEscolha.js
//   - precoDoGrupo, precoDasEscolhas e precoComEscolhas: src/features/cardapio/regras/combos.js
//   - o teto do grupo e o apelido do grupo sem id: src/features/pdv/hooks/useSelecaoDeEscolhas.js
// `escolhas.test.js` compara os dois lados para os mesmos dados. Mudou lá,
// muda aqui (e na página ponte/palm.html, que tem a mesma conta).

const REGRAS = new Set(["soma", "maior", "media"]);

// Uma pizza de muitos sabores com adicionais cabe folgado; mais do que isso
// não é pedido de verdade, e a Ponte não deixa payload crescer sem teto.
export const MAX_ESCOLHAS = 100;

/** Regra do grupo; desconhecida vira 'soma'. */
export function regraValida(regra) {
  return REGRAS.has(regra) ? regra : "soma";
}

/** Quanto vale uma opção: o preço próprio, ou o do produto nas regras de sabor. */
export function precoDaOpcao(regra, precoDoItem, produto) {
  const proprio = Number(precoDoItem ?? 0) || 0;
  if (proprio > 0) return proprio;
  if (regraValida(regra) === "soma") return 0;
  return Number(produto?.price ?? 0) || 0;
}

/** As opções concretas de um grupo, juntando o grupo com o cardápio. */
export function resolverOpcoes(grupo, products = []) {
  if (!grupo) return [];
  const regra = regraValida(grupo.regraPreco);
  if (grupo.origem === "categoria") {
    return (products ?? [])
      .filter((p) => p.active !== false && p.category === grupo.categoria)
      .map((p) => ({
        produtoId: p.id,
        nome: p.name ?? "",
        preco: precoDaOpcao(regra, null, p),
      }));
  }
  const porId = new Map((products ?? []).map((p) => [String(p.id), p]));
  return (grupo.itens ?? [])
    .filter((it) => it.ativo !== false)
    .map((it) => {
      const p = porId.get(String(it.produtoId));
      return {
        produtoId: it.produtoId,
        nome: p?.name ?? "",
        preco: precoDaOpcao(regra, it.preco, p),
      };
    })
    .filter((o) => o.nome);
}

/** Quanto um grupo cobra: soma, a mais cara ou a média ponderada. */
export function precoDoGrupo(itens, regra) {
  const lista = itens ?? [];
  if (lista.length === 0) return 0;
  const valor = (e) => Number(e?.preco ?? 0) || 0;
  const quantas = (e) => Number(e?.qtd ?? 1) || 1;

  if (regra === "maior") {
    return lista.reduce((maior, e) => Math.max(maior, valor(e)), 0);
  }
  if (regra === "media") {
    const fatias = lista.reduce((s, e) => s + quantas(e), 0);
    if (fatias <= 0) return 0;
    return lista.reduce((s, e) => s + valor(e) * quantas(e), 0) / fatias;
  }
  return lista.reduce((s, e) => s + valor(e) * quantas(e), 0);
}

/** Quanto todas as escolhas somam ao preço base, cada grupo pela sua regra. */
export function precoDasEscolhas(escolhas) {
  let total = 0;
  for (const { regra, itens } of escolhasPorGrupo(escolhas)) total += precoDoGrupo(itens, regra);
  return total;
}

/** As escolhas separadas por grupo, cada balde com a regra do grupo. */
function escolhasPorGrupo(escolhas) {
  const porGrupo = new Map();
  for (const e of Array.isArray(escolhas) ? escolhas : []) {
    if (!e || e.produtoId == null) continue;
    const normal = {
      qtd: Number(e.qtd ?? 1) || 1,
      preco: Number(e.preco ?? 0) || 0,
      regra: REGRAS.has(e.regra) ? e.regra : "soma",
    };
    const chave = e.grupoId ?? "__sem_grupo__";
    if (!porGrupo.has(chave)) porGrupo.set(chave, { regra: normal.regra, itens: [] });
    porGrupo.get(chave).itens.push(normal);
  }
  return [...porGrupo.values()];
}

/** Reais em centavos inteiros; o round só tira o ruído do ponto flutuante. */
const emCentavos = (reais) => Math.round((Number(reais) || 0) * 100);

/**
 * O preço do item com escolhas: o base mais o que cada grupo cobra, contado
 * em centavos inteiros e arredondado uma vez, no item (C44 e TD034). É a
 * precoComEscolhas do sistema: a média de três sabores (40, 60, 55) dá 51,67
 * aqui, no computador e na nota.
 */
export function precoComEscolhas(precoBase, escolhas) {
  let centavos = emCentavos(precoBase);
  for (const { regra, itens } of escolhasPorGrupo(escolhas)) {
    centavos += precoDoGrupo(itens.map((e) => ({ ...e, preco: emCentavos(e.preco) })), regra);
  }
  return Math.round(centavos) / 100;
}

/** Teto de unidades do grupo; máximo 0 é sem limite. */
function tetoDoGrupo(grupo) {
  const max = Math.max(0, Number(grupo?.maximo ?? 1) || 0);
  return max === 0 ? Infinity : max;
}

/**
 * Os grupos de escolha de um produto no catálogo que o caixa mandou
 * (`gruposPorProduto`, indexado pelo id do produto). Sem grupo, lista vazia.
 */
export function gruposDoProduto(gruposPorProduto, produtoId) {
  if (!gruposPorProduto || typeof gruposPorProduto !== "object") return [];
  const grupos = gruposPorProduto[String(produtoId)];
  return Array.isArray(grupos) ? grupos.filter((g) => g && typeof g === "object") : [];
}

/**
 * Confere as escolhas que o celular mandou para um produto com grupos.
 *
 * Do celular só valem o grupo, a opção e a quantidade; nome, preço e regra
 * saem do cardápio do caixa. Recusa opção que o grupo não oferece (o cardápio
 * mudou), escolha a mais do que o grupo aceita e escolha obrigatória que
 * falta. As escolhas aceitas saem na forma do carrinho do sistema
 * (`{ produtoId, nome, qtd, preco, grupoId, regra }`).
 *
 * @param {{ nomeProduto: string, grupos: object[], escolhas: unknown, products: object[] }} p
 * @returns {{ok: true, escolhas: object[]} | {ok: false, erro: string}}
 */
export function conferirEscolhas({ nomeProduto, grupos, escolhas, products }) {
  const mudou = { ok: false, erro: `As escolhas de "${nomeProduto}" mudaram no caixa. Atualize a lista e tente de novo.` };
  const brutas = escolhas == null ? [] : escolhas;
  if (!Array.isArray(brutas)) return mudou;
  if (brutas.length > MAX_ESCOLHAS) return { ok: false, erro: `Escolhas demais em "${nomeProduto}".` };

  const resolvidos = (grupos ?? []).map((g, gi) => ({
    grupo: g,
    grupoId: g.id ?? `g${gi}`,
    regra: regraValida(g.regraPreco),
    opcoes: resolverOpcoes(g, products),
    qtds: new Map(),
  }));

  for (const b of brutas) {
    const r = resolvidos.find((x) => String(x.grupoId) === String(b?.grupoId));
    const op = r?.opcoes.find((o) => String(o.produtoId) === String(b?.produtoId));
    if (!r || !op) return mudou;
    const qtd = b?.qtd;
    if (!Number.isInteger(qtd) || qtd < 1 || qtd > 999) {
      return { ok: false, erro: `Escolha inválida em "${nomeProduto}".` };
    }
    const chave = String(op.produtoId);
    r.qtds.set(chave, (r.qtds.get(chave) ?? 0) + qtd);
  }

  const aceitas = [];
  for (const r of resolvidos) {
    const unidades = [...r.qtds.values()].reduce((s, n) => s + n, 0);
    const nomeGrupo = r.grupo.nome ? `"${r.grupo.nome}"` : "uma opção";
    if (unidades > tetoDoGrupo(r.grupo)) {
      return { ok: false, erro: `Escolhas demais em ${nomeGrupo} de "${nomeProduto}".` };
    }
    if (unidades < (r.grupo.minimo ?? 0)) {
      return { ok: false, erro: `Falta escolher ${nomeGrupo} em "${nomeProduto}".` };
    }
    // Uma linha por opção, com o preço da primeira vez que ela aparece no
    // grupo, como o seletor do sistema faz.
    const vistas = new Set();
    for (const op of r.opcoes) {
      const chave = String(op.produtoId);
      const qtd = r.qtds.get(chave);
      if (!qtd || vistas.has(chave)) continue;
      vistas.add(chave);
      aceitas.push({ produtoId: op.produtoId, nome: op.nome, qtd, preco: Number(op.preco) || 0, grupoId: r.grupoId, regra: r.regra });
    }
  }
  return { ok: true, escolhas: aceitas };
}
