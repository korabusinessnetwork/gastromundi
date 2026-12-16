import { supabase } from "@/lib/supabase";

/**
 * Resultado do vigia do banco para o Console (migration 20270121, RPC
 * `console_vigia_do_banco`). Só a plataforma lê. Nunca lança: erro volta como
 * `{ data: null, error }`.
 *
 * @returns {Promise<{data: object|null, error: object|null}>}
 */
export async function lerVigiaDoBanco() {
  try {
    const { data, error } = await supabase.rpc("console_vigia_do_banco");
    if (error) return { data: null, error };
    return { data: data ?? null, error: null };
  } catch (err) {
    return { data: null, error: { message: err?.message ?? "Falha ao ler o vigia do banco." } };
  }
}
