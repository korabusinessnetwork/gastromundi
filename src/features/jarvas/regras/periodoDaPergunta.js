// Período citado na pergunta do Jarvas (rodada 217, vindo do protótipo
// tools/prototipos/jarvas-economico). Função pura: recebe o texto JÁ
// normalizado (normalizarPergunta) e o dia de hoje DO ESTABELECIMENTO, e
// devolve os períodos achados, o resto do texto sem eles e se a pergunta fala
// do futuro (o que nenhuma pergunta pronta responde).
//
// O dia de hoje vem do retrato do negócio (jarvas_retrato_do_negocio, campo
// `hoje`, no fuso do estabelecimento), nunca do relógio do aparelho: perto da
// meia-noite, ou num aparelho com o fuso errado, o "ontem" do aparelho seria
// outro dia. Sem o retrato, o período é reconhecido sem data nenhuma.
//
// Datas no calendário, sem hora: inicio e fim em "AAAA-MM-DD", o fim
// EXCLUSIVO (mesma convenção de calcularPeriodo em relatorios.js). A semana
// começa na segunda. As contas são só de dia, mês e ano (new Date(a, m, d)),
// então o fuso do aparelho não entra.

const MESES = {
  janeiro: 1, jan: 1, fevereiro: 2, fev: 2, marco: 3, abril: 4, abr: 4, maio: 5, junho: 6, jun: 6,
  julho: 7, jul: 7, agosto: 8, ago: 8, setembro: 9, outubro: 10, novembro: 11, nov: 11, dezembro: 12,
};
const NOMES_MES = ["", "janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
// getDay(): 0 domingo ... 6 sábado
const DIAS_SEMANA = { domingo: 0, segunda: 1, seg: 1, terca: 2, ter: 2, quarta: 3, qua: 3, quinta: 4, qui: 4, sexta: 5, sex: 5, sabado: 6, sab: 6 };
const NOMES_DIA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const RE_MES = "(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|abr|jun|jul|ago|nov)";
const RE_DIA_LONGO = "(segunda|terca|quarta|quinta|sexta|sabado|domingo)";
const RE_DIA_CURTO = "(segunda|terca|quarta|quinta|sexta|sabado|domingo|seg|ter|qua|qui|sex|sab)";

const somar = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const curta = (d) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
/** Segunda-feira da semana de d. */
const segundaDe = (d) => somar(d, -((d.getDay() + 6) % 7));

/** Dia fixo para as contas quando não há o dia do estabelecimento (nunca aparece). */
const DIA_NEUTRO = new Date(2000, 0, 3);

/** "AAAA-MM-DD" do estabelecimento para Date no calendário; inválido vira null. */
export function diaDoTexto(texto) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(texto ?? ""));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 ? d : null;
}

/**
 * Quem monta cada período de uma leitura. O rótulo leva a data entre
 * parênteses só quando há o dia do estabelecimento (`semData` falso).
 */
function montadorDePeriodo(semData) {
  const periodo = (tipo, rotulo, detalhe, inicio, fimExclusivo) => ({
    tipo,
    rotulo: !semData && detalhe ? `${rotulo} (${detalhe})` : rotulo,
    inicio: semData ? null : iso(inicio),
    fim: semData ? null : iso(fimExclusivo),
  });
  periodo.semData = semData;
  return periodo;
}

/** O dia da semana mais recente (hoje conta), ou o da semana anterior com "passado". */
function ultimoDiaDaSemana(hoje, alvo, passado) {
  let recuo = (hoje.getDay() - alvo + 7) % 7;
  if (passado && recuo === 0) recuo = 7;
  return somar(hoje, -recuo);
}

/**
 * Cada regra: expressão (no texto normalizado) e quem monta o período.
 * A ordem importa: a mais específica primeiro, e o trecho achado sai do
 * texto antes da próxima regra.
 */
