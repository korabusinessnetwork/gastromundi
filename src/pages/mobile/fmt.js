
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

export { fmtComanda } from "@/features/comandas/regras/rotuloComanda";

export function fmtDinheiro(v) {
  return formatarReais(v ?? 0);
}
