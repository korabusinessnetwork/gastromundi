// Leitura dos Primeiros passos (rodada 234). Devolve o `{ data, error }` do
// Supabase sem interpretar.

import { supabase } from "@/lib/supabase";

/**
 * O cardápio, só com o que a regra do vendável usa. A lista em memória não
 * serve para afirmar "não há produto": ela fica vazia (ou com a do
 * estabelecimento anterior) tanto quando não há produto quanto quando a
 * leitura da abertura falhou.
 */
export function listarProdutosDoGuia() {
  return supabase.from("products").select("id,category,active,tenant_id");
}
