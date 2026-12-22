import { supabase } from "@/lib/supabase";
import { isRpcAusente } from "@/features/estoque/regras/estoque";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";
import { lerTokenAuthLocal } from "@/utils/session";

/**
 * Leituras do painel do Jarvas para as perguntas prontas (rodada 217). Só
 * esta camada fala com o Supabase; a tela e o gancho recebem estados.
 *
 * - O retrato do negócio (jarvas_retrato_do_negocio, rodada 221): uma leitura
 *   por abertura do menu ou troca de período. O "agora" nunca vai daqui: o
 *   dia é o do estabelecimento, contado no servidor.
 * - As perguntas livres que restam (jarvas_perguntas_restantes, rodada 222):
 *   só lê, nunca consome.
 * - A contagem de uso do painel (jarvas_contar_uso_do_painel, rodada 222):
 *   canal e id do catálogo, nunca o texto da pessoa; sem esperar e ignorando
 *   erro (fire-and-forget, como o activity_log).
 *
 * Enquanto a rodada 222 não estiver no banco, as duas últimas faltam
 * (isRpcAusente): sem o número, a confirmação diz só que usa uma pergunta
 * livre; sem a contagem, nada acontece e nada aparece na tela.
 */

/**
 * O estabelecimento da pessoa logada, do token da sessão guardado neste
 * navegador: o mesmo que o banco lê (tenant_atual_id()) para o retrato e a
 * função de borda. Serve para o sino só aparecer com o estabelecimento dela
 * carregado (ajuste 2 da revisão), nunca para conceder acesso: quem confere é
 * o servidor.
 * @returns {string|null}
 */
export function estabelecimentoDaSessao() {
  return estabelecimentoDoToken(lerTokenAuthLocal());
}

/** Mais vendidos por período no retrato: os 3 da resposta, com folga. */
export const LIMITE_DE_PRODUTOS_DO_RETRATO = 10;

/** @returns {Promise<{estado: "ok", retrato: object} | {estado: "ausente"} | {estado: "erro"}>} */
export async function lerRetratoDoNegocio() {
  try {
    const { data, error } = await supabase.rpc("jarvas_retrato_do_negocio", { p_limite_produtos: LIMITE_DE_PRODUTOS_DO_RETRATO });
    if (error) return isRpcAusente(error) ? { estado: "ausente" } : { estado: "erro" };
    if (!data || typeof data !== "object" || !data.periodos || typeof data.periodos !== "object") return { estado: "erro" };
    return { estado: "ok", retrato: data };
  } catch {
    return { estado: "erro" };
  }
}

const inteiroNaoNegativo = (v) => Number.isInteger(v) && v >= 0;

/**
 * @returns {Promise<{estado: "ok", liberado: boolean, limite: number, usadas: number, restantes: number, motivo: string|null}
 *   | {estado: "ausente"} | {estado: "erro"}>}
 */
export async function lerPerguntasRestantes() {
  try {
    const { data, error } = await supabase.rpc("jarvas_perguntas_restantes");
    if (error) return isRpcAusente(error) ? { estado: "ausente" } : { estado: "erro" };
    if (!data || typeof data !== "object" || typeof data.liberado !== "boolean") return { estado: "erro" };
    if (![data.limite, data.usadas, data.restantes].every(inteiroNaoNegativo)) return { estado: "erro" };
    const motivo = typeof data.motivo === "string" && data.motivo.trim() ? data.motivo.trim() : null;
    return { estado: "ok", liberado: data.liberado, limite: data.limite, usadas: data.usadas, restantes: data.restantes, motivo };
  } catch {
    return { estado: "erro" };
  }
}

const CANAIS_DO_PAINEL = new Set(["menu", "sugestao", "recusa"]);
const ID_DO_CATALOGO = /^[a-z][a-z0-9_]{0,59}$/;

/**
 * Conta o uso do painel por estabelecimento e por dia (o banco põe o
 * estabelecimento e o dia). Menu e sugestão levam o id da pergunta pronta;
 * recusa vai sem id. Fora disso, não chama o banco.
 * @param {"menu"|"sugestao"|"recusa"} canal
 * @param {string} [pergunta] id do catálogo
 * @returns {Promise<void>}
 */
export async function contarUsoDoPainel(canal, pergunta) {
  if (!CANAIS_DO_PAINEL.has(canal)) return;
  let parametros;
  if (canal === "recusa") {
    if (pergunta !== undefined && pergunta !== null) return;
    parametros = { p_canal: canal };
  } else {
    if (typeof pergunta !== "string" || !ID_DO_CATALOGO.test(pergunta)) return;
    parametros = { p_canal: canal, p_pergunta: pergunta };
  }
  try {
    await supabase.rpc("jarvas_contar_uso_do_painel", parametros);
  } catch {
    // Contagem não bloqueia nem aparece na tela.
  }
}
