import { useCallback, useEffect, useRef, useState } from "react";
import { useSessao } from "@/context/AppContext";
import { lerTaxas } from "@/features/financeiro/dados/taxas";

const CARREGANDO = { estado: "carregando", linhas: [], estabelecimento: null };

/**
 * As taxas das formas de pagamento do estabelecimento da tela, lidas ao abrir. O
 * estado mora no componente, que morre na troca de login: nada passa para quem
 * entra depois.
 *
 * `semEstabelecimento`: o sistema terminou de abrir sem saber qual é o
 * estabelecimento. A leitura vazia nunca vale assim, e tentar de novo daria o mesmo
 * erro: só recarregar a página resolve.
 *
 * @returns {{ estado: "carregando"|import("@/features/financeiro/dados/taxas").EstadoDasTaxas, linhas: import("@/features/financeiro/dados/taxas").Taxa[], estabelecimento: string|null, semEstabelecimento: boolean, carregar: () => Promise<void>, tentarDeNovo: () => void }}
 */
export function useTaxasPagamento() {
  const { tenant, loading } = useSessao();
  const tenantId = tenant?.id ?? null;
  // Com o sistema ainda abrindo não se sabe de quem é a tela, e a leitura não valeria.
  const abrindo = !tenantId && Boolean(loading);
  const [leitura, setLeitura] = useState(CARREGANDO);
  const vezRef = useRef(0);

  // Só a última leitura pedida entra na tela.
  const carregar = useCallback(async () => {
    const vez = ++vezRef.current;
    const lida = await lerTaxas(tenantId);
    if (vez === vezRef.current) setLeitura(lida);
  }, [tenantId]);

  useEffect(() => { if (!abrindo) carregar(); }, [abrindo, carregar]);

  const tentarDeNovo = () => {
    setLeitura(CARREGANDO);
    carregar();
  };

  return { ...leitura, estabelecimento: tenantId ?? leitura.estabelecimento, semEstabelecimento: !tenantId && !abrindo, carregar, tentarDeNovo };
}
