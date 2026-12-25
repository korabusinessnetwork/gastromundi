import { partesNoFuso } from "@/utils/datas";
import { DIAS_SEMANA, deliveryDeveEstarAberto, ehDiaDoCalendario, normalizarDiasFechados, normalizarHorario, paraMinutos } from "./deliveryHorario";

// ──────────────────────────────────────────────────────────────────
// Os dias em que a loja não abre (rodada 321, migration 20270502): feriado, folga,
// férias. Moram em config_delivery.dias_fechados, em períodos { de, ate }
// ("AAAA-MM-DD", os dois inclusive), no calendário da loja.
//
// Quem fecha o cardápio e tira o dia dos horários de agendar é o banco. Aqui fica o
// que a tela precisa: a lista, os próximos feriados (calculados no aparelho, sem
// serviço de fora) e quais pedidos agendados caem no dia. Se a loja está aberta, é a
// regra do deliveryHorario que responde. Funções puras.
// ──────────────────────────────────────────────────────────────────

/** Quantos dias um período pode ter. Férias longas se marcam em dois. */
export const MAXIMO_DE_DIAS = 90;
/** Até quando dá para marcar: um ano à frente, contando o bissexto. */
const DIAS_A_FRENTE = 366;

const UM_DIA_MS = 24 * 60 * 60 * 1000;
const emMs = (dia) => Date.parse(`${dia}T00:00:00Z`);
const maisDias = (dia, n) => new Date(emMs(dia) + n * UM_DIA_MS).toISOString().slice(0, 10);

/** A última data que dá para marcar, para o campo de data não oferecer além dela. */
export const ultimaDataParaMarcar = (hoje) => maisDias(hoje, DIAS_A_FRENTE);

export const mesmoPeriodo = (a, b) => a?.de === b?.de && a?.ate === b?.ate;
/** Quantos dias o período tem, contando o primeiro e o último. */
export const diasDoPeriodo = ({ de, ate }) => Math.round((emMs(ate) - emMs(de)) / UM_DIA_MS) + 1;

/**
 * O banco ainda não tem a coluna (antes da 20270502): a linha veio, e sem ela. A loja que
 * nunca salvou o delivery não tem linha, e isso não diz nada do banco.
 */
export const semDiasFechados = (config) => Boolean(config?.tenant_id) && config.dias_fechados === undefined;

// ── Os feriados ────────────────────────────────────────────────────

const DATAS_FIXAS = [
  ["01-01", "Ano Novo"],
  ["04-21", "Tiradentes"],
  ["05-01", "Dia do Trabalho"],
  ["09-07", "Independência do Brasil"],
  ["10-12", "Nossa Senhora Aparecida"],
  ["11-02", "Finados"],
  ["11-15", "Proclamação da República"],
  ["11-20", "Consciência Negra"],
  ["12-25", "Natal"],
];
// Dias a contar do domingo de Páscoa. O Carnaval é a terça.
const COM_A_PASCOA = [[-47, "Carnaval"], [-2, "Sexta-feira Santa"], [0, "Páscoa"], [60, "Corpus Christi"]];

/** O domingo de Páscoa, pelo calendário gregoriano (algoritmo de Meeus, Jones e Butcher). */
function pascoa(ano) {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${ano}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
}

/**
 * Os feriados nacionais do ano, com o Carnaval, a Páscoa e o Corpus Christi, em ordem.
 * Dois no mesmo dia (a Páscoa em 21/04) viram um, com os dois nomes.
 * @param {number} ano
 * @returns {{dia: string, nome: string}[]}
 */
export function feriadosDoAno(ano) {
  const domingo = pascoa(ano);
  const todos = [
    ...DATAS_FIXAS.map(([mesDia, nome]) => ({ dia: `${ano}-${mesDia}`, nome })),
    ...COM_A_PASCOA.map(([dias, nome]) => ({ dia: maisDias(domingo, dias), nome })),
  ].sort((x, y) => x.dia.localeCompare(y.dia));
  return todos.reduce((lista, f) => {
    const antes = lista.at(-1);
    if (antes?.dia !== f.dia) return [...lista, f];
    return [...lista.slice(0, -1), { dia: f.dia, nome: `${antes.nome} e ${f.nome}` }];
  }, []);
}

