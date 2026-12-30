import { useEffect } from "react";
import SeletorEscolhas from "@/features/pdv/desktop/SeletorEscolhas";
import PedidoDaMesa from "@/features/qrNaMesa/componentes/PedidoDaMesa";

/**
 * O pedido da mesa na Frente de Caixa, com a janela de escolhas da grade de produtos.
 *
 * No carrinho, o que já foi lançado vem antes do que falta lançar. Numa tela baixa, com a
 * comanda cheia, os itens que acabaram de chegar ficavam abaixo da dobra: a lista desce
 * até eles, porque é o que a pessoa vai conferir. Só quando entra item do pedido: o que ela
 * acrescenta cria linha (rodada 340), e a lista não sai de baixo do dedo dela.
 */
export default function PedidoDaMesaNoPdv({ tela, chamados }) {
  const { pedidoDaMesa: { naMao }, mode } = tela;
  const quantos = naMao?.entrou ? naMao.prontos.length : 0;
  useEffect(() => {
    if (quantos === 0) return;
    const [primeiro] = document.querySelectorAll(".cart-panel__item--novo");
    const lista = primeiro?.closest(".cart-panel__lista");
    if (lista) lista.scrollTop += primeiro.getBoundingClientRect().top - lista.getBoundingClientRect().top;
  }, [quantos]);
  return <PedidoDaMesa tela={tela} chamados={chamados} Seletor={SeletorEscolhas} noCarrinho={mode === "pedido"} />;
}
