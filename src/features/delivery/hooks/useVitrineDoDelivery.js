import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { lerVitrineDoDelivery } from "@/features/delivery/dados/vitrineDoDelivery";

/**
 * O que o cliente vê no cardápio online desta loja (rodada 291, g9): os ids
 * de produto e de combo que a vitrine mostra, ou null enquanto não leu ou
 * quando a leitura falhou (aí o painel decide pelo cadastro). A loja que
 * nunca salvou o delivery vem com `semConfig` (segurança A-1 da rodada 291).
 *
 * `recarregar` relê; quem muda o cardápio (chave de produto ou de combo,
 * importação, edição) chama depois de gravar. A resposta de uma leitura
 * antiga não passa por cima da de uma mais nova.
 *
 * `lendo` diz que há uma leitura em voo, e a vitrine devolvida leva
 * `relendo: true` nesse tempo: ela é a de antes da última mudança, e o painel
 * não afirma, por ela, que o item recém ligado ficou fora do site (ajuste da
 * rodada 291, ponto 5 da revisão). `recarregar` marca a leitura na hora em
 * que é chamado, antes de esperar o banco.
 */
export function useVitrineDoDelivery(slug) {
  const [lida, setLida] = useState(null);
  const [lendo, setLendo] = useState(true);
  const ultima = useRef(0);

  const recarregar = useCallback(async () => {
    const minha = ++ultima.current;
    setLendo(true);
    const { data } = await lerVitrineDoDelivery(slug);
    if (minha !== ultima.current) return;
    setLida(data ?? null);
    setLendo(false);
  }, [slug]);

  useEffect(() => {
    recarregar();
  }, [recarregar]);

  const vitrine = useMemo(() => (lida ? { ...lida, relendo: lendo } : null), [lida, lendo]);
  return { vitrine, lendo, recarregar };
}