/** Os próximos feriados que ainda não estão marcados, hoje inclusive. */
export function proximosFeriados(hoje, fechados, quantos) {
  const marcados = normalizarDiasFechados(fechados);
  const ano = Number(hoje.slice(0, 4));
  return [...feriadosDoAno(ano), ...feriadosDoAno(ano + 1)]
    .filter((f) => f.dia >= hoje && !marcados.some((p) => p.de <= f.dia && f.dia <= p.ate))
    .slice(0, quantos);
}

// ── Em palavras ────────────────────────────────────────────────────

/** "sábado, 25/12", "hoje, 20/12", e com o ano quando é outro: "sábado, 01/01/2028". */
export function diaPorExtenso(dia, hoje) {
  const faltam = Math.round((emMs(dia) - emMs(hoje)) / UM_DIA_MS);
  const nome = faltam === 0 ? "hoje" : faltam === 1 ? "amanhã" : DIAS_SEMANA[new Date(emMs(dia)).getUTCDay()].label.toLowerCase();
  const ano = dia.slice(0, 4);
  return `${nome}, ${dia.slice(8, 10)}/${dia.slice(5, 7)}${ano === hoje.slice(0, 4) ? "" : `/${ano}`}`;
}

/** "sábado, 25/12" ou "de sexta, 24/12, a domingo, 26/12". */
export function textoDoPeriodo({ de, ate }, hoje) {
  return de === ate ? diaPorExtenso(de, hoje) : `de ${diaPorExtenso(de, hoje)}, a ${diaPorExtenso(ate, hoje)}`;
}

/** O nome do feriado, quando o período é só o dia dele. Vazio nos outros. */
export function nomeDoPeriodo({ de, ate }) {
  if (de !== ate) return "";
  return feriadosDoAno(Number(de.slice(0, 4))).find((f) => f.dia === de)?.nome ?? "";
}

// ── A lista ────────────────────────────────────────────────────────

/** Os períodos que ainda não acabaram, em ordem. O dia que passou sai sozinho. */
export function periodosPelaFrente(fechados, hoje) {
  return normalizarDiasFechados(fechados).filter((p) => p.ate >= hoje);
}

/**
 * Aplica uma mudança sobre a lista que o banco tem agora, como em
 * aplicarMudancaDeFaixa: quem chama relê antes, e o dia que outro aparelho marcou não
 * se perde. O que já passou sai na mesma gravação.
 *
 *   { acao: "marcar", periodo } junta o período. O que se cruza com ele vira um só;
 *                               o dia vizinho fica separado, para dar para tirar um;
 *   { acao: "tirar", periodo }  tira exatamente esse período.
 *
 * @returns {{de: string, ate: string}[]|null} null quando não há o que gravar: o
 *   período já está marcado, já saiu, ou não é um período
 */
export function aplicarMudancaDeDias(fechados, mudanca, hoje) {
  const lista = periodosPelaFrente(fechados, hoje);
  const [periodo] = normalizarDiasFechados([mudanca?.periodo]);
  if (!periodo) return null;
  if (mudanca.acao === "tirar") {
    return lista.some((p) => mesmoPeriodo(p, periodo)) ? lista.filter((p) => !mesmoPeriodo(p, periodo)) : null;
  }
  if (mudanca.acao !== "marcar" || lista.some((p) => p.de <= periodo.de && periodo.ate <= p.ate)) return null;
  const cruza = (p) => p.de <= periodo.ate && periodo.de <= p.ate;
  const juntos = [periodo, ...lista.filter(cruza)];
  const junto = {
    de: juntos.map((p) => p.de).sort()[0],
    ate: juntos.map((p) => p.ate).sort().at(-1),
  };
  return normalizarDiasFechados([...lista.filter((p) => !cruza(p)), junto]);
}

/**
 * O que a pessoa pôs nos dois campos de data. O campo do navegador entrega vazio
 * enquanto falta uma parte, e o ano pela metade ("0202") enquanto ele é digitado: nos
 * dois casos ainda não há erro para mostrar. O ano com um número a mais ("20277") ele
 * entrega como foi digitado, e aí o erro diz em qual dos dois campos está. Só sai daqui
 * período com as duas datas no calendário.
 * @returns {{periodo: {de: string, ate: string}|null, erro: string}}
 */