const REGRAS = [
  {
    re: /\b(depois de amanha|amanha|proxima semana|semana que vem|proximo mes|mes que vem|vou vender|vamos vender|vai vender|previsao|prever|vai faturar|vou faturar)\b/,
    monta: () => ({ futuro: true }),
  },
  {
    re: /\b(?:(?:n|d)?(?:os|as) )?(?:ultimos|ultimas) (\d{1,3}) dias\b/,
    monta: (m, hoje, periodo) => {
      const n = Math.max(1, Math.min(366, Number(m[1])));
      return periodo(`ultimos_${n}`, `últimos ${n} dias`, null, somar(hoje, -(n - 1)), somar(hoje, 1));
    },
  },
  {
    re: /\b(?:(?:n|d)?(?:a|esta|essa) )?ultima semana\b/,
    monta: (m, hoje, periodo) => periodo("ultimos_7", "últimos 7 dias", null, somar(hoje, -6), somar(hoje, 1)),
  },
  {
    re: /\b(?:(?:n|d)?o )?fim de semana (?:passado|anterior)\b/,
    monta: (m, hoje, periodo) => {
      const sabado = ultimoDiaDaSemana(hoje, 6, true);
      const s = hoje.getDay() === 0 ? somar(sabado, -7) : sabado;
      return periodo("fim_de_semana_passado", "fim de semana passado", `${curta(s)} e ${curta(somar(s, 1))}`, s, somar(s, 2));
    },
  },
  {
    re: /\b(?:(?:n|d)?(?:o|este|esse|neste|nesse) )?fim de semana\b/,
    monta: (m, hoje, periodo) => {
      const s = hoje.getDay() === 0 ? somar(hoje, -1) : ultimoDiaDaSemana(hoje, 6, false);
      const fim = somar(s, 2) > somar(hoje, 1) ? somar(hoje, 1) : somar(s, 2);
      return periodo("fim_de_semana", "fim de semana", `${curta(s)} e ${curta(somar(s, 1))}`, s, fim);
    },
  },
  {
    re: new RegExp(`\\b(?:de |da |do )?${RE_DIA_CURTO}(?: feira)? (?:a|ate) ${RE_DIA_CURTO}(?: feira)?(?: (?:d|n)a semana passada)?\\b`),
    monta: (m, hoje, periodo) => {
      const passada = /semana passada/.test(m[0]);
      const base = passada ? somar(segundaDe(hoje), -7) : segundaDe(hoje);
      const ini = somar(base, (DIAS_SEMANA[m[1]] + 6) % 7);
      let fim = somar(base, ((DIAS_SEMANA[m[2]] + 6) % 7) + 1);
      if (fim > somar(hoje, 1)) fim = somar(hoje, 1);
      const tipo = `${m[1].slice(0, 3)}_a_${m[2].slice(0, 3)}${passada ? "_passada" : ""}`;
      return periodo(tipo, `${NOMES_DIA[DIAS_SEMANA[m[1]]]} a ${NOMES_DIA[DIAS_SEMANA[m[2]]]}`, `${curta(ini)} a ${curta(somar(fim, -1))}`, ini, fim);
    },
  },
  {
    re: /\b(?:(?:n|d)?a )?semana (?:passada|anterior)\b/,
    monta: (m, hoje, periodo) => {
      const ini = somar(segundaDe(hoje), -7);
      return periodo("semana_passada", "semana passada", `${curta(ini)} a ${curta(somar(ini, 6))}`, ini, somar(ini, 7));
    },
  },
  {
    // "dia da semana" (qual dia da semana vende mais) não é esta semana.
    re: /(?<!\bdia )\b(?:(?:n|d)?(?:esta|essa|a)|nesta|nessa|desta|dessa) semana(?: atual)?\b|\bsemana atual\b/,
    monta: (m, hoje, periodo) => {
      const ini = segundaDe(hoje);
      return periodo("esta_semana", "esta semana", `${curta(ini)} a ${curta(hoje)}`, ini, somar(hoje, 1));
    },
  },
  {
    re: /\b(?:(?:n|d)?o )?(?:mes passado|mes anterior|ultimo mes)\b/,
    monta: (m, hoje, periodo) => {
      const ini = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
      return periodo("mes_passado", "mês passado", NOMES_MES[ini.getMonth() + 1], ini, new Date(hoje.getFullYear(), hoje.getMonth(), 1));
    },
  },
  {
    re: /\b(?:(?:n|d)?(?:este|esse|o)|neste|nesse|deste|desse) mes(?: atual)?\b|\bmes atual\b/,
    monta: (m, hoje, periodo) => {
      const ini = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
      return periodo("este_mes", "este mês", NOMES_MES[ini.getMonth() + 1], ini, somar(hoje, 1));
    },
  },
  {
    re: /\b(?:(?:n|d)?o )?ano passado\b/,
    monta: (m, hoje, periodo) => {
      const a = hoje.getFullYear() - 1;
      return periodo("ano_passado", "ano passado", String(a), new Date(a, 0, 1), new Date(a + 1, 0, 1));
    },
  },
  {
    re: /\b(?:(?:n|d)?(?:este|esse|o)|neste|nesse|deste|desse) ano(?: atual)?\b|\bano atual\b/,
    monta: (m, hoje, periodo) => periodo("este_ano", "este ano", String(hoje.getFullYear()), new Date(hoje.getFullYear(), 0, 1), somar(hoje, 1)),
  },
  {
    re: new RegExp(`\\b(?:(?:em|de|no|do|n|d)o? )?${RE_MES}(?: (?:de )?(\\d{4}))?\\b`),
    monta: (m, hoje, periodo) => {
      const mes = MESES[m[1]];
      const ano = m[2] ? Number(m[2]) : mes <= hoje.getMonth() + 1 ? hoje.getFullYear() : hoje.getFullYear() - 1;
      const ini = new Date(ano, mes - 1, 1);
      let fim = new Date(ano, mes, 1);
      if (fim > somar(hoje, 1)) fim = somar(hoje, 1);
      return periodo(`mes_${mes}`, periodo.semData && !m[2] ? NOMES_MES[mes] : `${NOMES_MES[mes]} de ${ano}`, null, ini, fim);
    },
  },
  {
    // Ano solto ("vendas de 2025"): o mês com o ano já saiu na regra de cima.
    re: /\b(?:(?:em|de|no|do|d|n)o? )?((?:19|20)\d{2})\b(?!\/)/,
    monta: (m, hoje, periodo) => {
      const ano = Number(m[1]);
      let fim = new Date(ano + 1, 0, 1);
      if (fim > somar(hoje, 1)) fim = somar(hoje, 1);
      return periodo(`ano_${ano}`, String(ano), null, new Date(ano, 0, 1), fim);
    },
  },
  {
    re: /\b(?:(?:n|d)?o )?dia (\d{1,2})(?:\/(\d{1,2}))?\b|\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/,
    monta: (m, hoje, periodo) => {
      const d = Number(m[1] ?? m[3]);
      const mesDito = m[2] ?? m[4];
      let ano = m[5] ? Number(m[5].length === 2 ? `20${m[5]}` : m[5]) : hoje.getFullYear();
      let mes = mesDito ? Number(mesDito) - 1 : hoje.getMonth();
      if (d < 1 || d > 31 || mes < 0 || mes > 11) return null;
      let data = new Date(ano, mes, d);
      if (data > hoje) data = mesDito ? new Date(ano - 1, mes, d) : new Date(ano, mes - 1, d);
      return periodo(periodo.semData ? "data" : `data_${iso(data)}`, periodo.semData ? `dia ${d}` : `dia ${curta(data)}`, null, data, somar(data, 1));
    },
  },
  {
    re: /\banteontem\b/,
    monta: (m, hoje, periodo) => periodo("anteontem", "anteontem", curta(somar(hoje, -2)), somar(hoje, -2), somar(hoje, -1)),
  },
  {
    re: /\bontem(?: (?:a|de|pela) (noite|tarde|manha))?\b/,
    monta: (m, hoje, periodo) => ({ ...periodo("ontem", "ontem", curta(somar(hoje, -1)), somar(hoje, -1), hoje), parteDoDia: m[1] ?? null }),
  },
  {
    re: /\bhoje(?: (?:a|de|pela) (noite|tarde|manha))?(?: ate agora)?\b/,
    monta: (m, hoje, periodo) => ({ ...periodo("hoje", "hoje", curta(hoje), hoje, somar(hoje, 1)), parteDoDia: m[1] ?? null }),
  },
  {
    re: new RegExp(`\\b(?:(?:(?:n|d)?(?:o|a)|neste|nesta|nesse|nessa) )?${RE_DIA_LONGO}(?: feira)?( passad[oa])?\\b`),
    monta: (m, hoje, periodo) => {
      const alvo = DIAS_SEMANA[m[1]];
      const d = ultimoDiaDaSemana(hoje, alvo, Boolean(m[2]));
      return periodo(`dia_${m[1]}`, NOMES_DIA[alvo], curta(d), d, somar(d, 1));
    },
  },
  {
    re: /\b(?:de|pela|a|no|na) (manha|tarde|noite|almoco|jantar|madrugada)\b/,
    monta: (m) => ({ tipo: "parte_do_dia", rotulo: m[1], inicio: null, fim: null, parteDoDia: m[1] }),
  },
  {
    re: /\b(?:agora|neste momento|no momento|atualmente|ate agora)\b/,
    monta: (m, hoje, periodo) => periodo("agora", "agora", null, hoje, somar(hoje, 1)),
  },
];

