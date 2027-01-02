// Períodos das perguntas prontas do Jarvas (rodada 217): os mesmos botões do
// Painel (Hoje, Ontem, Esta semana, Este mês) e as frases de cada um. O dia sai
// do retrato do negócio (jarvas_retrato_do_negocio, no fuso do
// estabelecimento), nunca do relógio do aparelho. Funções puras.

import { PERIODOS } from "@/features/dashboard/regras/painel";
import { diaDoTexto } from "./periodoDaPergunta";

/** Os botões de período do menu: os do Painel. */
export const PERIODOS_DO_MENU = PERIODOS;

/** Chaves do retrato que uma resposta pronta sabe ler. */
export const CHAVES_DE_PERIODO = ["hoje", "ontem", "semana", "mes", "ultimos_30_dias"];

/** O tipo do período achado no texto (periodoDaPergunta.js) para a chave do retrato. */
export const CHAVE_DO_TIPO = {
  hoje: "hoje",
  agora: "hoje",
  ontem: "ontem",
  esta_semana: "semana",
  este_mes: "mes",
  ultimos_30: "ultimos_30_dias",
};

const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const ULTIMO_DIA = ["no último domingo", "na última segunda", "na última terça", "na última quarta", "na última quinta", "na última sexta", "no último sábado"];

/** "2026-12-19" vira "19/12". */
export function diaCurto(texto) {
  const d = diaDoTexto(texto);
  return d ? `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}` : null;
}

const somarDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const curta = (d) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
const maiuscula = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

/**
 * As frases de um período, para o rótulo da pergunta e para a resposta.
 * @param {string} chave hoje | ontem | semana | mes | ultimos_30_dias
 * @param {object|null} retrato o retrato do negócio (usa `hoje` e `dia_da_semana`)
 * @param {{ comData?: boolean }} [opcoes] comData põe a data no texto ("ontem (19/12)"), para o "Você quis dizer"
 */
export function periodoDoMenu(chave, retrato, { comData = false } = {}) {
  const hoje = diaDoTexto(retrato?.hoje);
  const diaDaSemana = Number.isInteger(retrato?.dia_da_semana) ? retrato.dia_da_semana : hoje?.getDay();
  const dataDeHoje = hoje ? curta(hoje) : null;
  const dataDeOntem = hoje ? curta(somarDias(hoje, -1)) : null;
  const segunda = hoje ? curta(somarDias(hoje, -((hoje.getDay() + 6) % 7))) : null;
  const mes = hoje ? NOMES_MES[hoje.getMonth()] : null;
  const com = (texto, data) => (comData && data ? `${texto} (${data})` : texto);

  const base = {
    hoje: {
      texto: com("hoje", dataDeHoje), de: com("de hoje", dataDeHoje),
      titulo: "Hoje até agora",
      comparacao: ULTIMO_DIA[diaDaSemana] ?? "no mesmo dia da semana passada",
      comparacaoLonga: `${ULTIMO_DIA[diaDaSemana] ?? "no mesmo dia da semana passada"} no mesmo horário`,
      semVenda: "Ainda não teve venda hoje.",
    },
    ontem: {
      texto: com("ontem", dataDeOntem), de: com("de ontem", dataDeOntem),
      titulo: dataDeOntem ? `Ontem (${dataDeOntem})` : "Ontem",
      comparacao: "no mesmo dia da semana anterior",
      comparacaoLonga: "no mesmo dia da semana anterior",
      semVenda: `${dataDeOntem ? `Ontem (${dataDeOntem})` : "Ontem"} não teve venda.`,
    },
    semana: {
      texto: com("esta semana", segunda && `desde ${segunda}`), de: com("desta semana", segunda && `desde ${segunda}`),
      titulo: "Esta semana até agora",
      comparacao: "na semana passada",
      comparacaoLonga: "na semana passada até o mesmo ponto",
      semVenda: "Ainda não teve venda esta semana.",
    },
    mes: {
      texto: com("este mês", mes), de: com("deste mês", mes),
      titulo: "Este mês até agora",
      comparacao: "no mês passado",
      comparacaoLonga: "no mês passado até o mesmo dia",
      semVenda: "Ainda não teve venda este mês.",
    },
    ultimos_30_dias: {
      texto: "nos últimos 30 dias", de: "dos últimos 30 dias",
      titulo: "Nos últimos 30 dias",
      comparacao: null,
      comparacaoLonga: null,
      semVenda: "Não teve venda nos últimos 30 dias.",
    },
  }[chave];
  if (!base) return null;
  return {
    chave,
    ...base,
    Texto: maiuscula(base.texto),
    /** O título no meio da frase: "Nenhum cancelamento hoje até agora." */
    trecho: base.titulo.charAt(0).toLowerCase() + base.titulo.slice(1),
  };
}
