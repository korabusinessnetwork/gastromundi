// Os pedidos que os clientes mandam pela página da mesa (rodada 310, migration 20270501),
// do lado da equipe. A leitura é direta na tabela, com a RLS do estabelecimento; tudo o
// que grava passa pelas funções do banco, que conferem a permissão.
import { supabase } from "@/lib/supabase";
import { assinarMudancas } from "@/lib/dados/tempoReal";
import { idDoAparelho } from "@/lib/idDoAparelho";

const TABELA = "pedidos_da_mesa";

/** Os que ninguém resolveu. O que já venceu, a regra de leitura do banco não entrega. */
export function listarPedidosDaMesa() {
  return supabase
    .from(TABELA)
    .select("id,mesa,itens,enviado_em,vez,situacao,pego_em,pego_por,pego_aparelho,resolvido_em")
    .eq("situacao", "aberto");
}

/** Os pedidos ao vivo, só do estabelecimento logado. Devolve a função que cancela. */
export function assinarPedidosDaMesa(aoMudar) {
  return assinarMudancas("pedidos-da-mesa-realtime", { table: TABELA }, aoMudar);
}

/** Este aparelho pega o pedido: ao pôr no carrinho, e outra vez ao lançar. */
export function pegarPedido(id) {
  return supabase.rpc("pegar_pedido_da_mesa", { p_id: id, p_aparelho: idDoAparelho() });
}

/** "Não vou lançar": o cliente lê que o garçom vai falar com ele. */
export function recusarPedido(id) {
  return supabase.rpc("recusar_pedido_da_mesa", { p_id: id, p_aparelho: idDoAparelho() });
}

/** A marca do pedido está numa comanda: o banco confere e avisa os outros aparelhos e o cliente. */
export function anotarPedido(id) {
  return supabase.rpc("anotar_pedido_da_mesa", { p_id: id });
}
