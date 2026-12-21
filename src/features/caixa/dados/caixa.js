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

/**
 * O caminho de antes da 20270215 (INSERT direto). Só vale enquanto o banco
 * ainda não tem a fechar_caixa: depois dela, o gatilho
 * fechamento_so_pela_funcao recusa o INSERT do app.
 */
export function gravarFechamento(fechamento) {
  return supabase.from("fechamentos").insert({ data: fechamento });
}

/**
 * Abre o caixa pela função do banco (migration 20270215, TD046): ela confere
 * cargo, cadastro e mensalidade, recusa o caixa já aberto e grava o fundo, a
 * sessão (a hora do servidor) e o caixa aberto numa transação só. Devolve
 * `{ aberto, fundo, sessao_aberta_em }`.
 */
export function abrirCaixaNoBanco(fundo) {
  return supabase.rpc("abrir_caixa", { p_fundo: fundo });
}

/**
 * Fecha o caixa pela função do banco (migration 20270215, TD046): ela confere
 * cargo, cadastro e mensalidade, recusa o caixa já fechado e grava o
 * fechamento e o caixa fechado numa transação só, com quem fechou pelo login e
 * a hora do servidor. Devolve `{ fechado, fechamento: { id, created_at, data } }`.
 */
export function fecharCaixaNoBanco(fechamento) {
  return supabase.rpc("fechar_caixa", { p_fechamento: fechamento });
}

/** Só a janela recente: a conta do caixa é sempre da sessão aberta. */
export function listarMovimentosRecentes(limite = 200) {
  // Colunas por extenso, nunca `*`: tabela de caixa é sensível, e o guard
  // caixaMovimentosSqlGuard.test.js confere este trecho.
  return supabase.from("caixa_movimentos").select("id,tipo,valor,motivo,autor,autorizado_por,created_at").order("created_at", { ascending: false }).limit(limite);
}

/**
 * O caminho de antes da 20270210 (INSERT direto). Só vale enquanto o banco
 * ainda não tem a registrar_movimento_caixa: depois dela, o gatilho
 * caixa_movimento_so_pela_funcao recusa o INSERT do app.
 */
export function registrarMovimento(linha) {
  return supabase.from("caixa_movimentos").insert(linha).select("id,tipo,valor,motivo,autor,autorizado_por,created_at").single();
}

/**
 * Sangria e suprimento pela função do banco (migration 20270210, TD036 parte
 * 2): ela confere cargo, caixa aberto, limite e, acima do limite, a senha do
 * gerente ou admin, grava o autor pelo login e quem autorizou pelo dono da
 * senha, e devolve a linha gravada. Não recebe autor nem quem autorizou.
 */
export function registrarMovimentoNoBanco({ tipo, valor, motivo, senha }) {
  return supabase.rpc("registrar_movimento_caixa", {
    p_tipo: tipo,
    p_valor: valor,
    p_motivo: motivo,
    p_senha: senha,
  });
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
export async function cancelarLancamentosDaVenda(vendaId, motivo, { canceladoPor = null, canceladoEm = null } = {}) {
  const resposta = await supabase.rpc("cancelar_lancamentos_da_venda", { p_venda_id: vendaId, p_motivo: motivo });
  if (!funcaoAindaNaoExiste(resposta.error)) return resposta;
  // Enquanto a migration 20270202 não estiver aplicada, a função não existe.
  // O caminho antigo (UPDATE direto) continua valendo para gerente e admin,
  // que têm a regra de UPDATE; para o caixa ele pega zero linhas, e a janela
  // avisa como na rodada 189. `count` diz quantos foram cancelados.
  const { error, count } = await supabase
    .from("lancamentos")
    .update({
      status: "cancelado",
      cancelado_por: canceladoPor,
      cancelado_em: canceladoEm,
      motivo_cancelamento: motivo,
    }, { count: "exact" })
    .eq("venda_id", vendaId);
  return { data: error ? null : (count ?? 0), error };
}

// O PostgREST responde PGRST202 e o Postgres 42883 para função que o banco
// ainda não tem (mesmo critério de isRpcAusente, em estoque.js). O cancelamento
// da venda usa também (TD035), para cair no caminho de antes da 20270203.
export function funcaoAindaNaoExiste(error) {
  return error?.code === "PGRST202" || error?.code === "42883";
}

/** Caixa aberto, fundo e início da sessão, como estão no banco agora (D-12). */
export function lerEstadoDoCaixa() {
  return supabase.from("config").select("key,value").in("key", ["caixa_aberto", "fundo_atual", "sessao_aberta_em"]);
}
