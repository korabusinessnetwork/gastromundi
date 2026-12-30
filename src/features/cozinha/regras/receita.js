// A receita do prato como a cozinha a lê (rodada 346): regras puras sobre o que a
// função `fichas_da_cozinha` devolve. Ninguém aqui multiplica pela quantidade do
// pedido: a ficha é da receita inteira, e quem cozinha vê quanto ela rende.

const texto = (v) => String(v ?? "").trim();

/** Número da ficha (vem em texto, "0.8") como se escreve aqui: "0,8". `null` quando não há um de verdade. */
function emNumero(v) {
  const n = Number(texto(v) || NaN);
  // Sem o ponto do milhar, que numa receita se confunde com a vírgula.
  return n > 0 && Number.isFinite(n) ? n.toLocaleString("pt-BR", { maximumFractionDigits: 6, useGrouping: false }) : null;
}

/** Só o que a tela mostra, ou `null` quando a ficha não ensina nada. */
function receitaDaFicha(ficha) {
  const ingredientes = (Array.isArray(ficha?.ingredientes) ? ficha.ingredientes : [])
    .filter((ing) => texto(ing?.nome) || emNumero(ing?.qtd))
    .map(({ nome, qtd, unidade }) => ({ nome, qtd, unidade }));
  const preparo = texto(ficha?.preparo);
  return ingredientes.length > 0 || preparo ? { rendimento: ficha.rendimento, preparo, ingredientes } : null;
}

/**
 * As receitas pelo id do produto, em texto. A ficha vazia fica de fora, para a tela
 * não oferecer uma receita em branco. Com duas fichas do mesmo produto vale a
 * última, como na conta do custo (`cmvAcimaDoEsperado`).
 *
 * @returns {Map<string, { rendimento: any, preparo: string, ingredientes: object[] }>}
 */
export function receitasPorProduto(fichas) {
  const mapa = new Map();
  for (const ficha of Array.isArray(fichas) ? fichas : []) {
    const produtoId = texto(ficha?.produtoId);
    const receita = produtoId && receitaDaFicha(ficha);
    if (receita) mapa.set(produtoId, receita);
  }
  return mapa;
}

/**
 * O ingrediente como a tela escreve. `falta` é o que a ficha não diz: a quantidade, ou a
 * unidade, porque "200" sozinho não diz do quê. O banco já completa a unidade vazia com
 * a do produto ligado; a que chega vazia aqui ninguém sabe qual é.
 */
export function linhaDoIngrediente({ nome, qtd, unidade }) {
  const numero = emNumero(qtd);
  const medida = texto(unidade);
  return {
    nome: texto(nome) || "Ingrediente sem nome na ficha",
    quantidade: numero && medida ? `${numero} ${medida}` : numero,
    falta: !numero ? "sem quantidade na ficha" : !medida ? "sem unidade na ficha" : null,
  };
}

/** Para quanto dá a lista de ingredientes. */
export function quantoRende(rendimento) {
  const numero = emNumero(rendimento);
  return numero ? `Rende ${numero} ${Number(rendimento) >= 2 ? "porções" : "porção"}` : "A ficha não diz quantas porções rende";
}

/** Os produtos de um item separados entre os que têm receita e os que não têm, na ordem dele. */
export function receitasDosProdutos(produtos, porProduto) {
  return {
    com: produtos.filter((p) => porProduto.has(String(p.id))).map((produto) => ({ produto, receita: porProduto.get(String(produto.id)) })),
    sem: produtos.filter((p) => !porProduto.has(String(p.id))),
  };
}

const ID_DE_COMBO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O combo que veio do delivery traz só o id dele: o que ele leva é lido ao tocar (`useProdutosDoItem`). */
export const comboDoDelivery = (item) => ID_DE_COMBO.test(String(item?.id ?? ""));
