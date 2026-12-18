// Abas, recorte de período e formato de data dos Relatórios, usados pelo gancho
// e pelas abas da tela (refatoração 4.10).

import { intervaloPeriodo } from "@/utils/datas";

/** Quantos dias de vendas a abertura do sistema traz (R-16). */
export const DIAS_HISTORICO_LOCAL = 90;

export const ABAS_BASE = ["Vendas", "Delivery", "Desempenho", "Cancelamentos", "Fechamentos", "Logs", "Credenciais"];

// Começos de ação que o filtro Vendas do histórico mostra. "venda" é o do
// cancelamento de venda fechada (venda:cancelar e as variantes dele).
export const SALE_PREFIXES = new Set(["comanda", "itens", "produto", "venda"]);

// O recorte é o de intervaloPeriodo, no fuso do estabelecimento (R-08), sem
// regra própria: a lista, os totais e o gráfico por dia sempre concordam,
// inclusive sobre a venda com horário no futuro dentro do período (TD025).
export function filtrarPorPeriodo(list, campo, periodo, customInicio, customFim, agora = Date.now()) {
  const { ini, fim } = intervaloPeriodo(periodo, customInicio, customFim, agora);
  if (ini == null && fim == null) return list;
  return list.filter(r => {
    const t = r[campo] ? new Date(r[campo]).getTime() : 0;
    return (ini == null || t >= ini) && (fim == null || t <= fim);
  });
}

export function fmtData(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" })
    + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}
