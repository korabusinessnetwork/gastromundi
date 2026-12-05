import { useEffect, useMemo, useState } from "react";
import { useSessao, useCatalogo } from "@/context/AppContext";
import { buscarConfigFiscal } from "@/features/fiscal/dados/fiscalConfigRepo";
import { lerFichaCertificado } from "@/features/fiscal/dados/certificadoFiscal";
import { montarPendenciasDeConfiguracao, vePendencias } from "@/features/configuracoes/regras/pendencias";

/**
 * O que falta configurar no estabelecimento, para o dono e o gerente. Quem não
 * tem esses papéis recebe lista vazia e nada é lido do banco.
 *
 * A leitura fiscal acontece uma vez por tela aberta; o Radar sai do catálogo
 * que já está em memória e se atualiza sozinho quando alguém liga uma
 * categoria.
 */
export function usePendenciasDeConfiguracao() {
  const { currentUser, addonHabilitado } = useSessao();
  const { categoriaGrupoMap, products } = useCatalogo();
  const ve = vePendencias(currentUser?.role);
  const notaFiscalContratada = !!addonHabilitado?.("nfe");
  const [fiscal, setFiscal] = useState({ carregou: false, config: null, ficha: null });

  useEffect(() => {
    if (!ve || !notaFiscalContratada) return undefined;
    let ativo = true;
    Promise.all([buscarConfigFiscal(), lerFichaCertificado()]).then(([cfg, ficha]) => {
      if (!ativo) return;
      // Leitura que falhou não vira "falta tudo": o item fiscal some até ler.
      if (cfg?.error || ficha?.error) return;
      setFiscal({ carregou: true, config: cfg.data ?? null, ficha: ficha.data ?? null });
    }).catch(() => {});
    return () => { ativo = false; };
  }, [ve, notaFiscalContratada]);

  const pendencias = useMemo(
    () => (ve ? montarPendenciasDeConfiguracao({ notaFiscalContratada, fiscal, categoriaGrupo: categoriaGrupoMap, produtos: products }) : []),
    [ve, notaFiscalContratada, fiscal, categoriaGrupoMap, products]
  );

  return { ve, pendencias };
}
