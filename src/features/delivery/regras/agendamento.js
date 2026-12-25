import { partesNoFuso } from "@/utils/datas";
import { DIAS_SEMANA, horarioValido, normalizarHorario, paraMinutos } from "./deliveryHorario";

// ──────────────────────────────────────────────────────────────────
// Agendar pedido com a loja fechada (rodada 300, migration 20270420).
//
// Quem calcula quando a loja abre e que horários dá para marcar é o banco
// (delivery_abertura e delivery_janelas): ele manda a lista no cardápio, na
// hora da loja, e confere o pedido na mesma lista. Aqui só se escreve isso em
// palavras, sem relógio nem fuso do celular do cliente na conta. O teste lê os
// casos do cenário de banco 180 e confere os dois lados.
//
// Do lado da loja, o pedido agendado traz comecar_em pronto, e aqui se decide o
// que a tela diz dele agora. Funções puras.
// ──────────────────────────────────────────────────────────────────

/** Até quando a loja aceita pedido agendado. É a trava do banco (agendar_dias). */
export const OPCOES_DE_DIAS = [
  { dias: 1, rotulo: "Hoje e amanhã" },
  { dias: 3, rotulo: "Até 3 dias" },
  { dias: 7, rotulo: "Até 7 dias" },
];

/**
 * Quantos pedidos cabem no mesmo horário (rodada 321). É a trava do banco
 * (agendar_limite); sem limite é nulo.
 */
export const OPCOES_DE_LIMITE = [1, 2, 3, 5, 10, 15, 20];

/** O agendamento precisa do horário automático ligado e completo. */
export function podeLigarAgendamento(horario) {
  return normalizarHorario(horario).auto && horarioValido(horario);
}

/** O preparo que o banco assume quando a loja não disse. */
const PREPARO_PADRAO_MIN = 30;

/**
 * Sobra algum horário para o cliente, com este tempo de preparo? A conta é a da
 * delivery_janelas: a primeira meia hora depois de abrir e preparar tem de cair
 * antes de fechar. É só para a loja saber na hora de ligar; a lista é do banco.
 */
export function cabeAlgumHorario(horario, preparo) {
  const minutos = Math.max(0, Number(preparo ?? PREPARO_PADRAO_MIN) || 0);
  return normalizarHorario(horario).faixas.some((f) => {
    const abre = paraMinutos(f.abre);
    const fecha = paraMinutos(f.fecha);
    if (abre === null || fecha === null) return false;
    return Math.ceil((abre + minutos) / 30) * 30 < (fecha > abre ? fecha : fecha + 24 * 60);
  });
}

// ── O dia e a hora em palavras ─────────────────────────────────────

const DIA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const UM_DIA_MS = 24 * 60 * 60 * 1000;

