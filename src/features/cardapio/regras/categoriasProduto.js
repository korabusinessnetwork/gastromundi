/**
 * Categorias de sistema do cadastro de produtos.
 *
 * "Insumo" e "Produção" não são categorias de cardápio: um insumo nem tem preço
 * de venda, e um item de produção é etapa interna. A única porta de entrada
 * delas são os botões "+ Novo Insumo" e "+ Item de Produção" da tela de
 * Produtos, que já abrem o formulário certo com a categoria travada. Por isso o
 * cadastro de produto comum não as oferece nem aceita que sejam digitadas.
 *
 * Elas continuam existindo para FILTRAR e ENCONTRAR o que já foi cadastrado
 * (chips da lista, gerenciador de categorias) — o bloqueio é só na criação.
 */
export const CATS_FIXAS = ["Insumo", "Produção"];

/**
 * Chave de comparação tolerante para nome de categoria: "produção", "PRODUCAO"
 * e " Produção " são a mesma coisa para quem digita — e todas devem cair na
 * mesma trava. Minúsculas, sem espaço sobrando e sem acento.
 */
export function chaveCategoria(nome) {
  return String(nome ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, ""); // remove acentos
}

/** O nome digitado é uma das categorias de sistema? */
export function ehCategoriaFixa(nome) {
  const chave = chaveCategoria(nome);
  if (!chave) return false;
  return CATS_FIXAS.some((fixa) => chaveCategoria(fixa) === chave);
}

/**
 * O produto aparece nas telas de venda? Ligado no cadastro (`active !== false`;
 * o produto antigo sem o campo conta como ligado) e de categoria de cardápio,
 * não insumo nem item de produção. O catálogo traz os pausados de propósito,
 * para o cadastro poder religá-los, então o corte é na tela que vende.
 */
export function produtoNoCardapio(produto) {
  if (!produto) return false;
  return produto.active !== false && !ehCategoriaFixa(produto.category);
}

/**
 * A cozinha avisou que o produto acabou (rodada 231)? O aviso que vale vem no
 * próprio produto, posto pelo CatalogoProvider (`comAcabou`, em ./acabou.js):
 * vencido ou desfeito, ele já não está aqui.
 */
export function produtoAcabou(produto) {
  return Boolean(produto?.acabou);
}

/**
 * O produto pode ser vendido agora? É a regra central: quem põe item num
 * pedido pergunta aqui. O que está no cardápio e acabou continua na grade, com
 * o aviso no lugar do preço, mas travado.
 */
export function produtoVendavel(produto) {
  return produtoNoCardapio(produto) && !produtoAcabou(produto);
}
