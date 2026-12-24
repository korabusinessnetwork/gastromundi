// ──────────────────────────────────────────────────────────────────
// O que o cliente vê no cardápio online, lido do banco (rodada 291, g9).
//
// O painel do delivery perguntava só à chave do site se um item estava no
// ar. A vitrine (cardapio_publico) tira também o produto desabilitado no
// PDV, o que acabou, o combo com produto ou subproduto desativado e o sem
// preço. Esta leitura usa a mesma função pública da vitrine, que o app já
// pode chamar (GRANT a anon e authenticated, 20270307), e devolve só os ids.
// É informação pública por natureza: o mesmo que o cliente lê.
// ──────────────────────────────────────────────────────────────────
import { supabase } from "@/lib/supabase";
import { idsDaVitrine } from "../regras/noSiteDoDelivery";

/**
 * @param {string} slug - o slug da loja (tenant.slug), o mesmo da prévia
 * @returns {Promise<{ data: {produtos: Set<string>, combos: Set<string>}|null, error: object|null }>}
 */
export async function lerVitrineDoDelivery(slug) {
  if (!slug) return { data: null, error: null };
  try {
    const { data, error } = await supabase.rpc("cardapio_publico", { p_slug: slug });
    if (error) return { data: null, error };
    return { data: idsDaVitrine(data), error: null };
  } catch (error) {
    return { data: null, error };
  }
}
