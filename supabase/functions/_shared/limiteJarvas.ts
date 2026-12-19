// Limite diário de perguntas ao Jarvas (migration 20261230_jarvas_limite_diario.sql).
// Regra pura, testada em src/features/jarvas/regras/limiteJarvas.test.js.

export type CotaJarvas = { permitido?: boolean; motivo?: string; usadas?: number; limite?: number; tenant_id?: string; dia?: string } | null;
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

/**
 * Quando a IA falha depois de a pergunta ter sido contada, a pergunta volta.
 * Devolve os parâmetros de jarvas_devolver_pergunta (migration 20270120), ou
 * null quando não houve contagem a estornar (recusa, ou banco sem a versão
 * que informa estabelecimento e dia).
 */
export function devolucaoDaPergunta(cota: CotaJarvas): { p_tenant: string; p_dia: string } | null {
  const c = cota;
  if (!c?.permitido) return null;
  if (typeof c.tenant_id !== "string" || typeof c.dia !== "string") return null;
  return { p_tenant: c.tenant_id, p_dia: c.dia };
}

// ── Contexto e modelo (S-14, I-11) ──────────────────────────────────────

/**
 * Modelo padrão do assistente (rodada 216): Claude Haiku 5.5. O id não leva
 * data; o JARVAS_MODEL só troca dentro da família Haiku.
 */
export const MODELO_JARVAS_PADRAO = "claude-haiku-5-5";

/**
 * I-11: um JARVAS_MODEL fora da família Haiku multiplicaria o custo por pergunta.
 * Rodada 216: e só Haiku 5.5 ou mais novo, porque o pedido manda `effort` e o
 * lembrete das regras como mensagem de sistema no meio da conversa, e o Haiku
 * 4.5 recusa os dois com 400. Um segredo antigo apontando para o 4.5 cai no
 * padrão em vez de derrubar toda pergunta.
 */
export function modeloDoJarvas(doAmbiente: string | undefined | null): string {
  const m = String(doAmbiente ?? "").trim();
  const versao = /^claude-haiku-(\d{1,2})(?:-(\d{1,2}))?$/.exec(m);
  if (!versao) return MODELO_JARVAS_PADRAO;
  const maior = Number(versao[1]);
  const menor = Number(versao[2] ?? 0);
  return maior > 5 || (maior === 5 && menor >= 5) ? m : MODELO_JARVAS_PADRAO;
}

type LinhaEstoque = { produto_id: unknown; quantidade: unknown; minimo: unknown };

/**
 * S-14: o contexto leva só o estoque que precisa de atenção (no mínimo ou
 * abaixo), com teto de linhas. Mandar o estoque inteiro gastava tokens à toa
 * e, num cardápio grande, estourava o tamanho da pergunta.
 */
export function estoqueParaJarvas(
  estoque: LinhaEstoque[] | null | undefined,
  nomesPorId: Record<string, string>,
  limite = 30,
): Record<string, { quantidade: number; minimo: number }> {
  const saida: Record<string, { quantidade: number; minimo: number }> = {};
  for (const e of estoque ?? []) {
    if (Object.keys(saida).length >= limite) break;
    const quantidade = Number(e.quantidade);
    const minimo = Number(e.minimo);
    if (!Number.isFinite(quantidade) || !Number.isFinite(minimo) || quantidade > minimo) continue;
    saida[nomesPorId[String(e.produto_id)] ?? String(e.produto_id)] = { quantidade, minimo };
  }
  return saida;
}
