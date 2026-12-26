// Dashboard do proprietário, regras puras: períodos, comparações, meta, e as
// listas da coluna "ao vivo". Sem rede e sem tela, por isso tudo tem teste.

import { tempoDaComanda } from "@/features/comandas/regras/tempoDaComanda";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { totalItensAtivos } from "@/features/comandas/regras/comandaItens";
import { classificarEstoque } from "@/features/estoque/regras/estoqueSituacao";

const DIA_MS = 24 * 60 * 60 * 1000;

const inicioDoDia = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const somarDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

/** Os períodos dos botões do topo. `fim` é exclusivo. */
export const PERIODOS = [
  { id: "hoje", rotulo: "Hoje" },
  { id: "ontem", rotulo: "Ontem" },
  { id: "semana", rotulo: "Esta semana" },
  { id: "mes", rotulo: "Este mês" },
];

/**
 * Janela do período e a janela com que ele é comparado, com o mesmo tempo
 * corrido: às 15h, "hoje" se compara com o mesmo dia da semana passada até as
 * 15h, nunca com o dia inteiro.
 */
export function janelasDoPeriodo(tipo, agora = new Date()) {
  const hoje = inicioDoDia(agora);
  const corrido = agora.getTime() - hoje.getTime();
  if (tipo === "ontem") {
    const inicio = somarDias(hoje, -1);
    return {
      atual: { inicio, fim: hoje },
      comparacao: { inicio: somarDias(inicio, -7), fim: somarDias(hoje, -7) },
      rotuloComparacao: "que o mesmo dia da semana anterior",
    };
  }
  if (tipo === "semana") {
    const desdeSegunda = (hoje.getDay() + 6) % 7; // segunda = 0
    const inicio = somarDias(hoje, -desdeSegunda);
    const decorrido = agora.getTime() - inicio.getTime();
    const inicioAnt = somarDias(inicio, -7);
    return {
      atual: { inicio, fim: agora },
      comparacao: { inicio: inicioAnt, fim: new Date(inicioAnt.getTime() + decorrido) },
      rotuloComparacao: "que a semana passada até agora",
    };
  }
  if (tipo === "mes") {
    const inicio = new Date(agora.getFullYear(), agora.getMonth(), 1);
    const inicioAnt = new Date(agora.getFullYear(), agora.getMonth() - 1, 1);
    const diasNoMesAnt = new Date(agora.getFullYear(), agora.getMonth(), 0).getDate();
    const dia = Math.min(agora.getDate(), diasNoMesAnt);
    const fimAnt = new Date(inicioAnt.getFullYear(), inicioAnt.getMonth(), dia);
    fimAnt.setTime(fimAnt.getTime() + corrido);
    return {
      atual: { inicio, fim: agora },
      comparacao: { inicio: inicioAnt, fim: fimAnt },
      rotuloComparacao: "que o mês passado até o mesmo dia",
    };
  }
  // hoje
  const inicioAnt = somarDias(hoje, -7);
  return {
    atual: { inicio: hoje, fim: agora },
    comparacao: { inicio: inicioAnt, fim: new Date(inicioAnt.getTime() + corrido) },
    rotuloComparacao: `que ${["o último domingo", "a última segunda", "a última terça", "a última quarta", "a última quinta", "a última sexta", "o último sábado"][hoje.getDay()]}`,
  };
}

/** O mês corrente inteiro, do dia 1 ao primeiro dia do mês seguinte. */
export function janelaDoMes(agora = new Date()) {
  return {
    inicio: new Date(agora.getFullYear(), agora.getMonth(), 1),
    fim: new Date(agora.getFullYear(), agora.getMonth() + 1, 1),
  };
}

/** Os `n` dias inteiros anteriores do mesmo dia da semana do dia de referência. */
export function diasAnterioresDoMesmoDia(referencia, n = 4) {
  const base = inicioDoDia(referencia);
  return Array.from({ length: n }, (_, i) => {
    const inicio = somarDias(base, -7 * (i + 1));
    return { inicio, fim: somarDias(inicio, 1) };
  });
}

/** Variação percentual arredondada; sem base de comparação, null. */
export function variacao(atual, anterior) {
  const a = Number(atual) || 0;
  const b = Number(anterior) || 0;
  if (b <= 0) return null;
  const pct = Math.round(((a - b) / b) * 100);
  return { pct: Math.abs(pct), sentido: pct > 0 ? "mais" : pct < 0 ? "menos" : "igual" };
}

/** Série de 24 horas (0 a 23) a partir do `por_hora` do relatório. */
export function serieDeHoras(porHora) {
  const serie = Array.from({ length: 24 }, () => 0);
  for (const h of Array.isArray(porHora) ? porHora : []) {
    const i = Number(h?.hora);
    if (Number.isInteger(i) && i >= 0 && i < 24) serie[i] += Number(h?.total) || 0;
  }
  return serie;
}

