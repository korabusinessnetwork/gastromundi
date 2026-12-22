import { supabase } from "@/lib/supabase";

/**
 * Cliente do assistente conversacional do Jarvas (fase 5).
 * Chama a Edge Function `jarvas-assistente`, que agrega os dados do
 * negócio no servidor e consulta o LLM — a chave da API nunca chega aqui.
 * Disponível para quem o estabelecimento deixa usar o Jarvas: a gerência e,
 * com "Toda a equipe" (20270227), caixa e garçom; a function e o banco
 * conferem o cargo e a permissão.
 */

const EDGE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/jarvas-assistente`;

/**
 * Rodada 217: a resposta traz quantas perguntas livres restam no dia
 * (`restantes`, da rodada 221; null quando a função não manda) e o erro traz o
 * status, para a tela travar só o botão de perguntar no limite (429) e
 * oferecer "Tentar de novo" só quando adianta. Sem conexão, o status é null.
 * @param {string} pergunta
 * @param {Array<{papel: "usuario"|"jarvas", texto: string}>} [historico] - o histórico curto da conversa com a IA
 * @returns {Promise<{resposta: string, restantes: number|null} | {error: string, status: number|null}>}
 */
export async function perguntarAoJarvas(pergunta, historico = []) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(EDGE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${session?.access_token}`,
        "apikey": import.meta.env.VITE_SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ pergunta, historico }),
    });
    const json = await res.json();
    if (!res.ok) return { error: json.error ?? "Erro ao consultar o Jarvas.", status: typeof res.status === "number" ? res.status : null };
    const restantes = Number.isInteger(json.restantes) && json.restantes >= 0 ? json.restantes : null;
    return { resposta: json.resposta, restantes };
  } catch {
    return { error: "Sem conexão com o assistente. Tente novamente.", status: null };
  }
}
