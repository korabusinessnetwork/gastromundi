import { useMemo, useState } from "react";
import { useCatalogo, useSessao } from "@/context/AppContext";
import { useBaseDoPreco } from "@/features/cardapio/hooks/useBaseDoPreco";
import { useMudarPreco } from "@/features/cardapio/hooks/useMudarPreco";
import { fichaDoProduto, sugerirPreco } from "@/features/cardapio/regras/precoSugerido";
import { cmvAcimaDoEsperado } from "@/features/dashboard/regras/painel";
import { formatarReais } from "@/lib/dinheiro";

const APARELHO_ATRASADO = "Este aparelho ainda mostra o preço de antes nas outras telas: recarregue a página.";

/**
 * A lista dos produtos com custo acima do máximo, com o preço sugerido de cada um
 * e a mudança de preço, um por vez (rodada 322).
 *
 * As fichas são lidas de novo ao abrir a lista: o Dashboard pode estar aberto há
 * horas, e sugerir sobre custo velho faria cobrar barato. Enquanto elas não
 * chegam, ou se não chegarem, vale a lista que o Dashboard já tinha (`cmv`), sem
 * sugestão.
 */
export function useProdutosAcimaDoMaximo(cmv) {
  const { products } = useCatalogo();
  const { currentUser } = useSessao();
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

  // O preço que outro aparelho pôs já resolveu? É a mesma conta que tira o produto da lista.
  const jaCabe = (id, preco) => preco > 0
    && cmvAcimaDoEsperado([{ ...products.find((p) => p.id === id), price: preco }], base.fichas, base.limite).acima.length === 0;

  const recadoDe = (item, para, r) => {
    const atraso = r.precoAgora === undefined || r.telaEmDia ? "" : APARELHO_ATRASADO;
    if (r.ok) {
      return {
        tom: "ok",
        texto: `O preço de ${item.nome} mudou de ${formatarReais(item.preco)} para ${formatarReais(para)}.`,
        resto: atraso || "Em outro aparelho que já está aberto, o preço novo aparece ao recarregar a página.",
      };
    }
    const texto = `${item.nome}: ${r.mensagem}`;
    if (r.precoAgora === undefined) return { tom: "erro", texto };
    return jaCabe(item.id, r.precoAgora)
      ? { tom: "info", texto, resto: `Com o preço de agora, o custo já cabe no máximo da loja, e o produto saiu da lista. ${atraso}` }
      : { tom: "erro", texto, resto: `Confira e escolha de novo. ${atraso}` };
  };

  /** @returns {Promise<boolean>} se não há mais o que escolher neste produto */
  const mudar = async (item, para) => {
    setMudandoId(item.id);
    setRecado(null);
    const naLista = Number(products.find((p) => p.id === item.id)?.price);
    const r = await mudarPreco({ id: item.id, name: item.nome, price: item.preco }, para);
    if (r.precoAgora !== undefined && !r.telaEmDia) setCorrigidos((c) => ({ ...c, [item.id]: { de: naLista, para: r.precoAgora } }));
    setMudandoId(null);
    const novo = recadoDe(item, para, r);
    setRecado(novo);
    return novo.tom !== "erro";
  };

  return { estado, base, itens, semFicha, limite, tentarDeNovo, mudarLimite, podeMudar, mudar, mudandoId, recado, usuario: currentUser };
}
