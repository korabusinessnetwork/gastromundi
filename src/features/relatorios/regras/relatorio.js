// Abas, recorte de período e formato de data dos Relatórios, usados pelo gancho
// e pelas abas da tela (refatoração 4.10).

import { intervaloPeriodo } from "@/utils/datas";

/** Quantos dias de vendas a abertura do sistema traz (R-16). */
export const DIAS_HISTORICO_LOCAL = 90;

export const ABAS_BASE = ["Vendas", "Delivery", "Desempenho", "Cancelamentos", "Fechamentos", "Logs", "Credenciais"];

export const SALE_PREFIXES = new Set(["comanda", "itens", "produto"]);

// O recorte é o mesmo de intervaloPeriodo, no fuso do estabelecimento (R-08):
// a lista, os totais e o gráfico por dia sempre concordam.
export function filtrarPorPeriodo(list, campo, periodo, customInicio, customFim, agora = Date.now()) {
  if (periodo === "tudo") return list;
  if (periodo === "custom" && !customInicio && !customFim) return list;
  const { ini, fim } = intervaloPeriodo(periodo, customInicio, customFim, agora);
  const limiteFim = periodo === "custom" && customFim ? fim : Infinity;
  return list.filter(r => {
    const t = r[campo] ? new Date(r[campo]).getTime() : 0;
    return t >= ini && t <= limiteFim;
  });
}

export function fmtData(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" })
    + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}