/** Média hora a hora de várias séries de 24 horas. */
export function mediaDasSeries(series) {
  const lista = (Array.isArray(series) ? series : []).filter(Array.isArray);
  if (lista.length === 0) return null;
  return Array.from({ length: 24 }, (_, i) => lista.reduce((s, x) => s + (Number(x[i]) || 0), 0) / lista.length);
}

/** Faixa de horas a mostrar no gráfico: do primeiro ao último horário com venda, no mínimo das 7h às 22h. */
export function faixaDeHoras(...series) {
  let min = 7;
  let max = 22;
  for (const s of series) {
    (s ?? []).forEach((v, i) => { if (v > 0) { min = Math.min(min, i); max = Math.max(max, i); } });
  }
  return { de: min, ate: max };
}

/** Um valor por dia do mês, do dia 1 ao último, a partir do `por_dia` ("YYYY-MM-DD"). */
export function serieDoMes(porDia, agora = new Date()) {
  const dias = new Date(agora.getFullYear(), agora.getMonth() + 1, 0).getDate();
  const serie = Array.from({ length: dias }, () => 0);
  const prefixo = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}-`;
  for (const d of Array.isArray(porDia) ? porDia : []) {
    const dia = String(d?.dia ?? "");
    if (!dia.startsWith(prefixo)) continue;
    const n = Number(dia.slice(8, 10));
    if (n >= 1 && n <= dias) serie[n - 1] += Number(d?.total) || 0;
  }
  return serie;
}

/** Melhor dia e média por dia, contando só os dias que já passaram (até hoje). */
export function resumoDoMes(serie, agora = new Date()) {
  const ate = Math.min(agora.getDate(), serie.length);
  const passados = serie.slice(0, ate);
  const comVenda = passados.filter((v) => v > 0);
  let melhor = null;
  passados.forEach((v, i) => { if (v > 0 && (!melhor || v > melhor.total)) melhor = { dia: i + 1, total: v }; });
  return { melhor, media: comVenda.length ? comVenda.reduce((a, b) => a + b, 0) / comVenda.length : 0 };
}

/** Andamento da meta do mês. Sem meta, null. */
export function andamentoDaMeta(faturamentoMes, meta, agora = new Date()) {
  const alvo = Number(meta) || 0;
  if (alvo <= 0) return null;
  const diasNoMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 0).getDate();
  const restantes = diasNoMes - agora.getDate();
  const feito = Number(faturamentoMes) || 0;
  return {
    pct: Math.min(100, Math.round((feito / alvo) * 100)),
    falta: Math.max(0, alvo - feito),
    batida: feito >= alvo,
    diasRestantes: restantes,
  };
}

/** Comandas abertas há mais tempo, com o valor e a etiqueta de tempo. */
export function comandasMaisAntigas(pending, agora = Date.now(), quantas = 4) {
  return (Array.isArray(pending) ? pending : [])
    .filter((c) => c && c.status !== "closed" && c.created_at)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .slice(0, quantas)
    .map((c) => ({
      id: c.id,
      rotulo: [fmtComanda(c.comanda), c.mesa ? `Mesa ${c.mesa}` : null].filter(Boolean).join(", "),
      total: totalItensAtivos(c.items),
      tempo: tempoDaComanda(c.created_at, agora),
    }));
}

/** Total das comandas abertas e quantas são. */
export function resumoComandasAbertas(pending) {
  const abertas = (Array.isArray(pending) ? pending : []).filter((c) => c && c.status !== "closed" && (c.items ?? []).some((i) => !i?.cancelado));
  return { quantidade: abertas.length, total: abertas.reduce((s, c) => s + totalItensAtivos(c.items), 0) };
}

const porQuantidade = (mapa) => [...mapa.entries()].map(([nome, qtd]) => ({ nome, qtd })).sort((a, b) => b.qtd - a.qtd);

const mesmoDia = (iso, ref) => { const d = new Date(iso); return !Number.isNaN(d.getTime()) && inicioDoDia(d).getTime() === inicioDoDia(ref).getTime(); };

/**
 * Cancelamentos de hoje. Os itens não guardam a hora em que foram cancelados,
 * então conta como de hoje o item de venda feita hoje e o de comanda aberta
 * hoje. Vendas inteiras canceladas hoje vêm à parte, com quem cancelou cada uma
 * (`pessoasVendas`), porque aparecem em outro lugar do Relatório (rodada 294).
 */
export function cancelamentosDoDia(sales, pending, agora = new Date()) {
  let itens = 0;
  let valor = 0;
  const pessoas = new Map();
  const contar = (it) => {
    const qtd = Number(it.qty) || 1;
    itens += qtd;
    valor += (Number(it.price) || 0) * qtd;
    const quem = String(it.canceladoPor ?? "").trim();
    if (quem) pessoas.set(quem, (pessoas.get(quem) ?? 0) + qtd);
  };
  let vendasCanceladas = 0;
  let valorVendasCanceladas = 0;
  const pessoasVendas = new Map();
  for (const v of Array.isArray(sales) ? sales : []) {
    if (!v) continue;
    // Pelo dia do cancelamento, que a venda do app guarda em `canceladaEm`
    // (montarVendaLegada), como o Histórico de ações mostra. A venda sem a
    // hora gravada fica com o dia da venda (rodada 294).
    if (v.cancelada && mesmoDia(v.canceladaEm ?? v.cancelada_em ?? v.at, agora)) {
      vendasCanceladas += 1;
      valorVendasCanceladas += Number(v.total) || 0;
      const quem = String(v.canceladaPor ?? "").trim();
      if (quem) pessoasVendas.set(quem, (pessoasVendas.get(quem) ?? 0) + 1);
      continue;
    }
    if (!mesmoDia(v.at, agora)) continue;
    for (const it of v.items ?? []) if (it?.cancelado) contar(it);
  }
  for (const c of Array.isArray(pending) ? pending : []) {
    if (!c || !mesmoDia(c.created_at, agora)) continue;
    for (const it of c.items ?? []) if (it?.cancelado) contar(it);
  }
  return {
    itens,
    valor: Math.round(valor * 100) / 100,
    vendasCanceladas,
    valorVendasCanceladas: Math.round(valorVendasCanceladas * 100) / 100,
    pessoas: porQuantidade(pessoas),
    pessoasVendas: porQuantidade(pessoasVendas),
  };
}

/** Produtos com estoque baixo ou zerado, só os que controlam estoque. */
export function estoqueEmAlerta(products, estoque, estoqueMinimos) {
  const { semEstoque, baixos } = classificarEstoque(products, estoque, estoqueMinimos);
  return [...semEstoque, ...baixos].map((p) => p.name);
}

/** Dias que faltam para uma data (arredondando para baixo); negativo se já passou. */
export function diasAte(iso, agora = new Date()) {
  if (!iso) return null;
  const fim = new Date(iso).getTime();
  if (!Number.isFinite(fim)) return null;
  return Math.floor((fim - agora.getTime()) / DIA_MS);
}

/** CMV máximo padrão (custo da mercadoria sobre o preço), em %, até o dono mudar. */
export const CMV_MAXIMO_PADRAO = 35;

/** Custo de uma porção pela ficha técnica (mesma conta do Relatório). */
export function custoDaFicha(ficha) {
  if (!ficha) return null;
  const rendimento = parseFloat(ficha.rendimento) || 1;
  const total = (ficha.ingredientes ?? []).reduce((s, ing) => s + (parseFloat(ing.qtd) || 0) * (parseFloat(ing.custoUnit) || 0), 0);
  return total > 0 ? total / rendimento : null;
}

const SEM_CARDAPIO = new Set(["insumo", "produção", "producao"]);

/**
 * Produtos à venda cujo CMV passa do máximo, piores primeiro, e quantos
 * produtos à venda não têm ficha técnica (sem custo, não dá para julgar).
 * Markup é preço dividido pelo custo (2,5 quer dizer que vende por 2,5 vezes o custo).
 */
export function cmvAcimaDoEsperado(products, fichasTecnicas, cmvMaximo = CMV_MAXIMO_PADRAO) {
  const fichas = new Map((fichasTecnicas ?? []).map((f) => [f.produtoId, f]));
  const limite = Number(cmvMaximo) > 0 ? Number(cmvMaximo) : CMV_MAXIMO_PADRAO;
  const acima = [];
  let semFicha = 0;
  for (const p of Array.isArray(products) ? products : []) {
    if (!p || p.active === false) continue;
    if (SEM_CARDAPIO.has(String(p.category ?? "").trim().toLowerCase())) continue;
    const preco = Number(p.price) || 0;
    if (preco <= 0) continue;
    const custo = custoDaFicha(fichas.get(p.id));
    if (custo == null) { semFicha += 1; continue; }
    const cmv = (custo / preco) * 100;
    if (cmv > limite + 1e-6) { // a folga é do ponto flutuante: 0,55 de R$ 5,00 dá 11,000000000000002
      acima.push({ id: p.id, nome: p.name, preco, custo: Math.round(custo * 100) / 100, cmv: Math.round(cmv * 10) / 10, markup: Math.round((preco / custo) * 100) / 100 });
    }
  }
  acima.sort((a, b) => b.cmv - a.cmv);
  return { acima, semFicha, limite };
}
