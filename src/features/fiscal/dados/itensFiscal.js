// Dados fiscais por produto (NCM, CFOP, alíquotas), tabela `itens_fiscal`
// (ADR-015, tarefa 1.4). Devolve o `{ data, error }` do Supabase sem interpretar.

import { supabase } from "@/lib/supabase";

const COLUNAS =
  "item_id, ncm, cest, cfop, origem_mercadoria, csosn, cst_icms, aliquota_icms, reducao_base_icms, " +
  "cst_ipi, aliquota_ipi, cst_pis, aliquota_pis, cst_cofins, aliquota_cofins, aliquota_ibs, aliquota_cbs, " +
  "aliquota_is, observacao_fiscal";

// Só o que decide se o produto está pronto para a nota (quadro e pendências).
const COLUNAS_RESUMO = "item_id, ncm, cest, cfop, csosn, cst_icms";

export function listarConfigFiscalDosItens(itemIds) {
  return supabase.from("itens_fiscal").select(COLUNAS).in("item_id", itemIds);
}

/** Resumo do imposto de todos os produtos do estabelecimento (a RLS limita ao próprio). */
export function listarResumoFiscalDosItens() {
  return supabase.from("itens_fiscal").select(COLUNAS_RESUMO);
}

export function salvarConfigFiscalDoItem(campos) {
  return supabase.from("itens_fiscal").upsert(campos, { onConflict: "item_id" });
}

/**
 * Grava o mesmo imposto em vários produtos de uma vez (F-2): uma linha por
 * produto, numa chamada só. Quem já tinha imposto passa a ter este.
 *
 * @param {Array<number|string>} itemIds
 * @param {object} campos  as colunas do imposto, sem item_id
 */
export function salvarConfigFiscalEmLote(itemIds, campos) {
  const { item_id: _ignorado, ...resto } = campos ?? {};
  const linhas = [...new Set((itemIds ?? []).map(Number))].map((id) => ({ ...resto, item_id: id }));
  if (linhas.length === 0) return Promise.resolve({ data: null, error: null });
  return supabase.from("itens_fiscal").upsert(linhas, { onConflict: "item_id" });
}