/**
 * @param {string} texto normalizado
 * @param {string|null} hojeDoEstabelecimento "AAAA-MM-DD" do retrato; null reconhece sem data
 * @returns {{ periodos: Array<{tipo:string, rotulo:string, inicio:string|null, fim:string|null}>, futuro: boolean, resto: string }}
 */
export function extrairPeriodos(texto, hojeDoEstabelecimento = null) {
  const doEstabelecimento = diaDoTexto(hojeDoEstabelecimento);
  const periodo = montadorDePeriodo(!doEstabelecimento);
  const hoje = doEstabelecimento ?? DIA_NEUTRO;
  let resto = ` ${texto} `;
  const achados = [];
  let futuro = false;
  for (const regra of REGRAS) {
    // A mesma regra pode achar dois trechos ("hoje foi melhor que ontem" usa duas regras;
    // "novembro com outubro", a mesma duas vezes).
    for (let volta = 0; volta < 3; volta++) {
      const m = resto.match(regra.re);
      if (!m) break;
      const r = regra.monta(m, hoje, periodo);
      resto = resto.slice(0, m.index) + " " + resto.slice(m.index + m[0].length);
      if (!r) continue;
      if (r.futuro) { futuro = true; continue; }
      achados.push({ ...r, _pos: m.index });
    }
  }
  achados.sort((a, b) => a._pos - b._pos);
  // A parte do dia solta ("de manhã") pendura no período de antes, ou fica sozinha.
  const semParte = achados.filter((a) => a.tipo !== "parte_do_dia");
  const partes = achados.filter((a) => a.tipo === "parte_do_dia");
  if (partes.length) {
    if (semParte.length) semParte[0].parteDoDia = partes[0].parteDoDia;
    else semParte.push({ ...partes[0] });
  }
  return {
    periodos: semParte.map(({ _pos, ...p }) => p),
    futuro,
    resto: resto.replace(/\s+/g, " ").trim(),
  };
}
