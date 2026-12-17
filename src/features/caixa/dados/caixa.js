// Fechamentos, sangrias e suprimentos do caixa (ADR-015, tarefas 1.5 e 2.7).
// Devolvem o `{ data, error }` do Supabase sem interpretar.

import { supabase } from "@/lib/supabase";

/**
 * D-20: a carga traz só os fechamentos recentes (cada um carrega o JSON da
 * conferência). Um por dia dá um ano e pouco de histórico na tela.
 */
export const LIMITE_FECHAMENTOS = 400;

export function listarFechamentos() {
  return supabase.from("fechamentos").select("id,data,created_at").order("created_at", { ascending: false }).limit(LIMITE_FECHAMENTOS);
}

export function gravarFechamento(fechamento) {
  return supabase.from("fechamentos").insert({ data: fechamento });
}

/** Só a janela recente: a conta do caixa é sempre da sessão aberta. */
export function listarMovimentosRecentes(limite = 200) {
  // Colunas por extenso, nunca `*`: tabela de caixa é sensível, e o guard
  // caixaMovimentosSqlGuard.test.js confere este trecho.
  return supabase.from("caixa_movimentos").select("id,tipo,valor,motivo,autor,autorizado_por,created_at").order("created_at", { ascending: false }).limit(limite);
}

export function registrarMovimento(linha) {
  return supabase.from("caixa_movimentos").insert(linha).select("id,tipo,valor,motivo,autor,autorizado_por,created_at").single();
}

/**
 * Lançamentos financeiros gerados por uma venda cancelada viram cancelados em
 * vez de sumir (migration 20261217): um fiado desfeito continua aparecendo no
 * Financeiro como desfeito, sem buraco sem nome no histórico do cliente.
 *
 * Pela função do banco (20270202, TD029), e não por UPDATE na tabela: quem
 * cancela é a sessão do caixa, que não tem regra de UPDATE em `lancamentos`.
 * A função confere cargo, estabelecimento e que a venda já foi cancelada,
 * grava quem cancelou pelo login e devolve em `data` quantos cancelou.
 */
export function cancelarLancamentosDaVenda(vendaId, motivo) {
  return supabase.rpc("cancelar_lancamentos_da_venda", { p_venda_id: vendaId, p_motivo: motivo });
}

/** Caixa aberto, fundo e início da sessão, como estão no banco agora (D-12). */
export function lerEstadoDoCaixa() {
  return supabase.from("config").select("key,value").in("key", ["caixa_aberto", "fundo_atual", "sessao_aberta_em"]);
}
