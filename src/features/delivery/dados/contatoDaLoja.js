// ──────────────────────────────────────────────────────────────────
// O contato da loja para a vitrine (rodada 250): o WhatsApp do botão "Falar
// com a loja no WhatsApp", no cardápio online e em Meus pedidos.
//
// A vitrine não toca tabela: lê o número pela função pública
// delivery_contato_da_loja (migration 20270308), resolvida pelo slug com a
// mesma regra do cardápio, que devolve só {"whatsapp": "<dígitos>"} ou
// {"whatsapp": null}. Nada além do número sai por ela.
// ──────────────────────────────────────────────────────────────────
import { supabase } from "@/lib/supabase";

/**
 * O WhatsApp da loja (DDD e número, só dígitos), ou null quando ela não
 * cadastrou um. Nunca lança e nunca vira erro na tela: o botão é
 * conveniência, e sem ele o cardápio funciona igual. Também volta null com o
 * banco ainda sem a função (o app sobe antes da migration: PGRST202 do
 * PostgREST ou 42883 do Postgres) e com a rede falhando.
 *
 * @param {string} slug - o estabelecimento da vitrine
 * @returns {Promise<string|null>}
 */
export async function lerWhatsappDaLoja(slug) {
  if (!slug) return null;
  try {
    const { data, error } = await supabase.rpc("delivery_contato_da_loja", { p_slug: slug });
    if (error) return null;
    const numero = data?.whatsapp;
    return typeof numero === "string" && numero ? numero : null;
  } catch {
    return null;
  }
}
