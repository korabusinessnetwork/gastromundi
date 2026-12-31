import { useEffect, useMemo, useState } from "react";
import { produtoVendavel } from "@/features/cardapio/regras/categoriasProduto";
import { porQueSaiuDaVenda } from "@/features/cardapio/regras/acabou";
import { comMontarDeNovo, itemDaEspera, itemDaGrade, textoDaTroca, trocarNaEspera, trocarNoCarrinho } from "@/features/comandas/regras/montarDeNovo";

const ESPERE_O_ENVIO = "Os pedidos estão sendo enviados. Espere terminar para trocar.";
const saiuDoPedido = (nome) => `${nome} saiu do pedido com esta janela aberta, e nada foi trocado. Feche para conferir.`;

/**
 * O item do celular que travou porque a escolha acabou, montado de novo no mesmo lugar (rodada 350): do toque em Montar de
 * novo até a troca, no carrinho e na espera. O que pode, o que muda e o que a tela diz estão em montarDeNovo.js.
 *
 * Entre o toque e o confirmar o pedido pode mudar: o produto acaba, a pessoa limpa o carrinho, um envio começa. Por isso o
 * item é procurado de novo a cada desenho, e a folha diz o que aconteceu e trava, em vez de trocar outro ou trazê-lo de volta.
 *
 * @param {{ products: object[], gruposPorProduto: object, cargaOpcoes: string, itens: object[], setItens: Function,
 *   esperas: object[], setEsperas: Function, enviando: boolean, telaPrincipal: boolean }} tela `itens` e `esperas`: como foram
 *   montados, e não com o preço de agora
 * @returns {{ comMontar: (mudancas: object[], itens: object[]) => object[], doCarrinho: Function, daEspera: Function, folha: object|null, toques: number, segurarOToque: () => void }}
 *   `doCarrinho(chave, mudanca)` e `daEspera(comanda, mudanca)` abrem a folha; `folha` são as propriedades dela; `toques` muda
 *   quando ela abre, quando ela sai e a cada `segurarOToque`: é a chave de `SeguraOToque`
 */
export function useMontarDeNovo({ products, gruposPorProduto, cargaOpcoes, itens, setItens, esperas, setEsperas, enviando, telaPrincipal }) {
  const comMontar = useMemo(() => {
    const daGrade = { products, gruposPorProduto, cargaOpcoes };
    return (mudancas, dosItens) => comMontarDeNovo(mudancas, dosItens, daGrade);
  }, [products, gruposPorProduto, cargaOpcoes]);

  // O item que está sendo montado: onde ele está, e o produto e as opções de quando a folha abriu, como na grade.
  const [montando, setMontando] = useState(null);
  const [toques, setToques] = useState(0);
  const segurarOToque = () => setToques((n) => n + 1);
  const mudarFolha = (qual) => {
    setMontando(qual);
    segurarOToque();
  };
  // O caixa que fecha vale como desistir, como na pergunta da observação do cliente (rodada 349).
  useEffect(() => { if (!telaPrincipal) setMontando(null); }, [telaPrincipal]);

  const abrir = (onde, { montar, nome }) => {
    if (enviando || !montar?.pode) return;
    mudarFolha({ ...onde, nome, produto: montar.produto, grupos: montar.grupos });
  };

  let folha = null;
  if (montando) {
    const { chave, espera, nome, grupos } = montando;
    const item = espera ? itemDaEspera(esperas, espera) : itens.find((i) => i._key === chave);
    const produto = products.find((p) => p.id === montando.produto.id) ?? { ...montando.produto, active: false };
    const impedimento = [
      !item && saiuDoPedido(nome),
      !produtoVendavel(produto) && porQueSaiuDaVenda(produto),
      enviando && ESPERE_O_ENVIO,
    ].find(Boolean) || "";
    folha = {
      titulo: produto.name, precoBase: Number(produto.price) || 0, grupos, products,
      nota: item ? textoDaTroca(item) : "", qtd: item?.qty ?? 1, textoConfirmar: "Trocar no pedido", impedimento,
      onConfirmar: (escolhas) => {
        if (impedimento) return impedimento;
        const montado = itemDaGrade(produto, grupos, escolhas);
        if (espera) setEsperas((prev) => trocarNaEspera(prev, espera, montado, Date.now()));
        else setItens((prev) => trocarNoCarrinho(prev, chave, montado));
        mudarFolha(null);
        return "";
      },
      onFechar: () => mudarFolha(null),
    };
  }

  return {
    comMontar, folha, toques, segurarOToque,
    doCarrinho: (chave, mudanca) => abrir({ chave }, mudanca),
    daEspera: (comanda, mudanca) => {
      const espera = esperas.find((e) => e.comanda === comanda);
      if (espera) abrir({ espera: { comanda, guardadaEm: espera.guardadaEm, indice: mudanca.indice } }, mudanca);
    },
  };
}
