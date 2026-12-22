/**
 * O catálogo que o caixa manda para a Ponte (POST /snapshot), só com o que a
 * página do Wi-Fi do caixa (ponte/palm.html) e a Ponte (ponte/lib/*.js) leem.
 *
 * TD034, item 2. O produto ia com todas as colunas de `products` e o grupo de
 * escolha com todos os campos, e a Ponte recusa corpo acima de 1 MB
 * (ponte/lib/corpo.js). Num cardápio grande o envio parava de passar e a lista
 * de comandas do Wi-Fi deixava de atualizar, sem aviso nenhum.
 *
 * Quem lê cada campo do produto:
 *  - id, name, price: a página (cartão e item do pedido) e a Ponte (confere o
 *    pedido pelo cardápio, P-03);
 *  - category: a página (filtro e item), o grupo de escolha de categoria
 *    inteira e a janela do Kora Printer (área de cada categoria);
 *  - active: a página e a Ponte (o pausado não se vende, mas pode ser opção
 *    de um grupo) e a janela do Kora Printer;
 *  - produzivel: a página manda no item, e a via de produção do caixa não
 *    imprime o item marcado como `false` (bebida que não vai para a cozinha).
 * O Kora Printer antigo (até 1.7.0) lê só esses mesmos campos. O `emoji`
 * fica de fora: o sistema não mostra emoji (decisão 037), e a página só o
 * escrevia na tela.
 *
 * O prato que a cozinha avisou que acabou (rodada 231) não vai: a página do
 * Wi-Fi é o celular do garçom quando falta internet, e não conhece o aviso. Fora
 * da lista ele não é vendido, nem como opção de grupo (a de lista não olha o
 * `active`, então mandar o produto pausado ainda ofereceria a opção), e isso já
 * vale com o programa local instalado. Volta no envio seguinte ao Voltou.
 *
 * Do grupo, a página e a Ponte leem id, nome, minimo, maximo, origem,
 * categoria, regraPreco e, de cada opção, produtoId, preco e ativo. A ordem
 * já vem aplicada pela carga (carregarTodosGrupos), e o id da opção ninguém lê.
 */

import { produtoAcabou } from "@/features/cardapio/regras/categoriasProduto";

const CAMPOS_DO_PRODUTO = ["id", "name", "price", "category", "active", "produzivel"];
const CAMPOS_DO_GRUPO = ["id", "nome", "minimo", "maximo", "origem", "categoria", "regraPreco"];
const CAMPOS_DA_OPCAO = ["produtoId", "preco", "ativo"];

/** Copia só os campos pedidos que o objeto tem. */
function soOsCampos(objeto, campos) {
  const saida = {};
  for (const campo of campos) {
    if (objeto[campo] !== undefined) saida[campo] = objeto[campo];
  }
  return saida;
}

const ehObjeto = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/**
 * @param {Array<object>} products - o catálogo do caixa, com todas as colunas
 * @returns {Array<object>}
 */
export function produtosParaPonte(products) {
  return (Array.isArray(products) ? products : [])
    .filter((p) => ehObjeto(p) && !produtoAcabou(p))
    .map((p) => soOsCampos(p, CAMPOS_DO_PRODUTO));
}

/**
 * @param {Record<string, Array<object>>} porProduto - grupos por id do produto (carregarTodosGrupos)
 * @returns {Record<string, Array<object>>}
 */
export function gruposParaPonte(porProduto) {
  const saida = {};
  if (!ehObjeto(porProduto)) return saida;
  for (const [produtoId, grupos] of Object.entries(porProduto)) {
    saida[produtoId] = (Array.isArray(grupos) ? grupos : [])
      .filter(ehObjeto)
      .map((g) => ({
        ...soOsCampos(g, CAMPOS_DO_GRUPO),
        itens: (Array.isArray(g.itens) ? g.itens : []).filter(ehObjeto).map((it) => soOsCampos(it, CAMPOS_DA_OPCAO)),
      }));
  }
  return saida;
}
