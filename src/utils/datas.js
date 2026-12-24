import { ticketMedio } from "@/features/caixa/regras/vendas";
// Utilidades de data com fuso local — B2 (relatórios dia a dia).
//
// As vendas gravam `at` em ISO8601 UTC. Agrupar por dia usando o dia UTC
// jogaria vendas após ~21h (horário de Brasília) para o dia seguinte. Estas
// funções resolvem o dia LOCAL (America/Sao_Paulo por padrão) via Intl —
// sem dependência externa paga (Restrições de Custo).

export const TZ_PADRAO = "America/Sao_Paulo";

// R-08 da revisão de 2026-12: um fuso só, o do estabelecimento
// (`config_delivery.fuso`), para o "hoje", o agrupamento por dia, o fechamento
// e o horário do delivery. O relógio do aparelho não entra na conta: um
// computador em UTC, ou um estabelecimento em Manaus, faziam essas telas
// discordarem entre si. A carga do app chama `definirFusoDoEstabelecimento`.
let fusoAtual = TZ_PADRAO;

function fusoValido(tz) {
  if (typeof tz !== "string" || !tz.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Define o fuso do estabelecimento; nome inválido ou vazio volta ao padrão. */
export function definirFusoDoEstabelecimento(tz) {
  fusoAtual = fusoValido(tz) ? tz : TZ_PADRAO;
}

/** Fuso do estabelecimento em uso (nome IANA). */
export function fusoDoEstabelecimento() {
  return fusoAtual;
}

/**
 * Dia, dia da semana (0 = domingo) e minutos desde a meia-noite de um instante,
 * no fuso informado.
 *
 * @param {number|Date} instante
 * @param {string} [tz]
 * @returns {{dia:string, diaDaSemana:number, minutos:number}}
 */
export function partesNoFuso(instante, tz = fusoAtual) {
  const d = instante instanceof Date ? instante : new Date(instante);
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short",
    }).formatToParts(d).map((p) => [p.type, p.value]),
  );
  const semana = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(partes.weekday);
  return {
    dia: `${partes.year}-${partes.month}-${partes.day}`,
    diaDaSemana: semana,
    minutos: Number(partes.hour) * 60 + Number(partes.minute),
  };
}

/**
 * Instante (ms) da meia-noite de um dia "YYYY-MM-DD" no fuso informado.
 * Acha o deslocamento do fuso naquele dia e corrige uma vez mais para o caso
 * de o deslocamento mudar no próprio dia (horário de verão).
 *
 * @param {string} diaISO
 * @param {string} [tz]
 * @returns {number}
 */
export function inicioDoDiaNoFuso(diaISO, tz = fusoAtual) {
  const comoUTC = Date.parse(`${diaISO}T00:00:00Z`);
  const deslocamento = (instante) => {
    const { dia, minutos } = partesNoFuso(instante, tz);
    return Date.parse(`${dia}T00:00:00Z`) + minutos * 60000 - instante;
  };
  let t = comoUTC - deslocamento(comoUTC);
  t = comoUTC - deslocamento(t);
  return t;
}

