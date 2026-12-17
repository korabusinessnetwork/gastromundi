import { useEffect, useRef } from "react";
import { atualizarSnapshot } from "@/lib/offline/snapshot";

// Espera depois da última mudança antes de gravar: abrir comanda, lançar item
// e cobrar mudam a lista várias vezes seguidas, e cada gravação reescreve a
// cópia inteira (cardápio junto) no localStorage.
export const ESPERA_COPIA_COMANDAS_MS = 800;

/**
 * Mantém as comandas da cópia offline em dia com a tela.
 *
 * Rodada 196 (C10 da varredura de 2026-12-17): a cópia só era gravada no fim de
 * uma carga com internet. Recarregar a tela sem internet trazia as comandas de
 * quando o sistema foi aberto: sumiam as abertas depois, faltavam itens e
 * comanda já cobrada voltava aberta.
 *
 * Só grava depois que a carga deste estabelecimento definiu as comandas
 * (`comandasCarregadas`). Antes disso a lista na tela é a vazia do começo ou a
 * de quem saiu, e gravá-la apagaria a cópia justamente quando ela vai ser lida.
 * Uma carga nova suspende a cópia (`esquecerCarga`) até terminar. Na hora de
 * gravar confere de novo o estabelecimento: troca de login dentro da espera
 * não grava as comandas de um na cópia do outro. Recarregar a página dentro
 * da espera grava na hora (`pagehide`).
 *
 * @param {{ comandas: object[], tenantIdRef: { current: string|null } }} p
 */
export function useCopiaOfflineDasComandas({ comandas, tenantIdRef }) {
  const carregadasDeRef = useRef(null);
  const esperandoRef = useRef(null);

  const gravarAgora = () => {
    const esperando = esperandoRef.current;
    esperandoRef.current = null;
    if (!esperando) return;
    const { tenant, lista } = esperando;
    if (!tenant || tenant !== tenantIdRef.current || tenant !== carregadasDeRef.current) return;
    atualizarSnapshot(window.localStorage, tenant, { pending: lista });
  };
  const gravarAgoraRef = useRef(gravarAgora);
  gravarAgoraRef.current = gravarAgora;

  useEffect(() => {
    const tenant = tenantIdRef.current;
    if (!tenant || carregadasDeRef.current !== tenant) return undefined;
    esperandoRef.current = { tenant, lista: comandas };
    const id = setTimeout(() => gravarAgoraRef.current(), ESPERA_COPIA_COMANDAS_MS);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- grava quando a lista muda; o estabelecimento é lido do ref na hora
  }, [comandas]);

  useEffect(() => {
    const aoSairDaPagina = () => gravarAgoraRef.current();
    window.addEventListener("pagehide", aoSairDaPagina);
    return () => window.removeEventListener("pagehide", aoSairDaPagina);
  }, []);

  return {
    /** A carga definiu as comandas deste estabelecimento: a cópia passa a acompanhar. */
    comandasCarregadas: (tenant) => { carregadasDeRef.current = tenant ?? null; },
    /** Começou uma carga nova: nada é gravado até ela definir as comandas. */
    esquecerCarga: () => { carregadasDeRef.current = null; esperandoRef.current = null; },
  };
}
