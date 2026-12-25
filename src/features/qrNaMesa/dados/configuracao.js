// A configuração do QR Code na mesa (rodada 301, migration 20270421): só a gestão. A
// gravação e os códigos passam por funções do banco, que conferem o cadastro na hora.
import { supabase } from "@/lib/supabase";

/** Ligado ou não, e as categorias escolhidas. Sem linha (`data` null): nunca configurado. */
export function lerConfigDoQr() {
  return supabase.from("mesa_qr_config").select("ligado,categorias").maybeSingle();
}

/**
 * O cliente pode mandar pedido pela página da mesa? (rodada 310, migration 20270501). Lida à
 * parte: no banco sem a coluna, só esta leitura falha, e o resto do painel é o de antes.
 */
export function lerPedidoPelaMesa() {
  return supabase.from("mesa_qr_config").select("aceita_pedidos").maybeSingle();
}

export function salvarPedidoPelaMesa(ligado) {
  return supabase.rpc("salvar_pedido_pela_mesa", { p_ligado: ligado });
}

/** `categorias` null mantém as escolhidas. Devolve como ficou. */
export function salvarConfigDoQr(ligado, categorias) {
  return supabase.rpc("salvar_qr_da_mesa", { p_ligado: ligado, p_categorias: categorias });
}

/** O cardápio do salão com todas as categorias, como o cliente veria cada uma. */
export function lerPreviaDoCardapio() {
  return supabase.rpc("previa_do_cardapio_da_mesa");
}

/** `[{ mesa, codigo }]`, criando o das mesas que ainda não têm. */
export function lerCodigosDasMesas() {
  return supabase.rpc("codigos_das_mesas");
}

/** O QR Code impresso antes para de funcionar na hora. */
export function trocarCodigoDaMesa(mesa) {
  return supabase.rpc("trocar_codigo_da_mesa", { p_mesa: mesa });
}

/** O banco ainda não tem a migration 20270421. */
export function semQrNoBanco(error) {
  return ["PGRST205", "42P01", "PGRST202", "42883"].includes(error?.code);
}
