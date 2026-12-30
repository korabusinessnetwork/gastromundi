import { supabase } from "@/lib/supabase";
import { lerComSessaoConferida } from "@/lib/dados/leituraConferida";

/**
 * As fichas técnicas para quem cozinha (rodada 346, migration 20270522): o banco
 * devolve só ingredientes, quantidades, rendimento e preparo, nunca o custo, e
 * recusa quem não tem a permissão Cozinha. Por isso a lista vazia não precisa de
 * outra prova: só vem de uma loja sem ficha.
 *
 * O pedido vai preso ao token conferido: se outra aba entrou em outro
 * estabelecimento, a receita de lá não aparece aqui.
 *
 * @param {string|null|undefined} tenantId - o estabelecimento aberto na tela
 */
export function lerReceitas(tenantId) {
  return lerComSessaoConferida(() => supabase.rpc("fichas_da_cozinha"), tenantId, { vazioSemProva: true });
}

/** O banco ainda não tem a função: a cozinha fica como era, sem receita e sem erro. */
export const bancoSemAReceita = (error) => error?.code === "PGRST202" || error?.code === "42883";
