// Vendas fechadas (ADR-015, tarefas 1.5 e 2.7 do plano de refatoração).
// Devolvem o `{ data, error }` do Supabase sem interpretar.

import { supabase } from "@/lib/supabase";
import { assinarMudancas } from "@/lib/dados/tempoReal";
import { lerEmPaginas, lerEmLotes } from "@/lib/dados/paginacao";
import { montarVendaLegada, persistirVendaNormalizada } from "@/features/caixa/regras/vendas";

const COLUNAS_ITEM = "venda_id,product_id,nome,preco,qtd,cancelado,motivo_cancelamento,cancelado_por";
const COLUNAS_PAGAMENTO = "venda_id,metodo,valor";
/** Cabeçalho completo da venda, o mesmo da carga inicial. */
export const COLUNAS_VENDA =
  "id,comanda,mesa,subtotal,taxa_servico,valor_taxa,valor_ajuste,total,cashier,at,origem,cancelada,motivo_cancelamento,cancelada_por,cancelada_em";

// Rodada 0.3 da revisão (D-10): as três leituras vêm inteiras, em páginas e
// lotes, em vez de depender do teto de linhas do banco e de uma URL com todos
// os ids.

/** Cabeçalho das vendas desde `desdeIso`, mais recentes primeiro. */
export function listarVendasDesde(colunas, desdeIso) {
  return lerEmPaginas((de, ate) =>
    supabase.from("vendas").select(colunas).gte("at", desdeIso)
      .order("at", { ascending: false }).order("id", { ascending: true }).range(de, ate));
}

export function listarItensDasVendas(vendaIds) {
  return lerEmLotes(vendaIds, (lote) => lerEmPaginas((de, ate) =>
    supabase.from("venda_itens").select(COLUNAS_ITEM).in("venda_id", lote).order("id", { ascending: true }).range(de, ate)));
}

export function listarPagamentosDasVendas(vendaIds) {
  return lerEmLotes(vendaIds, (lote) => lerEmPaginas((de, ate) =>
    supabase.from("venda_pagamentos").select(COLUNAS_PAGAMENTO).in("venda_id", lote).order("id", { ascending: true }).range(de, ate)));
}

/**
 * Uma venda inteira, no formato que a tela usa. É o que o tempo real busca
 * quando outro aparelho grava ou cancela uma venda.
 * @returns {Promise<{data: object|null, error: any}>}
 */
export async function buscarVendaCompleta(vendaId) {
  const [cab, itens, pags] = await Promise.all([
    supabase.from("vendas").select(COLUNAS_VENDA).eq("id", vendaId).maybeSingle(),
    supabase.from("venda_itens").select(COLUNAS_ITEM).eq("venda_id", vendaId),
    supabase.from("venda_pagamentos").select(COLUNAS_PAGAMENTO).eq("venda_id", vendaId),
  ]);
  const error = cab.error ?? itens.error ?? pags.error ?? null;
  if (error || !cab.data) return { data: null, error };
  return { data: montarVendaLegada({ venda: cab.data, itens: itens.data ?? [], pagamentos: pags.data ?? [] }), error: null };
}

/** Leitura de resiliência na tabela antiga `sales`, que não recebe mais escrita. */
export function listarVendasLegadasDesde(desdeIso) {
  return supabase.from("sales").select("id,data,at").gte("at", desdeIso).order("at", { ascending: false });
}

/** Grava venda, itens e pagamentos nas tabelas normalizadas (ver `src/features/caixa/regras/vendas.js`). */
export function gravarVendaNormalizada(venda, opcoes) {
  return persistirVendaNormalizada(supabase, venda, opcoes);
}

/** Devolve as linhas marcadas: zero linhas é a RLS recusando em silêncio. */
export function marcarVendaCancelada(vendaId, { motivo, canceladaPor, canceladaEm }) {
  return supabase
    .from("vendas")
    .update({ cancelada: true, motivo_cancelamento: motivo, cancelada_por: canceladaPor, cancelada_em: canceladaEm })
    .eq("id", vendaId)
    .select("id");
}

/**
 * Tempo real das vendas entre caixas. Desde a rodada 0.3 escuta `vendas`, que
 * é onde a venda é gravada (`sales` não recebe mais escrita). O aviso traz só
 * o cabeçalho: quem ouve busca a venda inteira com `buscarVendaCompleta`.
 * Devolve a função que cancela a assinatura.
 */
export function assinarVendas(aoMudar) {
  return assinarMudancas("vendas-realtime", { table: "vendas" }, aoMudar);
}