function diasEntre(hoje, dia) {
  return Math.round((Date.parse(`${dia}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / UM_DIA_MS);
}

const nomeDoDia = (dia) => DIAS_SEMANA[new Date(`${dia}T00:00:00Z`).getUTCDay()].label.toLowerCase();
const diaEMes = (dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/**
 * "hoje", "amanhã" ou "sábado, 26/12".
 * @param {string} dia "YYYY-MM-DD"
 * @param {string} hoje "YYYY-MM-DD", hoje no calendário da loja
 */
export function rotuloDoDia(dia, hoje) {
  const faltam = diasEntre(hoje, dia);
  if (faltam === 0) return "hoje";
  if (faltam === 1) return "amanhã";
  return `${nomeDoDia(dia)}, ${diaEMes(dia)}`;
}

/** "00:30" de sábado é a noite de sexta: sem dizer que é madrugada, confunde. */
export function ehMadrugada(hora) {
  return paraMinutos(hora) < 5 * 60;
}

/**
 * O horário marcado numa frase: "amanhã, 11:30".
 * @param {{dia: string, hora: string}|null} marcado
 * @param {string} hoje "YYYY-MM-DD"
 * @returns {string} vazio sem horário
 */
export function textoDoHorario(marcado, hoje) {
  if (!marcado?.dia || !marcado?.hora) return "";
  return `${rotuloDoDia(marcado.dia, hoje)}, ${marcado.hora}${ehMadrugada(marcado.hora) ? " da madrugada" : ""}`;
}

/**
 * Para quando é um pedido já feito, em Meus pedidos: "amanhã, 11:30". O servidor
 * manda o dia e a hora da loja e o instante; a diferença entre os dois é o fuso
 * dela, e é com ele que se sabe se é hoje ou amanhã.
 * @param {{dia: string, hora: string, em: string}|null|undefined} agendado
 * @param {number} agora ms
 */
export function textoDoAgendado(agendado, agora) {
  const fuso = Date.parse(`${agendado?.dia}T${agendado?.hora}:00Z`) - Date.parse(agendado?.em);
  if (!Number.isFinite(fuso)) return "";
  return textoDoHorario(agendado, new Date(agora + fuso).toISOString().slice(0, 10));
}

/**
 * "Abre amanhã às 11:00". Dentro da semana basta o nome do dia; daqui a sete
 * dias ele é o mesmo de hoje, e a data vai junto.
 * @param {{dia?: string, hora?: string, hoje?: string}|null|undefined} abertura
 *   a chave `abertura` do cardápio
 * @returns {string} vazio quando não se sabe (sem horário automático, ou o banco
 *   de antes da 20270420)
 */
export function quandoAbre(abertura) {
  const { dia, hora, hoje } = abertura ?? {};
  if (!DIA_ISO.test(dia ?? "") || !DIA_ISO.test(hoje ?? "") || paraMinutos(hora) === null) return "";
  const faltam = diasEntre(hoje, dia);
  if (faltam < 0) return "";
  if (faltam < 7) return `Abre ${faltam > 1 ? nomeDoDia(dia) : rotuloDoDia(dia, hoje)} às ${hora}`;
  return `Abre ${rotuloDoDia(dia, hoje)}, às ${hora}`;
}

// ── No cardápio ────────────────────────────────────────────────────

/**
 * Os horários que o cliente pode marcar agora: [{ dia, horas: ["11:30"] }].
 * Vazio com a loja aberta e quando ela não aceita pedido agendado.
 */
export function janelasDoCardapio(cardapio) {
  if (!cardapio || cardapio.aberto) return [];
  const janelas = cardapio.abertura?.janelas;
  return Array.isArray(janelas) ? janelas : [];
}

/**
 * Os horários que já encheram, no mesmo formato (20270502). O servidor os manda à
 * parte, e janelasDoCardapio continua sendo só o que dá para marcar.
 */
export function lotadosDoCardapio(cardapio) {
  if (!cardapio || cardapio.aberto) return [];
  const lotados = cardapio.abertura?.lotados;
  return Array.isArray(lotados) ? lotados : [];
}

/**
 * Os dias da folha do horário: cada hora no lugar dela, livre ou lotada. O dia sem
 * nenhuma livre é o dia lotado.
 * @param {Array<{dia: string, horas: string[]}>} janelas
 * @param {Array<{dia: string, horas: string[]}>} lotados
 * @returns {Array<{dia: string, lotado: boolean, horas: Array<{hora: string, lotado: boolean}>}>}
 */
export function diasParaEscolher(janelas, lotados) {
  const horasDe = (lista, dia, lotado) => (lista.find((d) => d.dia === dia)?.horas ?? []).map((hora) => ({ hora, lotado }));
  return [...new Set([...janelas, ...lotados].map((d) => d.dia))].sort().map((dia) => {
    const horas = [...horasDe(janelas, dia, false), ...horasDe(lotados, dia, true)].sort((a, b) => a.hora.localeCompare(b.hora));
    return { dia, lotado: horas.every((h) => h.lotado), horas };
  });
}

/** O horário escolhido ainda está na lista? */
export function janelaNaLista(janelas, escolha) {
  return janelas.some((d) => d.dia === escolha?.dia && d.horas.includes(escolha.hora));
}

/**
 * Para quando vai o pedido que está sendo fechado. O cardápio se atualiza
 * sozinho, e a loja pode abrir ou fechar com o cliente na tela.
 *   "agora"    vai para agora, como sempre (inclusive com a loja fechada que não
 *              agenda, que o servidor recusa);
 *   "marcado"  o horário escolhido vale. Continua valendo se a loja abriu;
 *   "escolher" a loja está fechada e falta escolher o horário;
 *   "caiu"     o horário escolhido saiu da lista, ou o servidor o recusou: nada é
 *              enviado até o cliente escolher de novo ou dizer que quer para agora.
 *
 * @param {{aberto: boolean, janelas: Array, marcado: object|null, recusado?: boolean}} p
 * @returns {"agora"|"marcado"|"escolher"|"caiu"}
 */
export function situacaoDoHorario({ aberto, janelas, marcado, recusado = false }) {
  if (marcado) return recusado || (!aberto && !janelaNaLista(janelas, marcado)) ? "caiu" : "marcado";
  return !aberto && janelas.length > 0 ? "escolher" : "agora";
}

// ── Na loja ────────────────────────────────────────────────────────

/** O pedido espera a hora de começar? Fora do fluxo de status de sempre. */
export const STATUS_AGENDADO = "agendado";

/**
 * Quantos minutos depois da hora de começar o pedido passa a atrasado. O banco
 * usa a mesma folga para aceitar o horário marcado (delivery_janelas): nenhum
 * pedido nasce atrasado.
 */
export const TOLERANCIA_MIN = 5;

/** Os cargos que o banco deixa começar um pedido agendado (comecar_pedido_agendado). */
export const CARGOS_QUE_COMECAM = ["caixa", "gerente", "admin"];

/** Esta pessoa pode começar um pedido agendado? É mais gente do que quem abre o Delivery. */
export function podeComecarAgendado(usuario) {
  return CARGOS_QUE_COMECAM.includes(usuario?.role);
}

const instante = (iso) => {
  const t = Date.parse(iso ?? "");
  return Number.isFinite(t) ? t : null;
};

/** Um instante no relógio da loja: { dia, hora }, ou null. */
function naHoraDaLoja(iso) {
  const t = instante(iso);
  if (t === null) return null;
  const { dia, minutos } = partesNoFuso(t);
  return { dia, hora: `${String(Math.floor(minutos / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}` };
}

/** Para quando o pedido é, no relógio da loja. Null no pedido de sempre. */
export function diaEHoraDoPedido(pedido) {
  return naHoraDaLoja(pedido?.agendado_para);
}

function duracao(min) {
  if (min < 60) return `${min} min`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h`;
  const dias = Math.floor(min / (24 * 60));
  return dias === 1 ? "1 dia" : `${dias} dias`;
}

/**
 * Onde o agendado está em relação à hora de começar (o horário marcado menos o
 * tempo de preparo), e o que a tela diz.
 * @param {{comecar_em?: string}} pedido
 * @param {number} [agora] ms
 * @returns {{etapa: "cedo"|"hora"|"atrasado", minutos: number, texto: string}}
 *   minutos que faltam (cedo) ou que passaram. Sem a hora, "hora": o pedido não
 *   pode ficar esperando um aviso que nunca viria.
 */
export function situacaoDoAgendado(pedido, agora = Date.now()) {
  const comecar = instante(pedido?.comecar_em);
  if (comecar === null) return { etapa: "hora", minutos: 0, texto: "Hora de começar" };
  if (agora < comecar) {
    const { dia, hora } = naHoraDaLoja(pedido.comecar_em);
    return {
      etapa: "cedo",
      minutos: Math.ceil((comecar - agora) / 60000),
      texto: `Começar ${rotuloDoDia(dia, partesNoFuso(agora).dia)} às ${hora}`,
    };
  }
  const minutos = Math.floor((agora - comecar) / 60000);
  return minutos < TOLERANCIA_MIN
    ? { etapa: "hora", minutos, texto: "Hora de começar" }
    : { etapa: "atrasado", minutos, texto: `Atrasado, era para começar há ${duracao(minutos)}` };
}

/**
 * O nome da comanda do pedido, igual ao que o banco escreve
 * (criar_pedido_delivery): no agendado leva a hora, que é o que diferencia, na via
 * e na Cozinha, o pedido das 12:30 do que é para já. O dia está no número.
 */
export function nomeDaComanda(pedido) {
  const marcado = diaEHoraDoPedido(pedido);
  return `${pedido.tipo_entrega === "retirada" ? "Retirada" : "Delivery"} ${pedido.numero}${marcado ? `, para ${marcado.hora}` : ""}`;
}

/** Do horário mais próximo para o mais distante. Não muda a lista recebida. */
export function ordenarPorHorario(pedidos) {
  return [...pedidos].sort((a, b) => (instante(a.agendado_para) ?? 0) - (instante(b.agendado_para) ?? 0));
}

/** Os agendados cuja hora de começar chegou e que ninguém começou. */
export function agendadosParaComecar(pedidos, agora = Date.now()) {
  return ordenarPorHorario(
    (Array.isArray(pedidos) ? pedidos : []).filter(
      (p) => p?.status === STATUS_AGENDADO && situacaoDoAgendado(p, agora).etapa !== "cedo",
    ),
  );
}
