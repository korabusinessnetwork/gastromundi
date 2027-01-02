import { formatarReais } from "@/lib/dinheiro";
import C from "@/constants/colors";
import { varColor } from "@/lib/tema";
import { METODOS_CATALOG } from "@/constants/metodosPagamento";
import { daForma } from "@/utils/pagamentos";

// "Admin" só entra para role admin (visão consolidada/sensível) — B3.

export const PERIODOS = [
  { id: "hoje",    label: "Hoje"    },
  { id: "semana",  label: "7 dias"  },
  { id: "mes",     label: "30 dias" },
  { id: "tudo",    label: "Tudo"    },
  { id: "custom",  label: "Período" },
];

const ICONES_POR_METODO = Object.fromEntries(METODOS_CATALOG.map((m) => [m.id, m.Icon]));

/** O ícone de uma forma de fábrica; as outras ficam sem ícone. */
export const iconeDoMetodo = (id) => daForma(ICONES_POR_METODO, id);

export const ACTION_TYPE_META = {
  auth:    { label: "Auth",    color: varColor(C.blue)      },
  caixa:   { label: "Caixa",  color: varColor(C.warn)      },
  comanda: { label: "Comanda", color: varColor(C.green)     },
  itens:   { label: "Itens",  color: varColor(C.green)     },
  produto: { label: "Produto", color: varColor(C.accent)    },
  venda:   { label: "Venda",   color: varColor(C.red)       },
  config:  { label: "Configurações", color: varColor(C.blue) },
  // Rodada 280: o Relatório aberto pelo cadeado (relatorio:liberado).
  relatorio: { label: "Relatório", color: varColor(C.blue) },
  // Rodada 298: a troca de etapa do pedido (delivery:status) e as outras ações
  // do delivery apareciam com o código cru.
  delivery: { label: "Delivery", color: varColor(C.accent) },
};

export function tipoLog(actionType) {
  const prefix = (actionType ?? "").split(":")[0];
  return ACTION_TYPE_META[prefix] ?? { label: actionType ?? "—", color: varColor(C.muted) };
}

export const fmtR = (v) => formatarReais(Number(v ?? 0));

// ── Componentes auxiliares ────────────────────────────────────────

// O catálogo único dos meios de pagamento (refatoração 4.10); o relatório era a
// quinta cópia dele.
export const METODOS_DETALHE = METODOS_CATALOG;

// Movidos para a feature na refatoração 4.10; reexportados para as telas.
export { ABAS_BASE, SALE_PREFIXES, filtrarPorPeriodo, fmtData } from "@/features/relatorios/regras/relatorio";
