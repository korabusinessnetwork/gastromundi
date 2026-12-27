// A composição do item da venda (TD038, rodada 206).
//
// O combo de um item (os outros produtos do combo e as escolhas dos grupos)
// existia só no carrinho: `venda_itens` guardava o produto de cada linha, e a
// venda relida do banco chegava sem combo. Cancelar essa venda devolvia ao
// estoque só o produto principal. Desde a migration 20270206 cada item leva em
// `venda_itens.composicao` a parte do combo que a conta do estoque usa
// (estoqueDaVenda), e a leitura devolve essa parte como `item.combo`.
//
// Fica de fora o que a conta não usa: preço, grupo e regra das escolhas (o
// preço do item já está gravado) e os subprodutos (não há entrada de
// subproduto no banco para devolver).

/**
 * Teto da composição, em bytes do JSON que o app manda. O banco aceita o dobro
 * (o texto do jsonb tem um espaço depois de cada dois-pontos e de cada vírgula),
 * de modo que o que passa aqui sempre cabe lá. Cem escolhas de nome comum
 * ocupam uns 5 mil bytes.
 */
export const TETO_DA_COMPOSICAO_EM_BYTES = 8192;

/**
 * O que a conta do estoque usa do combo do item, para gravar com ele. Sem
 * produto nem escolha, `null`, como toda venda antiga. Os descartes são os
 * mesmos da conta (calcularBaixasProdutosCombo e calcularBaixasEscolhas): sem
 * produto ou com quantidade zero não baixa nada, e não precisa voltar. Vale
 * também para o combo sem principal (item sem id): desde a rodada 331 (TD088)
 * os outros produtos dele baixam na venda, e é daqui que o cancelamento os acha.
 *
 * Passou do teto, ou tem quantidade que o JS escreve com expoente (fora de
 * 0,000001 a 1e21) ou infinita, também `null`: a venda nunca pode ser recusada por causa da
 * composição. O item volta a se comportar como venda antiga (no cancelamento,
 * só o principal volta), o que é melhor que perder a venda.
 *
 * @param {object} item item da venda, no formato do carrinho
 * @returns {{ produtos: Array<{id: (number|string), quantidade: number, nome: string}>, escolhas: Array<{produtoId: (number|string), qtd: number, nome: string}> }|null}
 */
export function composicaoDoItem(item) {
  const combo = item?.combo;
  if (!combo || typeof combo !== "object") return null;

  const produtos = (Array.isArray(combo.produtos) ? combo.produtos : [])
    .filter((p) => p && p.id != null)
    .map((p) => ({ id: p.id, quantidade: Number(p.quantidade ?? 1) || 0, nome: String(p.nome ?? "") }))
    .filter((p) => p.quantidade > 0);
  const escolhas = (Array.isArray(combo.escolhas) ? combo.escolhas : [])
    .filter((e) => e && e.produtoId != null)
    .map((e) => ({ produtoId: e.produtoId, qtd: Number(e.qtd ?? 1) || 0, nome: String(e.nome ?? "") }))
    .filter((e) => e.qtd > 0);
  if (produtos.length === 0 && escolhas.length === 0) return null;
  // Quantidade que o JS escreve com expoente (muito grande ou muito pequena)
  // ou infinita: o jsonb a escreve por extenso, o que furaria o teto do banco
  // e faria a venda inteira ser recusada; Infinity vira null no JSON. Não é
  // quantidade de verdade, e o item volta a se comportar como venda antiga.
  const quantidades = [...produtos.map((p) => p.quantidade), ...escolhas.map((e) => e.qtd)];
  if (quantidades.some((q) => !Number.isFinite(q) || q >= 1e21 || q < 1e-6)) return null;

  const composicao = { produtos, escolhas };
  if (new TextEncoder().encode(JSON.stringify(composicao)).length > TETO_DA_COMPOSICAO_EM_BYTES) return null;
  return composicao;
}

/**
 * A volta do banco: a composição gravada no item vira o `combo` que a conta do
 * estoque, o comprovante e a lista a conferir leem. Sem composição (venda
 * antiga, item sem combo, banco antes da 20270206), `null`, e o item fica sem
 * combo, como sempre foi.
 *
 * @param {any} composicao valor de `venda_itens.composicao`
 * @returns {{ produtos: object[], escolhas: object[] }|null}
 */
export function comboDaComposicao(composicao) {
  if (!composicao || typeof composicao !== "object" || Array.isArray(composicao)) return null;
  const produtos = Array.isArray(composicao.produtos) ? composicao.produtos : [];
  const escolhas = Array.isArray(composicao.escolhas) ? composicao.escolhas : [];
  if (produtos.length === 0 && escolhas.length === 0) return null;
  return { produtos, escolhas };
}

/**
 * O nome de um produto como a venda o registrou: a linha do item, ou o produto
 * do combo e a escolha. É o nome da lista a conferir no cancelamento quando o
 * produto saiu do cadastro; sem ele, a lista diria "produto 102".
 *
 * @param {Array<object>} itens itens da venda
 * @param {number|string} produtoId
 * @returns {string|null}
 */
export function nomeDoProdutoNaVenda(itens, produtoId) {
  const mesmo = (id) => id != null && String(id) === String(produtoId);
  const lista = Array.isArray(itens) ? itens.filter(Boolean) : [];
  const linha = lista.find((item) => mesmo(item.id));
  if (linha) return linha.name ?? null;
  for (const item of lista) {
    const nome = (item.combo?.produtos ?? []).find((p) => mesmo(p?.id))?.nome
      || (item.combo?.escolhas ?? []).find((e) => mesmo(e?.produtoId))?.nome;
    if (nome) return nome;
  }
  return null;
}
