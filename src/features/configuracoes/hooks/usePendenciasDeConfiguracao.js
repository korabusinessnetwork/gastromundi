import { useEffect, useMemo, useState } from "react";
import { useSessao, useCatalogo } from "@/context/AppContext";
import { buscarConfigFiscal } from "@/features/fiscal/dados/fiscalConfigRepo";
import { lerFichaCertificado } from "@/features/fiscal/dados/certificadoFiscal";
import { listarResumoFiscalDosItens } from "@/features/fiscal/dados/itensFiscal";
import { contarProdutosComImposto } from "@/features/fiscal/regras/preenchimentoFiscal";
import { montarPendenciasDeConfiguracao, vePendencias } from "@/features/configuracoes/regras/pendencias";

/**
 * O que falta configurar no estabelecimento, para o dono e o gerente. Quem não
 * tem esses papéis recebe lista vazia e nada é lido do banco.
 *
 * A leitura fiscal acontece uma vez por tela aberta; o Radar sai do catálogo
 * que já está em memória e se atualiza sozinho quando alguém liga uma
 * categoria. Decisão 054: a nota fiscal não depende mais do adicional `nfe`;
 * quem começou a configurar a nota recebe as pendências dela.
 */
export function usePendenciasDeConfiguracao() {
  const { currentUser } = useSessao();
  const { categoriaGrupoMap, products } = useCatalogo();
  const ve = vePendencias(currentUser?.role);
  const [fiscal, setFiscal] = useState({ carregou: false, config: null, ficha: null, impostos: null });

  useEffect(() => {
    if (!ve) return undefined;
    let ativo = true;
    Promise.all([buscarConfigFiscal(), lerFichaCertificado(), listarResumoFiscalDosItens()]).then(([cfg, ficha, itens]) => {
      if (!ativo) return;
      // Leitura que falhou não vira "falta tudo": o item fiscal some até ler.
      if (cfg?.error || ficha?.error) return;
      // Sem os impostos lidos, a pendência dos produtos fica de fora (não inventa zero).
      const impostos = itens?.error ? null : Object.fromEntries((itens?.data ?? []).map((l) => [l.item_id, l]));
      setFiscal({ carregou: true, config: cfg.data ?? null, ficha: ficha.data ?? null, impostos });
    }).catch(() => {});
    return () => { ativo = false; };
  }, [ve]);

  const pendencias = useMemo(() => {
    if (!ve) return [];
    const produtosFiscais = fiscal.impostos ? contarProdutosComImposto(products, fiscal.impostos, fiscal.config?.crt) : null;
    return montarPendenciasDeConfiguracao({
      fiscal: { ...fiscal, produtos: produtosFiscais },
      categoriaGrupo: categoriaGrupoMap, produtos: products,
    });
  }, [ve, fiscal, categoriaGrupoMap, products]);

  return { ve, pendencias };
}
