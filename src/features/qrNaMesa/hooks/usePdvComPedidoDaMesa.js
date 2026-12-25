import { useEffect } from "react";
import { usePedidoDaMesa } from "./usePedidoDaMesa";
import { useLancarConferindo } from "./useLancarConferindo";

/**
 * A Frente de Caixa com o pedido da mesa (rodada 310): recebe o que `usePdv` devolve e
 * devolve a mesma coisa, mais `pedidoDaMesa`. Entrar na comanda, abrir outra e lançar são
 * os caminhos de sempre; aqui só se espera a comanda abrir para pôr os itens no carrinho.
 */
export function usePdvComPedidoDaMesa(tela) {
  const pedido = usePedidoDaMesa({
    products: tela.products,
    abertas: tela.abertas,
    cartItems: tela.cartItems,
    setCartItems: tela.setCartItems,
    emUsoPorOutro: tela.emUsoPorOutro,
    avisar: (texto) => tela.notify?.(texto, "err"),
    entrar: ({ order, numero }, { mesa }) => (order ? tela.handleSelectComanda(order) : tela.handleOpenEmpty(numero, { mesa })),
  });
  const { acao, conferindo } = useLancarConferindo(tela, pedido);

  // A comanda nova passa pela janela da mesa, e entrar limpa o carrinho: os itens só
  // entram com a comanda na tela. Quem cancela a janela, volta para a lista, ou perde a
  // comanda para outro aparelho deixa o pedido onde estava, à espera na faixa.
  const { naMao, chegou, largar } = pedido;
  const naComanda = tela.mode === "pedido" && Boolean(tela.selected);
  const pedindoAMesa = Boolean(tela.showMesa);
  const { setCartItems, setAbaAtiva, isMob } = tela;
  useEffect(() => {
    if (!naMao) return;
    if (naMao.entrou) { if (!naComanda) largar(); return; }
    if (naComanda) {
      setCartItems(naMao.prontos);
      if (isMob) setAbaAtiva("carrinho");
      chegou();
    } else if (!pedindoAMesa) largar();
    // As funções vêm da tela de agora, e mudam a cada desenho.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [naMao, naComanda, pedindoAMesa]);

  return {
    ...tela,
    salvando: tela.salvando || conferindo,
    handleLancar: acao("handleLancar"),
    handleFinalizar: acao("handleFinalizar"),
    // O "Lançar e sair" da pergunta do Sair, quando a tela o tem.
    ...(tela.lancarESair ? { lancarESair: acao("lancarESair") } : {}),
    pedidoDaMesa: pedido,
  };
}
