/**
 * Regras da aba Dashboard do Console (pedido do dono, 2026-12-05: "uma aba
 * dashboard aonde vamos ver todas as informações de faturamento e afins").
 *
 * Funções PURAS: o recebido da Kora por mês e a lista do que precisa do dono.
 * Dinheiro sempre em centavos inteiros.
 */

const FUSO = "America/Sao_Paulo";
const ROTULO_MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function anoMes(data) {
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit" })
    .formatToParts(data);
  const ano = partes.find((p) => p.type === "year")?.value;
  const mes = partes.find((p) => p.type === "month")?.value;
  return `${ano}-${mes}`;
}

function mesAnterior(chave, passos = 1) {
  let [ano, mes] = chave.split("-").map(Number);
  mes -= passos;
  while (mes < 1) { mes += 12; ano -= 1; }
  return `${ano}-${String(mes).padStart(2, "0")}`;
}

/**
 * O que entrou de mensalidade, a partir de `assinaturas_pagamentos`.
 * Pagamento estornado não conta. O mês é o de São Paulo.
 *
 * @param {Array<{valor:number|string, confirmado_em:string|null, estornado_em?:string|null}>|null} pagamentos
 * @param {Date} [hoje]
 * @returns {{mesAtualCentavos:number, mesPassadoCentavos:number, anoCentavos:number, porMes:Array<{mes:string, rotulo:string, centavos:number}>}}
 */
export function resumirRecebimentos(pagamentos, hoje = new Date()) {
  const atual = anoMes(hoje);
  const porChave = new Map();
  for (const p of pagamentos ?? []) {
    if (!p?.confirmado_em || p.estornado_em) continue;
    const data = new Date(p.confirmado_em);
    const centavos = Math.round(Number(p.valor) * 100);
    if (Number.isNaN(data.getTime()) || !Number.isFinite(centavos)) continue;
    const chave = anoMes(data);
    porChave.set(chave, (porChave.get(chave) ?? 0) + centavos);
  }

  const porMes = [];
  for (let i = 5; i >= 0; i -= 1) {
    const mes = mesAnterior(atual, i);
    porMes.push({ mes, rotulo: ROTULO_MES[Number(mes.slice(5)) - 1], centavos: porChave.get(mes) ?? 0 });
  }

  const anoAtual = atual.slice(0, 4);
  const anoCentavos = [...porChave].reduce((s, [chave, v]) => (chave.startsWith(anoAtual) ? s + v : s), 0);

  return {
    mesAtualCentavos: porChave.get(atual) ?? 0,
    mesPassadoCentavos: porChave.get(mesAnterior(atual)) ?? 0,
    anoCentavos,
    porMes,
  };
}

function quantidade(v) {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function plural(n, um, varios) {
  return `${n} ${n === 1 ? um : varios}`;
}

/**
 * O que precisa do dono hoje, do mais urgente para o menos, cada item com a
 * aba do Console que resolve. Só entra o que tem quantidade.
 *
 * @param {{cobranca?:number, semVender?:number, parados?:number, pedidosDeConta?:number, feedbacks?:number}} contagens
 * @returns {Array<{chave:string, aba:string, quantidade:number, texto:string}>}
 */
export function montarPendencias({ cobranca, semVender, parados, pedidosDeConta, feedbacks } = {}) {
  const itens = [
    { chave: "cobranca", aba: "planos", quantidade: quantidade(cobranca),
      texto: (n) => `${plural(n, "estabelecimento", "estabelecimentos")} com pagamento atrasado, bloqueado ou sem assinatura` },
    { chave: "parados", aba: "saude", quantidade: quantidade(parados),
      texto: (n) => `${plural(n, "estabelecimento", "estabelecimentos")} com nota fiscal ou impressão parada` },
    { chave: "semVender", aba: "uso", quantidade: quantidade(semVender),
      texto: (n) => `${plural(n, "estabelecimento paga", "estabelecimentos pagam")} e não ${n === 1 ? "está" : "estão"} vendendo` },
    { chave: "pedidosDeConta", aba: "solicitacoes", quantidade: quantidade(pedidosDeConta),
      texto: (n) => `${plural(n, "pedido", "pedidos")} de conta esperando resposta` },
    { chave: "feedbacks", aba: "feedbacks", quantidade: quantidade(feedbacks),
      texto: (n) => `${plural(n, "feedback", "feedbacks")} esperando sua aprovação` },
  ];
  return itens
    .filter((i) => i.quantidade > 0)
    .map((i) => ({ chave: i.chave, aba: i.aba, quantidade: i.quantidade, texto: i.texto(i.quantidade) }));
}
