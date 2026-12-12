/**
 * Regras puras da recarga da assinatura (Minha assinatura). Sem Deno e sem
 * import por URL, para o Vitest carregar direto
 * (`src/features/assinatura/regras/recarga.test.js`).
 */

import { PACOTE_KORA, periodoDaAssinatura, precoDoPeriodoCentavos } from "./pacoteKora.js";
import { FORMAS_RECARGA, type FormaRecarga, type PagamentoDetalhado } from "./pagamento.ts";

export const PREFIXO_RECARGA = "recarga:";

export interface PlanoRecarga {
  meses: number;
  forma: FormaRecarga;
  /** Um mês no cartão: assinatura mensal que renova sozinha até cancelar. */
  recorrente: boolean;
  valorCentavos: number;
  descricao: string;
}

/** O que a escolha da tela vira na cobrança, ou o erro para mostrar. */
export function planejarRecarga(
  { meses, forma }: { meses: unknown; forma: unknown },
  precoMensal: number = PACOTE_KORA.precoMensal,
): { ok: true; plano: PlanoRecarga } | { ok: false; campo: string; mensagem: string } {
  const periodo = periodoDaAssinatura(meses);
  if (!periodo) return { ok: false, campo: "meses", mensagem: "Escolha por quanto tempo: 1 mês, 3 meses, 6 meses ou 1 ano." };
  if (!FORMAS_RECARGA.includes(forma as FormaRecarga)) {
    return { ok: false, campo: "forma", mensagem: "Escolha como quer pagar: Pix, cartão de crédito, débito ou boleto." };
  }
  const valorCentavos = precoDoPeriodoCentavos(periodo.meses, precoMensal) as number;
  const recorrente = periodo.meses === 1 && forma === "cartao";
  const descricao = recorrente
    ? `${PACOTE_KORA.nome}, mensalidade no cartão`
    : `${PACOTE_KORA.nome}, ${periodo.rotulo} de uso${periodo.desconto ? ` com ${Math.round(periodo.desconto * 100)}% de desconto` : ""}`;
  return { ok: true, plano: { meses: periodo.meses, forma: forma as FormaRecarga, recorrente, valorCentavos, descricao } };
}

export interface CobrancaRecarga {
  id: string;
  tenant_id: string;
  meses: number;
  forma: string;
  recorrente: boolean;
  valor: number | string;
}

export interface CadastroPago {
  id: string;
  tenant_id: string | null;
  situacao: string;
  cobranca_id: string | null;
}

export interface Credito {
  tenantId: string;
  meses: number;
  /** Valor em reais. */
  valor: number;
  metodo: string;
}

/** O id da nossa cobrança dentro da referência "recarga:<uuid>", ou null. */
export function idDaRecarga(referencia: string | null | undefined): string | null {
  const r = String(referencia ?? "");
  return r.startsWith(PREFIXO_RECARGA) && r.length > PREFIXO_RECARGA.length ? r.slice(PREFIXO_RECARGA.length) : null;
}

/**
 * Quantos meses um pagamento CONFIRMADO dá, e a quem. Duas origens:
 *   - recarga feita em Minha assinatura (referência "recarga:<id>"): os meses
 *     do pedido; na assinatura recorrente, um mês por pagamento;
 *   - a assinatura mensal do cadastro pelo site (referência = id do cadastro):
 *     um mês por pagamento, menos o primeiro, que já foi o que criou o
 *     estabelecimento com 30 dias.
 * Pagamento não confirmado, ou de origem desconhecida, não dá nada.
 */
export function decidirCredito(
  pagamento: PagamentoDetalhado,
  { cobranca = null, cadastro = null }: { cobranca?: CobrancaRecarga | null; cadastro?: CadastroPago | null } = {},
): Credito | null {
  if (!pagamento || pagamento.situacao !== "paga") return null;
  const valorPago = Number(pagamento.valor) > 0 ? Number(pagamento.valor) : 0;

  // Rodada 1.1 da revisão (R-10): o valor pago tem de cobrir a cobrança, em
  // centavos. Pagamento menor (cobrança editada no painel do gateway, parcial,
  // desconto aplicado lá) não libera o período; fica para conferência.
  const centavos = (v: unknown) => Math.round(Number(v) * 100);

  if (cobranca && idDaRecarga(pagamento.referencia) === cobranca.id) {
    if (!cobranca.tenant_id || valorPago <= 0) return null;
    if (centavos(valorPago) < centavos(cobranca.valor)) return null;
    return { tenantId: cobranca.tenant_id, meses: cobranca.recorrente ? 1 : Number(cobranca.meses), valor: valorPago, metodo: `online:${cobranca.forma}` };
  }

  if (cadastro && pagamento.referencia === cadastro.id) {
    if (cadastro.situacao !== "pronto" || !cadastro.tenant_id) return null;
    if (pagamento.id === cadastro.cobranca_id) return null;
    if (valorPago <= 0) return null;
    if (centavos(valorPago) < (precoDoPeriodoCentavos(1) ?? 0)) return null;
    return { tenantId: cadastro.tenant_id, meses: 1, valor: valorPago, metodo: "online:assinatura" };
  }

  return null;
}

// ── Cancelamento (pedido do dono, 2026-12-06) ─────────────────────────
// Até 7 dias úteis depois do pagamento, cancelar devolve o dinheiro e tira os
// dias. Depois disso, cancelar só desliga a renovação: o sistema funciona até
// o fim do que já foi pago, sem devolução. Dia útil é segunda a sexta, no
// calendário de Brasília; feriado ainda conta como dia útil.

export const DIAS_UTEIS_PARA_DEVOLVER = 7;

function diaEmBrasilia(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

/** O último dia (AAAA-MM-DD, Brasília) em que ainda dá para pedir a devolução. */
export function prazoDeDevolucao(pagoEm: string | Date): string | null {
  const inicio = new Date(pagoEm);
  if (Number.isNaN(inicio.getTime())) return null;
  const dia = new Date(`${diaEmBrasilia(inicio)}T12:00:00Z`);
  let uteis = 0;
  while (uteis < DIAS_UTEIS_PARA_DEVOLVER) {
    dia.setUTCDate(dia.getUTCDate() + 1);
    const semana = dia.getUTCDay();
    if (semana !== 0 && semana !== 6) uteis += 1;
  }
  return dia.toISOString().slice(0, 10);
}

/** Ainda está dentro dos 7 dias úteis para devolver? */
export function podeDevolver(pagoEm: string | Date, agora: Date = new Date()): boolean {
  const prazo = prazoDeDevolucao(pagoEm);
  return !!prazo && diaEmBrasilia(agora) <= prazo;
}
