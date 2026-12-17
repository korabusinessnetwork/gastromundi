// Ponte KORA: o que se vende pelo Wi-Fi do caixa.
//
// TD033. A página do celular mostrava o produto pausado (a Ponte só recusava
// na hora de enviar) e oferecia insumo e item de produção. A regra agora é a
// do sistema, `produtoVendavel` em src/features/cardapio/regras/categoriasProduto.js:
// ligado no cadastro (o produto antigo sem o campo conta como ligado) e de
// categoria de cardápio, não "Insumo" nem "Produção", sem diferença de
// maiúscula, acento ou espaço sobrando.
//
// A Ponte não importa nada do app (ver ponte/README.md), então a regra mora
// aqui de novo, e também em ponte/palm.html. `vendavel.test.js` e
// `palm.test.js` comparam com o sistema. Mudou lá, muda aqui e na página.

const CATS_FIXAS = ["Insumo", "Produção"];

function chaveCategoria(nome) {
  return String(nome ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

function ehCategoriaFixa(nome) {
  const chave = chaveCategoria(nome);
  if (!chave) return false;
  return CATS_FIXAS.some((fixa) => chaveCategoria(fixa) === chave);
}

/** O produto pode ser vendido pelo Wi-Fi do caixa? */
export function produtoVendavel(produto) {
  if (!produto) return false;
  return produto.active !== false && !ehCategoriaFixa(produto.category);
}
