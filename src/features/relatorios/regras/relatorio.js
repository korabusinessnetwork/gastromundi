// Abas, recorte de período e formato de data dos Relatórios, usados pelo gancho
// e pelas abas da tela (refatoração 4.10).

import { intervaloPeriodo } from "@/utils/datas";
import { itensNaoCancelados } from "@/features/comandas/regras/comandaItens";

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

// As formas com coluna própria na tabela Vendas por dia e na planilha dela.
const FORMAS_COM_COLUNA = ["dinheiro", "credito", "debito", "pix"];

/**
 * Quanto do dia entrou nas formas sem coluna própria: as criadas pelo
 * estabelecimento, o fiado, o voucher e qualquer texto que o banco tenha aceitado
 * (TD073). Sem esta conta, a linha do dia não somava o total dela.
 *
 * @param {Record<string, number>} metodos valores por forma (agruparVendasPorDia)
 * @returns {number}
 */
export function totalOutrasFormas(metodos) {
  return Object.entries(metodos).reduce((soma, [m, valor]) => (FORMAS_COM_COLUNA.includes(m) ? soma : soma + valor), 0);
}

export function fmtData(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" })
    + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

/**
 * Quantos itens a venda vendeu. O item cancelado antes de fechar a conta fica
 * na venda, mas não foi cobrado, e não conta: o Itens do Resumido e o total do
 * cartão do Detalhado batem com a soma da Qtd da planilha detalhada (revisão
 * da integração das rodadas 291 a 297).
 */
export function quantidadeVendida(venda) {
  return itensNaoCancelados(venda?.items).reduce((s, it) => s + (Number(it.qty ?? 1) || 0), 0);
}
