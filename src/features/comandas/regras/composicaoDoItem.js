const comQuantidade = (nome, qtd) => (Number(qtd ?? 1) > 1 ? `${qtd}× ${nome}` : nome);

/**
 * O que vai no item, parte por parte: o que já vem no combo (produtos e subprodutos) e as escolhas feitas
 * nele, ou no produto com seleção. Vazio sem nada disso.
 */
export function partesDoItem(item) {
  const { produtos, subprodutos, escolhas } = item?.combo ?? {};
  return [...(produtos ?? []), ...(subprodutos ?? []), ...(escolhas ?? [])]
    .filter((parte) => parte?.nome)
    .map(({ nome, quantidade, qtd }) => comQuantidade(nome, quantidade ?? qtd));
}

/** As partes numa frase só, para quem está no caixa conferir sem decorar a receita. */
export const composicaoDoItem = (item) => partesDoItem(item).join(" + ");