export function periodoEscolhido({ de, ate }, hoje) {
  const nada = (erro = "") => ({ periodo: null, erro });
  const pelaMetade = (dia) => !dia || Number(dia.slice(0, 4)) < 2000;
  if (pelaMetade(de) || (ate && pelaMetade(ate))) return nada();
  for (const [dia, qual] of [[de, "primeiro dia"], [ate || de, "último dia"]]) {
    if (!ehDiaDoCalendario(dia)) return nada(/^\d{5}/.test(dia) ? `Confira o ano do ${qual}.` : `Confira o ${qual}.`);
  }
  const periodo = { de, ate: ate || de };
  if (periodo.de < hoje) return nada("Esse dia já passou.");
  if (periodo.ate < periodo.de) return nada("O último dia vem antes do primeiro.");
  if (periodo.ate > ultimaDataParaMarcar(hoje)) return nada("Marque até um ano à frente.");
  if (diasDoPeriodo(periodo) > MAXIMO_DE_DIAS) return nada(`Marque no máximo ${MAXIMO_DE_DIAS} dias de cada vez.`);
  return { periodo, erro: "" };
}

/**
 * Marcar este período fecha o delivery agora? Só quando o horário automático o tem
 * aberto e a abertura de agora é de um dos dias: no dia marcado de madrugada, com a
 * noite da véspera aberta, ele continua até a hora de fechar.
 * @param {*} config linha de config_delivery
 * @param {{de: string, ate: string}} periodo
 * @param {Date} [agora]
 */
export function fechaAgora(config, periodo, agora = new Date()) {
  const aberto = (dias) => deliveryDeveEstarAberto(config?.horario, agora, dias);
  const marcados = normalizarDiasFechados(config?.dias_fechados);
  return aberto(marcados) === true && aberto([...marcados, periodo]) === false;
}

/**
 * Como o delivery ficou depois de marcar o período, pela linha que o banco devolveu. A
 * cópia da tela não serve: outro aparelho pode ter ligado ou desligado o horário
 * automático depois que ela abriu.
 *   • "fechado": o automático governa e fechou por causa deste período;
 *   • "aberto no manual": hoje está no período e o delivery continua recebendo, porque
 *     no controle manual quem fecha é a pessoa;
 *   • "": nada a dizer do delivery de agora.
 * @param {*} linha linha de config_delivery, como o banco devolveu
 * @param {{de: string, ate: string}} periodo
 * @param {Date} [agora]
 */
export function comoFicouAgora(linha, periodo, agora = new Date()) {
  const peloHorario = deliveryDeveEstarAberto(linha?.horario, agora);
  if (peloHorario === null) {
    const { dia } = partesNoFuso(agora);
    return linha?.aberto === true && periodo.de <= dia && dia <= periodo.ate ? "aberto no manual" : "";
  }
  const este = deliveryDeveEstarAberto(linha.horario, agora, [periodo]);
  return peloHorario && este === false && linha.aberto === false ? "fechado" : "";
}

// ── Os pedidos agendados ───────────────────────────────────────────

/** "2 pedidos já estão agendados para esses dias", no singular quando é um só. */
export function textoDosAgendados(quantos, umDia) {
  return `${quantos === 1 ? "1 pedido já está agendado" : `${quantos} pedidos já estão agendados`} para ${umDia ? "esse dia" : "esses dias"}`;
}

/** Alguma faixa entra na madrugada do dia seguinte? */
export function temNoiteQueVira(horario) {
  return normalizarHorario(horario).faixas.some((f) => paraMinutos(f.fecha) > 0 && paraMinutos(f.fecha) < paraMinutos(f.abre));
}

/**
 * Os pedidos agendados que o período deixa sem loja aberta, do mais próximo para o mais
 * distante. O dia fechado é a abertura dele: 00:30 do dia marcado, da noite da véspera,
 * continua valendo, e 00:30 do dia seguinte cai junto. O pedido de uma hora em que a
 * loja nem abre (o horário mudou depois) vai pelo dia do calendário.
 * @param {Array<{agendado_para?: string}>} pedidos
 * @param {{de: string, ate: string}} periodo
 * @param {object} horario config_delivery.horario
 */
export function pedidosNoPeriodo(pedidos, periodo, horario) {
  return (Array.isArray(pedidos) ? pedidos : [])
    .map((pedido) => ({ pedido, em: Date.parse(pedido?.agendado_para ?? "") }))
    .filter(({ em }) => {
      if (!Number.isFinite(em)) return false;
      const { dia } = partesNoFuso(em);
      const noDia = periodo.de <= dia && dia <= periodo.ate;
      const instante = new Date(em);
      if (deliveryDeveEstarAberto(horario, instante) !== true) return noDia;
      return deliveryDeveEstarAberto(horario, instante, [periodo]) === false;
    })
    .sort((a, b) => a.em - b.em)
    .map(({ pedido }) => pedido);
}
