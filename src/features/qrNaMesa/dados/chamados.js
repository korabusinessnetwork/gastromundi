// Os chamados das mesas pelo QR Code (rodada 301, migration 20270421), do lado da
// equipe. A leitura é direta na tabela, com a RLS do estabelecimento; atender é só
// pela função do banco, que confere a permissão.
import { supabase } from "@/lib/supabase";
import { assinarMudancas } from "@/lib/dados/tempoReal";

const TABELA = "chamados_da_mesa";

/** Os chamados que ninguém atendeu. O que já venceu, a regra de leitura do banco não entrega. */
export function listarChamados() {
  return supabase
    .from(TABELA)
    .select("id,mesa,motivo,vez,chamado_em,esperando_desde,atendido_em,comandas")
    .is("atendido_em", null);
}

/** O banco ainda não tem a migration 20270421: o app publicado antes dela segue como era. */
export function semTabelaDeChamados(error) {
  return error?.code === "PGRST205" || error?.code === "42P01";
}

/** `vez` é a do chamado que a pessoa viu: o banco não encerra um que chegou depois. */
export function atenderChamado({ id, vez }) {
  return supabase.rpc("atender_chamado_da_mesa", { p_id: id, p_vez: vez });
}

/** Os chamados ao vivo, só do estabelecimento logado. Devolve a função que cancela. */
export function assinarChamados(aoMudar) {
  return assinarMudancas("chamados-realtime", { table: TABELA }, aoMudar);
}
