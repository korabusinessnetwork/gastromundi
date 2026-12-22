// Leitura do preço pago em cada compra (rodada 233). O preço é gravado pela
// importação da nota, já na unidade do estoque; a RLS só deixa gerente e admin
// lerem, e só as do próprio estabelecimento.

import { supabase } from "@/lib/supabase";
import { lerEmLotes } from "@/lib/dados/paginacao";

const COLUNAS = "product_id, nota_fiscal_id, quantidade, preco_unitario, data_entrada, created_at";
// Por produto. Sobra para achar a compra anterior mesmo com várias linhas na
// mesma nota, sem trazer anos de histórico.
const COMPRAS_POR_PRODUTO = 40;

/** As entradas que a importação desta nota gravou. */
export function listarEntradasDaNota(notaId) {
  return supabase.from("estoque_entradas").select(COLUNAS).eq("nota_fiscal_id", notaId);
}

/**
 * As últimas compras de cada produto, numa leitura só: o limite vale para cada
 * produto, e não para a resposta inteira.
 * @returns {Promise<{ data: object[]|null, error: any }>}
 */
export async function listarUltimasCompras(produtoIds) {
  const naTabela = { referencedTable: "estoque_entradas" };
  const { data, error } = await lerEmLotes(produtoIds, (lote) =>
    supabase.from("products").select(`id, estoque_entradas(${COLUNAS})`).in("id", lote)
      .gt("estoque_entradas.preco_unitario", 0)
      .order("data_entrada", { ...naTabela, ascending: false })
      .order("created_at", { ...naTabela, ascending: false })
      .limit(COMPRAS_POR_PRODUTO, naTabela));
  return error ? { data: null, error } : { data: data.flatMap((p) => p.estoque_entradas ?? []), error: null };
}