/** Último milissegundo do dia "YYYY-MM-DD" no fuso informado. */
function fimDoDiaNoFuso(diaISO, tz = fusoAtual) {
  const seguinte = new Date(Date.parse(`${diaISO}T12:00:00Z`) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return inicioDoDiaNoFuso(seguinte, tz) - 1;
}

/**
 * Dia local (YYYY-MM-DD) de um timestamp UTC no fuso informado.
 * en-CA formata como YYYY-MM-DD, ideal para usar como chave ordenável.
 *
 * @param {string|Date} iso - timestamp ISO8601 (UTC) ou Date
 * @param {string} [tz]
 * @returns {string|null} "YYYY-MM-DD" ou null se inválido
 */
export function diaLocalISO(iso, tz = fusoAtual) {
  if (!iso) return null;
  const d = iso instanceof Date ? iso : new Date(iso);
  if (isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/**
 * Hoje no fuso do estabelecimento ("YYYY-MM-DD").
 *
 * Existe para NUNCA mais aparecer `new Date().toISOString().slice(0, 10)` em
 * caminho de negócio. Aquilo é o dia UTC: às 21h de Brasília o UTC já virou,
 * então uma comanda fechada às 21h30 gravava competência do dia SEGUINTE — a
 * noite inteira de um restaurante caía na data errada do Financeiro.
 *
 * @param {number|Date} [agora] - epoch ms ou Date de referência
 * @param {string} [tz]
 * @returns {string} "YYYY-MM-DD"
 */
export function hojeLocalISO(agora = Date.now(), tz = fusoAtual) {
  return diaLocalISO(agora instanceof Date ? agora : new Date(agora), tz);
}

/**
 * Dia local daqui a N dias ("YYYY-MM-DD"). Usado em vencimento de fiado.
 * Aceita negativo para olhar para trás.
 *
 * @param {number} dias
 * @param {number|Date} [agora] - epoch ms ou Date de referência
 * @param {string} [tz]
 * @returns {string} "YYYY-MM-DD"
 */
export function diaLocalDaqui(dias, agora = Date.now(), tz = fusoAtual) {
  const base = agora instanceof Date ? agora.getTime() : agora;
  return diaLocalISO(new Date(base + (Number(dias) || 0) * 24 * 60 * 60 * 1000), tz);
}

/**
 * Rótulo pt-BR (dd/mm/aaaa) a partir de uma chave "YYYY-MM-DD".
 * Não reinterpreta fuso — só reordena os campos da chave já resolvida.
 *
 * @param {string} diaISO - "YYYY-MM-DD"
 * @returns {string} "dd/mm/aaaa" ou "—"
 */
export function rotuloDiaBR(diaISO) {
  if (!diaISO || typeof diaISO !== "string") return "—";
  const partes = diaISO.split("-");
  if (partes.length !== 3) return "—";
  const [ano, mes, dia] = partes;
  return `${dia}/${mes}/${ano}`;
}

/**
 * Agrupa vendas por dia local, somando total, contando comandas e
 * calculando ticket médio. Aceita um coletor de método opcional para
 * somar por forma de pagamento sem acoplar às regras de pagamento aqui.
 *
 * @param {Array<object>} vendas
 * @param {object} [opts]
 * @param {(sale:object)=>Record<string,number>} [opts.totalPorMetodo] - se
 *   fornecido, soma os valores por método em `metodos` de cada dia
 * @param {string} [opts.tz]
 * @returns {Array<{dia:string, comandas:number, total:number, ticket:number, metodos:Record<string,number>}>}
 *   ordenado do dia mais recente para o mais antigo
 */
export function agruparVendasPorDia(vendas, opts = {}) {
  const { totalPorMetodo, tz = fusoAtual } = opts;
  const mapa = new Map();
  for (const v of Array.isArray(vendas) ? vendas : []) {
    const dia = diaLocalISO(v?.at, tz);
    if (!dia) continue;
    // Sem protótipo: a forma de pagamento é texto do banco (TD073, totalPorMetodo).
    if (!mapa.has(dia)) mapa.set(dia, { dia, comandas: 0, total: 0, metodos: Object.create(null) });
    const g = mapa.get(dia);
    g.comandas += 1;
    g.total += Number(v?.total ?? 0);
    if (typeof totalPorMetodo === "function") {
      for (const [m, val] of Object.entries(totalPorMetodo(v) ?? {})) {
        g.metodos[m] = (g.metodos[m] ?? 0) + (Number(val) || 0);
      }
    }
  }
  return [...mapa.values()]
    .map((g) => ({ ...g, ticket: ticketMedio(g.total, g.comandas) }))
    .sort((a, b) => (a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : 0));
}

/**
 * Resolve o intervalo [ini, fim] em milissegundos de um período nomeado
 * do RelatorioView, no fuso do estabelecimento (R-08). É a ÚNICA regra de
 * recorte: filtrarPorPeriodo (lista de vendas) usa esta função, então a lista
 * e as agregações contam as mesmas vendas.
 *
 * O fim é o fim do período, não "agora" (TD025, decisão do dono): hoje, 7 e 30
 * dias vão até o fim do dia de hoje, e uma venda com horário no futuro (relógio
 * do aparelho errado) que caia no período entra. Custom sem data final não tem
 * fim (`fim: null`). "tudo" e um custom vazio retornam {ini:null, fim:null}.
 *
 * @param {"hoje"|"semana"|"mes"|"tudo"|"custom"} periodo
 * @param {string} [customInicio] - "YYYY-MM-DD"
 * @param {string} [customFim] - "YYYY-MM-DD"
 * @param {number} [agora] - epoch ms de referência
 * @returns {{ini:number|null, fim:number|null}}
 */
export function intervaloPeriodo(periodo, customInicio, customFim, agora = Date.now(), tz = fusoAtual) {
  if (periodo === "tudo") return { ini: null, fim: null };
  if (periodo === "custom") {
    const ini = customInicio ? inicioDoDiaNoFuso(customInicio, tz) : null;
    const fim = customFim ? fimDoDiaNoFuso(customFim, tz) : null;
    if (ini == null && fim == null) return { ini: null, fim: null };
    return { ini: ini ?? 0, fim };
  }
  const hoje = diaLocalISO(new Date(agora), tz);
  const fim = fimDoDiaNoFuso(hoje, tz);
  if (periodo === "hoje") return { ini: inicioDoDiaNoFuso(hoje, tz), fim };
  const dias = periodo === "semana" ? 7 : 30;
  return { ini: agora - dias * 24 * 60 * 60 * 1000, fim };
}

/**
 * O mesmo período, mas terminando "agora" nos períodos relativos e no custom
 * sem data final. Existe só para medir quanto do período já passou: a
 * comparação com o período anterior de mesma duração (Admin) compara hoje até
 * agora contra as mesmas horas antes, e não meio dia contra um dia inteiro.
 * Não use para decidir que venda entra no período; isso é intervaloPeriodo.
 *
 * @returns {{ini:number|null, fim:number|null}}
 */
export function intervaloPeriodoAteAgora(periodo, customInicio, customFim, agora = Date.now(), tz = fusoAtual) {
  const { ini, fim } = intervaloPeriodo(periodo, customInicio, customFim, agora, tz);
  if (ini == null && fim == null) return { ini, fim };
  if (periodo === "custom" && customFim) return { ini, fim };
  return { ini, fim: agora };
}

/**
 * Agrupa vendas por operador que cobrou (campo `cashier`), somando total
 * e contando vendas, com ticket médio e participação (%) no faturamento.
 * Visão administrativa (dados de todos os operadores). Pura.
 *
 * @param {Array<object>} vendas
 * @returns {Array<{operador:string, vendas:number, total:number, ticket:number, participacao:number}>}
 *   ordenado por total (desc)
 */
export function agruparVendasPorOperador(vendas) {
  const mapa = new Map();
  let totalGeral = 0;
  for (const v of Array.isArray(vendas) ? vendas : []) {
    const operador = v?.cashier || "—";
    const valor = Number(v?.total ?? 0);
    totalGeral += valor;
    if (!mapa.has(operador)) mapa.set(operador, { operador, vendas: 0, total: 0 });
    const g = mapa.get(operador);
    g.vendas += 1;
    g.total += valor;
  }
  return [...mapa.values()]
    .map((g) => ({
      ...g,
      ticket: ticketMedio(g.total, g.vendas),
      participacao: totalGeral > 0 ? (g.total / totalGeral) * 100 : 0,
    }))
    .sort((a, b) => b.total - a.total);
}
