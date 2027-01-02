import { useCallback, useEffect, useRef, useState } from "react";
import { useSessao } from "@/context/AppContext";
import { lerBaseDoPreco } from "@/features/cardapio/dados/baseDoPreco";
import { noPrazo } from "@/lib/dados/mudarConfig";

const NADA_LIDO = { base: null, falhou: false };

/**
 * As fichas, o custo máximo e o que mais o preço sugerido precisa, lidos de novo
 * a cada vez que a tela abre. Quem usa é só tela da gestão: o componente que
 * chama este gancho não pode ser montado para o caixa nem para o garçom.
 *
 * A leitura vale para a pessoa e o estabelecimento que a pediram: trocando
 * qualquer um dos dois, o que estava aqui deixa de aparecer na mesma hora, e a
 * resposta atrasada da leitura anterior é ignorada.
 *
 * @returns {{ estado: "carregando"|"ok"|"erro", base: object|null, tentarDeNovo: () => void, mudarLimite: (valor: number) => void }}
 */
export function useBaseDoPreco() {
  const { tenant, loading, currentUser } = useSessao();
  const tenantId = tenant?.id;
  // Ao recarregar a página, a tela aparece antes de o estabelecimento chegar.
  const abrindo = loading && !tenantId;
  const deQuem = `${tenantId}|${currentUser?.id}`;
  const [lido, setLido] = useState(NADA_LIDO);
  const vez = useRef(0);

  const ler = useCallback(async () => {
    const minha = ++vez.current;
    setLido(NADA_LIDO);
    const resposta = await noPrazo(lerBaseDoPreco(tenantId));
    if (minha !== vez.current) return;
    setLido({ deQuem, base: resposta?.data ?? null, falhou: !resposta?.data });
  }, [tenantId, deQuem]);

  useEffect(() => {
    if (!abrindo) ler();
    return () => { vez.current += 1; };
  }, [ler, abrindo]);

  // O custo máximo que a pessoa acabou de trocar, sem ler tudo de novo.
  const mudarLimite = useCallback((limite) => setLido((l) => (l.base ? { ...l, base: { ...l.base, limite } } : l)), []);

  const { base, falhou } = lido.deQuem === deQuem ? lido : NADA_LIDO;
  return { estado: falhou ? "erro" : base ? "ok" : "carregando", base, tentarDeNovo: ler, mudarLimite };
}
