// Leituras dos Primeiros passos (rodada 234).

import { supabase } from "@/lib/supabase";
import { obterSessaoAuth } from "@/features/sessao/dados/auth";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";

/**
 * A sessão com que o app vai ler o banco é deste estabelecimento? Com a sessão
 * vencida e sem conseguir renovar, o supabase-js pergunta como visitante, e o
 * banco devolve tudo vazio, sem erro: a mesma resposta de quem nunca vendeu.
 */
export async function sessaoEhDoEstabelecimento(tenantId) {
  const { data } = await obterSessaoAuth();
  return !!tenantId && estabelecimentoDoToken(data?.session?.access_token) === tenantId;
}

/**
 * O cardápio, só com o que a regra do vendável usa. A lista em memória não
 * serve para afirmar "não há produto": ela fica vazia (ou com a do
 * estabelecimento anterior) tanto quando não há produto quanto quando a
 * leitura da abertura falhou. Devolve o `{ data, error }` do Supabase sem
 * interpretar.
 */
export function listarProdutosDoGuia() {
  return supabase.from("products").select("id,category,active,tenant_id");
}
