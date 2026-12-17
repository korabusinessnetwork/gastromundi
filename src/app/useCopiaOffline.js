import { useEffect, useRef } from "react";
import { atualizarSnapshot } from "@/lib/offline/snapshot";

// Espera depois da última mudança antes de gravar: abrir comanda, lançar item,
// cobrar e abrir o caixa mudam o estado várias vezes seguidas, e cada gravação
// reescreve a cópia inteira (cardápio junto) no localStorage.
export const ESPERA_COPIA_MS = 800;

/**
 * Mantém uma parte da cópia offline em dia com a tela.
 *
 * Rodada 196 (C10 da varredura de 2026-12-17): a cópia só era gravada no fim de
 * uma carga com internet. Recarregar a tela sem internet trazia o estado de
 * quando o sistema foi aberto: as comandas daquela hora e o caixa daquela hora
 * (aberto ou fechado, fundo e início da sessão).
 *
 * Só grava depois que a carga deste estabelecimento definiu a parte
 * (`carregada`). Antes disso o estado na tela é o do começo ou o de quem saiu,
 * e gravá-lo apagaria a cópia justamente quando ela vai ser lida. Uma carga
 * nova suspende a cópia (`esquecerCarga`) até terminar. Na hora de gravar
 * confere de novo o estabelecimento: troca de login dentro da espera não grava
 * o estado de um na cópia do outro. Recarregar a página dentro da espera grava
 * na hora (`pagehide`).
 *
 * @param {{
 *   valor: unknown,
 *   paraCopia: (valor: unknown, atual: object) => object,
 *   tenantIdRef: { current: string|null },
 * }} p `valor` precisa ser estável entre desenhos da tela (lista do estado ou
 *   objeto de `useMemo`): cada valor novo agenda uma gravação. `paraCopia`
 *   devolve os campos a trocar na cópia, a partir da cópia como está na hora.
 */
export function useCopiaOffline({ valor, paraCopia, tenantIdRef }) {
  const carregadaDeRef = useRef(null);
  const esperandoRef = useRef(null);

  const gravarAgora = () => {
    const esperando = esperandoRef.current;
    esperandoRef.current = null;
    if (!esperando) return;
    const { tenant, valor: aGravar } = esperando;
    if (!tenant || tenant !== tenantIdRef.current || tenant !== carregadaDeRef.current) return;
    atualizarSnapshot(window.localStorage, tenant, (atual) => paraCopia(aGravar, atual));
  };
  const gravarAgoraRef = useRef(gravarAgora);
  gravarAgoraRef.current = gravarAgora;

  useEffect(() => {
    const tenant = tenantIdRef.current;
    if (!tenant || carregadaDeRef.current !== tenant) return undefined;
    esperandoRef.current = { tenant, valor };
    const id = setTimeout(() => gravarAgoraRef.current(), ESPERA_COPIA_MS);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- grava quando o valor muda; o estabelecimento é lido do ref na hora
  }, [valor]);

  useEffect(() => {
    const aoSairDaPagina = () => gravarAgoraRef.current();
    window.addEventListener("pagehide", aoSairDaPagina);
    return () => window.removeEventListener("pagehide", aoSairDaPagina);
  }, []);

  return {
    /** A carga definiu esta parte para este estabelecimento: a cópia passa a acompanhar. */
    carregada: (tenant) => { carregadaDeRef.current = tenant ?? null; },
    /** Começou uma carga nova: nada é gravado até ela definir a parte. */
    esquecerCarga: () => { carregadaDeRef.current = null; esperandoRef.current = null; },
  };
}
