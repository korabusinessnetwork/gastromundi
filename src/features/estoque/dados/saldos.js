// Saldo de estoque por produto e por subproduto (ADR-015, tarefas 1.5 e 2.5
// do plano de refatoração). Devolvem o `{ data, error }` do Supabase sem
// interpretar. Baixa e entrada passam sempre pelas RPCs atômicas e
// idempotentes (`opId`), nunca por conta feita no navegador. A entrada do app é
// a da ajustar_estoque, com a senha: a entrada_estoque, que soma sem senha, é
// só do gerente e do administrador desde a rodada 333 (TD037, migration
// 20270512), e o app não a chama.

import { supabase } from "@/lib/supabase";
import { assinarMudancas } from "@/lib/dados/tempoReal";

export function listarSaldos() {
  return supabase.from("estoque").select("produto_id,quantidade,minimo");
}

/** Cria a linha de saldo do produto, se ainda não existir. Não mexe em linha existente. */
export function garantirLinhaDeSaldo(produtoId) {
  return supabase.from("estoque").upsert({ produto_id: produtoId }, { onConflict: "produto_id", ignoreDuplicates: true });
}

/**
 * Ajuste manual do saldo por upsert direto: o caminho de antes da migration
 * 20270211, usado só quando o banco ainda não tem a ajustar_estoque. Depois
 * dela o banco recusa (o saldo só muda pelas funções).
 */
export function gravarSaldo(produtoId, quantidade) {
  return supabase.from("estoque").upsert(
    { produto_id: produtoId, quantidade, updated_at: new Date().toISOString() },
    { onConflict: "produto_id" },
  );
}

export function gravarMinimo(produtoId, minimo) {
  return supabase.from("estoque").upsert(
    { produto_id: produtoId, minimo, updated_at: new Date().toISOString() },
    { onConflict: "produto_id" },
  );
}

export function baixarEstoqueNoBanco(produtoId, qtd, opId) {
  return supabase.rpc("baixar_estoque", { p_produto_id: produtoId, p_qtd: qtd, p_op_id: opId });
}

/**
 * Liberação do estoque (TD036, terceira parte, migration 20270211): confere a
 * senha de um gerente ou admin no banco e guarda quem liberou, por 15 minutos.
 * A senha errada volta como resposta (`{ liberado: false, recusa }`), não como erro.
 */
export function liberarEstoqueNoBanco(senha) {
  return supabase.rpc("liberar_estoque", { p_senha: senha });
}

/** Apaga a liberação do próprio login. */
export function bloquearEstoqueNoBanco() {
  return supabase.rpc("bloquear_estoque");
}

/**
 * Entrada (`modo` "entrada", soma) ou ajuste do saldo (`modo` "saldo", grava o
 * absoluto), com a liberação no prazo e a trilha de quem ajustou e quem
 * liberou. `opId` faz o reenvio não gravar duas vezes.
 */
export function ajustarEstoqueNoBanco(produtoId, modo, quantidade, opId) {
  return supabase.rpc("ajustar_estoque", {
    p_produto_id: produtoId,
    p_modo: modo,
    p_quantidade: quantidade,
    p_op_id: opId,
  });
}

export function baixarEstoqueSubprodutoNoBanco(subprodutoId, qtd, opId) {
  return supabase.rpc("baixar_estoque_subproduto", { p_subproduto_id: subprodutoId, p_qtd: qtd, p_op_id: opId });
}

/**
 * Tempo real do saldo entre aparelhos. `aoMudar` recebe o payload do
 * postgres_changes. Devolve a função que cancela a assinatura.
 * Requer Realtime habilitado na tabela `estoque` (Database, Replication).
 */
export function assinarSaldos(aoMudar) {
  return assinarMudancas("estoque-realtime", { table: "estoque" }, aoMudar);
}
