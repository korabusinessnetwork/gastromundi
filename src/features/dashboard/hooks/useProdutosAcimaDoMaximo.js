import { useMemo, useState } from "react";
import { useCatalogo } from "@/context/AppContext";
import { useBaseDoPreco } from "@/features/cardapio/hooks/useBaseDoPreco";
import { useMudarPreco } from "@/features/cardapio/hooks/useMudarPreco";
import { fichaDoProduto, sugerirPreco } from "@/features/cardapio/regras/precoSugerido";
import { cmvAcimaDoEsperado } from "@/features/dashboard/regras/painel";
import { formatarReais } from "@/lib/dinheiro";

/**
 * A lista dos produtos com custo acima do máximo, com o preço sugerido de cada um
 * e a mudança de preço, um por vez (rodada 312).
 *
 * As fichas são lidas de novo ao abrir a lista: o Dashboard pode estar aberto há
 * horas, e sugerir sobre custo velho faria cobrar barato. Enquanto elas não
 * chegam, ou se não chegarem, vale a lista que o Dashboard já tinha (`cmv`), sem
 * sugestão.
 */
export function useProdutosAcimaDoMaximo(cmv) {
  const { products } = useCatalogo();
  const { estado, base, tentarDeNovo, mudarLimite } = useBaseDoPreco();
  const { podeMudar, mudarPreco } = useMudarPreco();
  const [mudandoId, setMudandoId] = useState(null);
  const [recado, setRecado] = useState(null);
  // O preço que se sabe que está no banco quando a releitura dos produtos falhou:
  // sem isto a lista seguiria mostrando o de antes.
  const [corrigidos, setCorrigidos] = useState({});

  const { itens, semFicha, limite } = useMemo(() => {
    if (!base) return { ...cmv, itens: cmv.acima };
    const comPrecoCerto = products.map((p) => {
      const c = corrigidos[p.id];
      return c && Number(p.price) === c.de ? { ...p, price: c.para } : p;
    });
    const lista = cmvAcimaDoEsperado(comPrecoCerto, base.fichas, base.limite);
    return {
      ...lista,
      itens: lista.acima.map((item) => {
        const produto = comPrecoCerto.find((p) => p.id === item.id);
        const conta = { ficha: fichaDoProduto(base.fichas, item.id), produto, limite: base.limite, produtos: products };
        return { ...item, sugestao: sugerirPreco(conta), comPreco: (preco) => sugerirPreco({ ...conta, preco }) };
      }),
    };
  }, [base, cmv, products, corrigidos]);

  /** @returns {Promise<boolean>} se o preço mudou */
  const mudar = async (item, para) => {
    setMudandoId(item.id);
    setRecado(null);
    const naLista = Number(products.find((p) => p.id === item.id)?.price);
    const r = await mudarPreco({ id: item.id, name: item.nome, price: item.preco }, para);
    if (r.precoAgora !== undefined && !r.telaEmDia) setCorrigidos((c) => ({ ...c, [item.id]: { de: naLista, para: r.precoAgora } }));
    setMudandoId(null);
    setRecado(r.ok
      ? {
        ok: true,
        texto: `O preço de ${item.nome} mudou de ${formatarReais(item.preco)} para ${formatarReais(para)}.`,
        resto: r.telaEmDia
          ? "Em outro aparelho que já está aberto, o preço novo aparece ao recarregar a página."
          : "Este aparelho ainda mostra o preço de antes nas outras telas: recarregue a página.",
      }
      : { ok: false, texto: `${item.nome}: ${r.mensagem}` });
    return r.ok;
  };

  return { estado, base, itens, semFicha, limite, tentarDeNovo, mudarLimite, podeMudar, mudar, mudandoId, recado };
}
