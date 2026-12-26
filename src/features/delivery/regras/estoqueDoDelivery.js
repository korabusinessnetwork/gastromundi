// O que a venda do delivery tira do estoque (revisão do delivery de
// 2026-12-18, item 1).
//
// Desde a 20270306 quem baixa é o banco, dentro da registrar_venda_delivery,
// com a mesma conta espelhada em delivery_baixas_da_venda. Este arquivo vale
// para o banco entre a 20270205 e a 20270306, em que a lista ainda volta ao
// aparelho.
//
// Quando o pedido é marcado como entregue e a venda NASCE, a função
// registrar_venda_delivery (20270205) devolve a lista do que sai do estoque,
// item a item, lida no mesmo instante da venda. Aqui ela vira o item do
// carrinho do PDV, para a conta ser a MESMA da venda do balcão:
// estoqueDaVenda (produto, produtos do combo e escolhas) e
// subprodutosDaVenda (subprodutos do combo). Uma conta só, para o
// delivery nunca baixar diferente do PDV. Desde a rodada 331 (TD088) o combo
// sem principal baixa também os outros produtos fixos dele, aqui, no PDV e no
// banco (delivery_baixas_da_venda, 20270510).
//
// Formato que chega (cada item):
//   { nome, qtd, produto_id, combo_id, principal_id,
//     produtos:    [{ produto_id, nome, quantidade }],
//     subprodutos: [{ subproduto_id, nome, quantidade, controla_estoque }],
//     escolhas:    [{ produto_id, nome, qtd }] }
import { estoqueDaVenda, subprodutosDaVenda } from "@/features/pdv/regras/estoqueDaVenda";

const lista = (v) => (Array.isArray(v) ? v : []);

/**
 * Converte a lista do estoque da venda do delivery para itens no formato do
 * carrinho do PDV. O produto avulso baixa pelo próprio id; o combo, pelo
 * produto principal (null no combo sem principal, que baixa pelos outros
 * produtos fixos, pelos subprodutos e pelas escolhas, como no PDV). Item sem
 * quantidade fica de fora. Pura.
 *
 * @param {Array<object>} estoque - campo `estoque` da resposta de registrar_venda_delivery
 * @returns {Array<object>} itens no formato do carrinho ({ id, name, qty, combo })
 */
export function itensDeEstoqueDoDelivery(estoque) {
  const itens = [];
  for (const item of lista(estoque)) {
    if (!item) continue;
    const qty = Number(item.qtd);
    if (!Number.isFinite(qty) || qty <= 0) continue;

    const produtos = lista(item.produtos)
      .filter((p) => p?.produto_id != null)
      .map((p) => ({ id: p.produto_id, nome: p.nome ?? "", quantidade: Number(p.quantidade ?? 1) || 1 }));
    const subprodutos = lista(item.subprodutos)
      .filter((s) => s?.subproduto_id)
      .map((s) => ({
        id: s.subproduto_id,
        nome: s.nome ?? "",
        quantidade: Number(s.quantidade ?? 1) || 1,
        controla_estoque: !!s.controla_estoque,
      }));
    const escolhas = lista(item.escolhas)
      .filter((e) => e?.produto_id != null)
      .map((e) => ({ produtoId: e.produto_id, nome: e.nome ?? "", qtd: Number(e.qtd ?? 1) || 1 }));

    const combo = {};
    if (item.combo_id) combo.comboId = item.combo_id;
    if (produtos.length) combo.produtos = produtos;
    if (subprodutos.length) combo.subprodutos = subprodutos;
    if (escolhas.length) combo.escolhas = escolhas;

    itens.push({
      id: item.produto_id ?? item.principal_id ?? null,
      name: item.nome ?? "",
      qty,
      ...(Object.keys(combo).length ? { combo } : {}),
    });
  }
  return itens;
}

/**
 * As baixas de estoque da venda do delivery, pela mesma conta do PDV.
 * `produtos` vem na unidade de consumo (quem baixa converte com
 * consumoParaEstoque, como o PDV); `subprodutos` só traz os que controlam
 * estoque. Pura.
 *
 * @param {Array<object>} estoque - campo `estoque` da resposta de registrar_venda_delivery
 * @returns {{ produtos: Record<string, number>, subprodutos: Array<{subprodutoId: string, nome: string, qtd: number}> }}
 */
export function baixasDaVendaDelivery(estoque) {
  const itens = itensDeEstoqueDoDelivery(estoque);
  return {
    produtos: estoqueDaVenda(itens),
    subprodutos: subprodutosDaVenda(itens),
  };
}
