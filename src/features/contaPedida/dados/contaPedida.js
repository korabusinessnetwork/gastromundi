// Pedidos de conta das mesas (rodada 252, migration 20270312). A leitura é
// direta na tabela, com a RLS do estabelecimento; a gravação é só pelas duas
// funções do banco, que conferem a permissão e não mexem na comanda.
import { supabase } from "@/lib/supabase";
import { assinarMudancas } from "@/lib/dados/tempoReal";

const TABELA = "pedidos_de_conta";

/**
 * Os pedidos que ninguém encerrou. Vem junto o de comanda que já fechou: quem
 * lê confere se ela ainda está aberta (`contasDasComandas`).
 */
export function listarPedidosDeConta() {
  return supabase
    .from(TABELA)
    .select("id,comanda_id,origem,pedido_em,pedido_por,itens_no_pedido,encerrado_em")
    .is("encerrado_em", null);
}

/** Como terminou o último pedido desta comanda, para a folha do celular. Sem pedido encerrado, `data` é null. */
export function lerUltimoDesfecho(comandaId) {
  return supabase
    .from(TABELA)
    .select("id,comanda_id,pedido_em,encerrado_em,desfecho")
    .eq("comanda_id", comandaId)
    .not("encerrado_em", "is", null)
    .order("encerrado_em", { ascending: false })
    .limit(1)
    .maybeSingle();
}

/** O banco ainda não tem a migration 20270312: o app publicado antes dela segue como era. */
export function semTabelaDeContas(error) {
  return error?.code === "PGRST205" || error?.code === "42P01";
}

/** Avisa o caixa. Devolve o pedido que ficou valendo, que pode ser o de outro garçom. */
export function pedirContaNoBanco(comandaId) {
  return supabase.rpc("pedir_conta", { p_comanda_id: comandaId });
}

/** `desfecho`: "entregue" (só quem tem a Frente de Caixa) ou "cancelado". */
export function encerrarPedidoDeConta(pedidoId, desfecho) {
  return supabase.rpc("encerrar_pedido_de_conta", { p_pedido_id: pedidoId, p_desfecho: desfecho });
}

/** Os pedidos ao vivo, só do estabelecimento logado. Devolve a função que cancela. */
export function assinarPedidosDeConta(aoMudar) {
  return assinarMudancas("contas-realtime", { table: TABELA }, aoMudar);
}
