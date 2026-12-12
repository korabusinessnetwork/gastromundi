/**
 * Intervalos de período (De/Até) para filtros financeiros e relatórios.
 *
 * Funções puras: recebem a data de referência (default: hoje) e devolvem
 * `{ de, ate }` como strings `YYYY-MM-DD` no fuso do estabelecimento. Os
 * lançamentos comparam `competencia` como string, então o formato precisa
 * bater exatamente com o que o <input type="date"> emite.
 */

import { diaLocalISO } from "@/utils/datas";

// R-08: o "hoje" de referência é o dia no fuso do estabelecimento, não o do
// aparelho. Daí em diante a conta é de calendário, em UTC, sem fuso no meio.
function diaDeReferencia(ref) {
  const [y, m, d] = diaLocalISO(ref).split("-").map(Number);
  return { y, m: m - 1, d };
}

function fmt(y, m, d) {
  return new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
}

/** Mês inteiro da referência: [dia 1, último dia]. */
export function intervaloDoMes(ref = new Date()) {
  const { y, m } = diaDeReferencia(ref);
  return { de: fmt(y, m, 1), ate: fmt(y, m + 1, 0) };
}

/** Mês anterior inteiro. */
export function intervaloMesPassado(ref = new Date()) {
  const { y, m } = diaDeReferencia(ref);
  return { de: fmt(y, m - 1, 1), ate: fmt(y, m, 0) };
}

/** Últimos `n` dias contando hoje (n=7 → hoje e os 6 anteriores). */
export function intervaloUltimosDias(n, ref = new Date()) {
  const { y, m, d } = diaDeReferencia(ref);
  return { de: fmt(y, m, d - (n - 1)), ate: fmt(y, m, d) };
}

/** Ano inteiro da referência: [1º de jan, 31 de dez]. */
export function intervaloDoAno(ref = new Date()) {
  const { y } = diaDeReferencia(ref);
  return { de: fmt(y, 0, 1), ate: fmt(y, 11, 31) };
}

/**
 * Atalhos de período oferecidos na UI (intuitividade: um toque cobre os
 * recortes mais pedidos; o De/Até fica para quando o usuário quer um
 * intervalo específico). Cada `intervalo(hoje)` é uma função pura.
 */
export const PRESETS_PERIODO = [
  { chave: "mes",        rotulo: "Este mês",    intervalo: (h) => intervaloDoMes(h) },
  { chave: "mesPassado", rotulo: "Mês passado", intervalo: (h) => intervaloMesPassado(h) },
  { chave: "7d",         rotulo: "7 dias",      intervalo: (h) => intervaloUltimosDias(7, h) },
  { chave: "30d",        rotulo: "30 dias",     intervalo: (h) => intervaloUltimosDias(30, h) },
  { chave: "ano",        rotulo: "Este ano",    intervalo: (h) => intervaloDoAno(h) },
];

/**
 * Qual atalho corresponde ao período atual (para destacar o chip ativo).
 * Devolve a `chave` do preset que bate exatamente com `{de, ate}`, ou
 * `"personalizado"` quando o usuário escolheu um intervalo à mão.
 */
export function detectarPreset(periodo, ref = new Date()) {
  if (!periodo) return "personalizado";
  for (const p of PRESETS_PERIODO) {
    const { de, ate } = p.intervalo(ref);
    if (de === periodo.de && ate === periodo.ate) return p.chave;
  }
  return "personalizado";
}
