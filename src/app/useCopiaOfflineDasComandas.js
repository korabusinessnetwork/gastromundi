import { useCopiaOffline, ESPERA_COPIA_MS } from "./useCopiaOffline";

export const ESPERA_COPIA_COMANDAS_MS = ESPERA_COPIA_MS;

const comandasNaCopia = (lista) => ({ pending: lista });

/**
 * Mantém as comandas da cópia offline em dia com a tela.
 *
 * Rodada 196 (C10 da varredura de 2026-12-17): a cópia só era gravada no fim de
 * uma carga com internet. Recarregar a tela sem internet trazia as comandas de
 * quando o sistema foi aberto: sumiam as abertas depois, faltavam itens e
 * comanda já cobrada voltava aberta. As travas (só depois da carga, conferindo
 * o estabelecimento, gravação na hora ao recarregar) moram em `useCopiaOffline`.
 *
 * @param {{ comandas: object[], tenantIdRef: { current: string|null } }} p
 */
export function useCopiaOfflineDasComandas({ comandas, tenantIdRef }) {
  const { carregada, esquecerCarga } = useCopiaOffline({ valor: comandas, paraCopia: comandasNaCopia, tenantIdRef });
  return { comandasCarregadas: carregada, esquecerCarga };
}
