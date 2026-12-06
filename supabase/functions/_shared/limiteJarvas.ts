// Limite diário de perguntas ao Jarvas (migration 20261230_jarvas_limite_diario.sql).
// Regra pura, testada em src/features/jarvas/regras/limiteJarvas.test.js.

export type CotaJarvas = { permitido?: boolean; motivo?: string; usadas?: number; limite?: number } | null;
export type ErroRpc = { code?: string; message?: string } | null;

/** Códigos de "a função não existe": a migration ainda não foi aplicada. */
const FUNCAO_AUSENTE = new Set(["PGRST202", "42883"]);

/**
 * Decide se a pergunta segue, a partir da resposta de `jarvas_consumir_pergunta`.
 * Sem a função no banco (migration pendente), segue como antes do limite.
 * Erro de outro tipo recusa: sem saber o uso, não se gasta com a IA.
 */
export function decidirCotaJarvas(cota: CotaJarvas, erro: ErroRpc): { segue: true } | { segue: false; status: number; mensagem: string } {
  if (erro) {
    if (erro.code && FUNCAO_AUSENTE.has(erro.code)) return { segue: true };
    return { segue: false, status: 503, mensagem: "Não deu para conferir as perguntas de hoje agora. Tente de novo em instantes." };
  }
  if (cota?.permitido) return { segue: true };
  if (cota?.motivo === "sem_estabelecimento") {
    return { segue: false, status: 403, mensagem: "O assistente só responde dentro de um estabelecimento." };
  }
  const limite = Number(cota?.limite) || 0;
  if (limite <= 0) {
    return { segue: false, status: 429, mensagem: "O plano do estabelecimento não inclui perguntas ao Jarvas." };
  }
  return {
    segue: false,
    status: 429,
    mensagem: `O estabelecimento já fez as ${limite} perguntas de hoje que o plano inclui. Amanhã libera de novo.`,
  };
}
