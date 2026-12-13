// Aviso ao Sentry quando uma função do servidor falha (I-06 e I-07 da revisão
// de 2026-12). Antes o erro ficava só no log do Supabase, que ninguém olha.
//
// Envio mínimo, sem SDK: um POST com o evento no formato de envelope do
// Sentry. Sem SENTRY_DSN configurado nas funções, não envia nada.
//
// Privacidade: vai só o nome da função, o tipo, a mensagem e a pilha do erro,
// cortados e sem e-mail nem número longo (CPF, CNPJ, cartão). Nada do pedido,
// do usuário ou do estabelecimento. Regras puras testadas em
// src/lib/sentryServidor.test.js.

export type DsnSentry = { dsn: string; chave: string; endereco: string };

export function lerDsnSentry(dsn: string | undefined | null): DsnSentry | null {
  try {
    const u = new URL(String(dsn ?? ""));
    const projeto = u.pathname.replace(/^\/+|\/+$/g, "");
    if (u.protocol !== "https:" || !u.username || !/^\d+$/.test(projeto)) return null;
    return {
      dsn: String(dsn),
      chave: u.username,
      endereco: `https://${u.host}/api/${projeto}/envelope/?sentry_key=${u.username}&sentry_version=7`,
    };
  } catch {
    return null;
  }
}

const EMAIL = /[^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+/g;
const NUMERO_LONGO = /\d[\d.\-/ ]{9,}\d/g;

export function limparTextoSentry(texto: unknown, max: number): string {
  return String(texto ?? "").replace(EMAIL, "[removido]").replace(NUMERO_LONGO, "[removido]").slice(0, max);
}

function novoId(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

export function montarEnvelopeSentry(
  alvo: DsnSentry,
  funcao: string,
  erro: unknown,
  { agora = new Date(), id = novoId() }: { agora?: Date; id?: string } = {},
): string {
  const e = erro instanceof Error ? erro : null;
  const evento = {
    event_id: id,
    timestamp: agora.getTime() / 1000,
    platform: "javascript",
    level: "error",
    environment: "producao",
    tags: { funcao: limparTextoSentry(funcao, 60) },
    exception: {
      values: [{
        type: limparTextoSentry(e?.name ?? "Error", 60),
        value: limparTextoSentry(e ? e.message : erro, 500),
      }],
    },
    extra: { pilha: limparTextoSentry(e?.stack ?? "", 4000) },
  };
  return [
    JSON.stringify({ event_id: id, sent_at: agora.toISOString(), dsn: alvo.dsn }),
    JSON.stringify({ type: "event" }),
    JSON.stringify(evento),
  ].join("\n");
}

/**
 * Avisa o Sentry, sem esperar e sem nunca lançar: falhar ao avisar não pode
 * atrapalhar a resposta da função.
 */
export function avisarSentry(funcao: string, erro: unknown): void {
  try {
    const alvo = lerDsnSentry(Deno.env.get("SENTRY_DSN"));
    if (!alvo) return;
    const envio = fetch(alvo.endereco, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope" },
      body: montarEnvelopeSentry(alvo, funcao, erro),
      signal: AbortSignal.timeout(3000),
    }).catch(() => {});
    // No Supabase, segura a função viva até o aviso sair.
    const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
    runtime?.waitUntil?.(envio);
  } catch {
    // Sem aviso, segue: o log da função continua tendo o detalhe.
  }
}
