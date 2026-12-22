// Chave Pix do estabelecimento (migration 20270301, rodada 230): leitura,
// gravação pelas funções do banco e a cópia guardada no aparelho.
//
// Gravar é só pela função, nunca direto na tabela: é o banco que confere o
// administrador ativo e registra quem trocou, porque quem troca a chave desvia
// o dinheiro.

import { supabase } from "@/lib/supabase";
import { lerSnapshot, salvarSnapshot } from "@/lib/offline/snapshot";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";
import { lerTokenAuthLocal } from "@/utils/session";

/**
 * @typedef {{ tenant_id: string, tipo: string, chave: string, nome: string, cidade: string }} ChavePix
 */

/**
 * A chave Pix do estabelecimento do login, ou `data: null` quando não há
 * nenhuma cadastrada. Nunca lança: falha vem em `error`.
 *
 * @returns {Promise<{ data: ChavePix|null, error: object|null }>}
 */
export async function lerChavePix() {
  try {
    const { data, error } = await supabase.from("chave_pix").select("tenant_id,tipo,chave,nome,cidade").limit(1);
    return error ? { data: null, error } : { data: data?.[0] ?? null, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * As mudanças da chave, da mais nova para a mais velha (só o administrador lê).
 * `antesDe` é o id da última já mostrada, para pedir as mais antigas. Nunca
 * lança: falha vem em `error`.
 *
 * @param {{ limite: number, antesDe?: number|null }} p
 */
export async function listarTrocasDaChavePix({ limite, antesDe = null }) {
  try {
    let consulta = supabase
      .from("chave_pix_trocas")
      .select("id,acao,tipo,chave,nome,tipo_antes,chave_antes,quem,quem_nome,quando");
    if (antesDe !== null) consulta = consulta.lt("id", antesDe);
    return await consulta.order("id", { ascending: false }).limit(limite);
  } catch (error) {
    return { data: null, error };
  }
}

/** Cadastra ou troca a chave. Devolve `{ mudou, tipo, chave, nome, cidade }`. */
export function salvarChavePix({ tipo, chave, nome, cidade }) {
  return supabase.rpc("salvar_chave_pix", { p_tipo: tipo, p_chave: chave, p_nome: nome, p_cidade: cidade });
}

/** Remove a chave: o caixa volta a cobrar em Pix sem QR Code. Devolve `{ removida }`. */
export function removerChavePix() {
  return supabase.rpc("remover_chave_pix");
}

// ── Cópia no aparelho, para cobrar sem internet ───────────────────
// Carimbada com o estabelecimento do token, como a cópia dos grupos de escolha
// (rodada 195): sem login conhecido não guarda nem lê, e um estabelecimento
// nunca lê a do outro. A chave Pix não é segredo (todo cliente que paga a vê).

export const CHAVE_COPIA_CHAVE_PIX = "kora.copia.chavePix.v1";

const storagePadrao = () => (typeof window !== "undefined" ? window.localStorage : null);

/**
 * Guarda a última leitura boa. `null` (sem chave cadastrada) também é uma
 * leitura boa: apaga a chave que estava guardada.
 *
 * @param {ChavePix|null} chavePix
 * @returns {boolean} se guardou
 */
export function guardarCopiaDaChavePix(chavePix, storage = storagePadrao()) {
  const tenantId = estabelecimentoDoToken(lerTokenAuthLocal());
  if (!tenantId || !storage) return false;
  if (chavePix && chavePix.tenant_id !== tenantId) return false;
  return salvarSnapshot(storage, { chavePix }, tenantId, CHAVE_COPIA_CHAVE_PIX);
}

/** @returns {ChavePix|null} a última chave lida deste estabelecimento neste aparelho */
export function lerCopiaDaChavePix(storage = storagePadrao()) {
  const tenantId = estabelecimentoDoToken(lerTokenAuthLocal());
  if (!tenantId || !storage) return null;
  const copia = lerSnapshot(storage, tenantId, CHAVE_COPIA_CHAVE_PIX)?.chavePix;
  return copia && typeof copia === "object" && copia.tenant_id === tenantId ? copia : null;
}
