
/**
 * Formatadores compartilhados da superfície /palm (mobile garçom+comanda).
 * Fonte única para os componentes de apresentação em src/pages/mobile/.
 *
 * Mantém EXATAMENTE o comportamento atual do MobilePage:
 * - dinheiro como `R$ 12,50`, pelo formatarReais (rodada 1.3 da revisão, T-01)
 * - nº de comanda puramente numérico ganha o prefixo "Comanda"; nomes
 *   livres (ex.: "Mesa VIP") passam intactos.
 */

import { formatarReais } from "@/lib/dinheiro";
import { escolhasDoItem } from "@/features/impressao/regras/viaProducao";

export { fmtComanda } from "@/features/comandas/regras/rotuloComanda";

export function fmtDinheiro(v) {
  return formatarReais(v ?? 0);
}

/**
 * As escolhas do item como saem no papel da cozinha: "Coca" ou "2× Cheddar",
 * separadas por vírgula. Vazio quando o item não tem escolha. Usada no
 * carrinho e na fila de espera, para o garçom conferir o mesmo texto nos dois.
 */
export function fmtEscolhas(item) {
  return escolhasDoItem(item)
    .map((e) => (e.qtd > 1 ? `${e.qtd}× ${e.nome}` : e.nome))
    .join(", ");
}
