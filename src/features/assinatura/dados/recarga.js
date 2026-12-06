import { supabase } from "@/lib/supabase";

/**
 * Recarga da assinatura (Minha assinatura). Única camada que fala com a Edge
 * Function `assinatura-recarga`. Nenhuma função lança: devolvem `{ ok, ... }`
 * com a frase pronta para a tela.
 */

const FUNCAO = "assinatura-recarga";
const ERRO_REDE = "Não conseguimos falar com o servidor agora. Confira a internet e tente de novo.";

async function chamar(corpo) {
  try {
    const { data, error } = await supabase.functions.invoke(FUNCAO, { body: corpo });
    if (!error) return { ok: true, ...(data ?? {}) };
    const resposta = error.context;
    if (resposta && typeof resposta.json === "function") {
      const lido = await resposta.json().catch(() => null);
      if (lido) return { ok: false, codigo: lido.erro, campo: lido.campo, erro: lido.mensagem || ERRO_REDE };
    }
    return { ok: false, erro: ERRO_REDE };
  } catch {
    return { ok: false, erro: ERRO_REDE };
  }
}

/** Dias que restam, cobrança em aberto e renovação automática. */
export function situacaoDaRecarga() {
  return chamar({ acao: "situacao" });
}

/** Cria a cobrança do período e forma escolhidos. */
export function pagarRecarga({ meses, forma, documento }) {
  return chamar({ acao: "pagar", meses, forma, documento: documento ? String(documento).replace(/\D/g, "") : undefined });
}

/** Confere no gateway se a cobrança em aberto foi paga. */
export function conferirRecarga() {
  return chamar({ acao: "confirmar" });
}

/** Desliga a renovação automática no cartão. */
export function cancelarRenovacao() {
  return chamar({ acao: "cancelar_renovacao" });
}

/** Cancela a assinatura: devolve se estiver nos 7 dias úteis, senão só desliga a renovação. */
export function cancelarAssinatura() {
  return chamar({ acao: "cancelar" });
}
