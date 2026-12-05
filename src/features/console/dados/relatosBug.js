import { supabase } from "@/lib/supabase";

/**
 * Relatos de bug da equipe de todos os estabelecimentos, para o Console
 * (migration 20261225, RPC `relatos_bug_plataforma`). Só o super-admin lê.
 * Nunca lança: erro volta como `{ data: [], error }`.
 *
 * @returns {Promise<{data: Array<object>, error: object|null}>}
 */
export async function listarRelatosBug() {
  try {
    const { data, error } = await supabase.rpc("relatos_bug_plataforma", { p_limite: 200 });
    if (error) return { data: [], error };
    return { data: Array.isArray(data) ? data : [], error: null };
  } catch (err) {
    return { data: [], error: { message: err?.message ?? "Falha ao carregar os relatos." } };
  }
}

/**
 * O dono aprova ou recusa o plano de correção de um relato.
 *
 * @param {string} id
 * @param {boolean} aprovar
 * @param {string} [obs] o que o dono quer acrescentar ao plano
 * @returns {Promise<{error: object|null}>}
 */
export async function decidirPlanoRelato(id, aprovar, obs = "") {
  if (!id) return { error: { message: "Relato inválido." } };
  try {
    const { error } = await supabase.rpc("decidir_plano_relato", {
      p_id: id,
      p_aprovar: Boolean(aprovar),
      p_obs: String(obs ?? "").trim().slice(0, 600) || null,
    });
    return { error: error ?? null };
  } catch (err) {
    return { error: { message: err?.message ?? "Não deu para gravar a decisão." } };
  }
}

/**
 * O dono pede ajuste no plano: o Claude reescreve com o que ele escreveu e o
 * feedback volta para aprovação (migration 20261228).
 *
 * @param {string} id
 * @param {string} obs o que mudar no plano (obrigatório)
 * @returns {Promise<{error: object|null}>}
 */
export async function pedirAjustePlano(id, obs) {
  const texto = String(obs ?? "").trim().slice(0, 600);
  if (!id) return { error: { message: "Feedback inválido." } };
  if (!texto) return { error: { message: "Escreva o que mudar no plano." } };
  try {
    const { error } = await supabase.rpc("pedir_ajuste_plano_relato", { p_id: id, p_obs: texto });
    return { error: error ?? null };
  } catch (err) {
    return { error: { message: err?.message ?? "Não deu para pedir o ajuste." } };
  }
}
