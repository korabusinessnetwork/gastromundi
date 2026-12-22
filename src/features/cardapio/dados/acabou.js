// Avisos da cozinha de que um produto acabou (rodada 231, migration 20270302).
// A leitura é direta na tabela, com a RLS do estabelecimento; a gravação é só
// pelas duas funções do banco, que conferem a permissão Cozinha e não mexem em
// mais nada do produto.
import { supabase } from "@/lib/supabase";
import { assinarMudancas } from "@/lib/dados/tempoReal";

const TABELA = "produtos_em_falta";

/** Os avisos que ninguém desfez. Os de "só hoje" vencidos vêm junto: quem lê confere (`avisoVale`). */
export function listarAvisosAbertos() {
  return supabase
    .from(TABELA)
    .select("id,produto_id,acabou_em,acabou_por,volta_em,voltou_em")
    .is("voltou_em", null);
}

/** O banco ainda não tem a migration 20270302: o app publicado antes dela vende como sempre. */
export function semTabelaDeAvisos(error) {
  return error?.code === "PGRST205" || error?.code === "42P01";
}

/** "Acabou". `soHoje` falso é "até eu avisar". Devolve o aviso que ficou valendo. */
export function avisarAcabou(produtoId, soHoje) {
  return supabase.rpc("marcar_produto_acabou", { p_produto_id: produtoId, p_so_hoje: soHoje });
}

export function avisarVoltou(produtoId) {
  return supabase.rpc("desmarcar_produto_acabou", { p_produto_id: produtoId });
}

/** Os avisos ao vivo, só do estabelecimento logado. Devolve a função que cancela. */
export function assinarAvisos(aoMudar) {
  return assinarMudancas("acabou-realtime", { table: TABELA }, aoMudar);
}
