import { useCallback, useEffect, useRef, useState } from "react";
import { lerVitrineDoDelivery } from "@/features/delivery/dados/vitrineDoDelivery";

/**
 * O que o cliente vê no cardápio online desta loja (rodada 291, g9): os ids
 * de produto e de combo que a vitrine mostra, ou null enquanto não leu ou
 * quando a leitura falhou (aí o painel decide pelo cadastro).
 *
 * `recarregar` relê; quem muda o cardápio (chave de produto ou de combo,
 * importação, edição) chama depois de gravar. A resposta de uma leitura
 * antiga não passa por cima da de uma mais nova.
 */
export function useVitrineDoDelivery(slug) {
  const [vitrine, setVitrine] = useState(null);
  const ultima = useRef(0);

  const recarregar = useCallback(async () => {
    const minha = ++ultima.current;
    const { data } = await lerVitrineDoDelivery(slug);
    if (minha === ultima.current) setVitrine(data ?? null);
  }, [slug]);

  useEffect(() => {
    recarregar();
  }, [recarregar]);

  return { vitrine, recarregar };
}
