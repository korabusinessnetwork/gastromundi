// Produtos do cardápio (ADR-015, tarefas 1.5 e 2.5 do plano de refatoração).
// Devolvem o `{ data, error }` do Supabase sem interpretar. Update e delete
// devolvem as linhas afetadas: zero linhas é a RLS recusando em silêncio.

import { supabase } from "@/lib/supabase";
import { conferirGravacao } from "./gravacaoConferida";

/**
 * Todos os produtos, desabilitados inclusive: o desabilitado precisa continuar
 * chegando ao cadastro, senão some dele e não há como reativá-lo. Quem decide
 * o que não oferecer para venda são as telas de venda, filtrando
 * `active !== false`.
 */
export function listarProdutos() {
  return supabase.from("products").select("*").order("id");
}

export function criarProduto(campos) {
  return supabase.from("products").insert(campos).select().single();
}

export function atualizarProduto(id, campos) {
  return supabase.from("products").update(campos).eq("id", id).select("id");
}

/**
 * Grava SÓ o preço, e só se ele ainda for `de`, o que a pessoa viu na tela. O
 * banco confere e grava no mesmo comando: o preço que outro aparelho acabou de
 * mudar não é trocado, e nenhum outro campo do produto vai junto. Sem linha
 * gravada, volta o erro de `conferirGravacao`.
 */
export function mudarPrecoDoProduto(id, { de, para }) {
  return conferirGravacao(supabase.from("products").update({ price: para }).eq("id", id).eq("price", de));
}

/** O preço que está no banco agora, para dizer por que a mudança não entrou. */
export function lerPrecoDoProduto(id) {
  return supabase.from("products").select("id, price").eq("id", id).maybeSingle();
}

export function excluirProduto(id) {
  return supabase.from("products").delete().eq("id", id).select("id");
}
