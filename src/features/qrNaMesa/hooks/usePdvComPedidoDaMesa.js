import { useEffect } from "react";
import { usePedidoDaMesa } from "./usePedidoDaMesa";
import { useLancarConferindo } from "./useLancarConferindo";

/**
 * A Frente de Caixa com o pedido da mesa (rodada 320): recebe o que `usePdv` devolve e
 * devolve a mesma coisa, mais `pedidoDaMesa`. Entrar na comanda, abrir outra e lançar são
 * os caminhos de sempre; aqui só se espera a comanda abrir para pôr os itens no carrinho.
 */
export function usePdvComPedidoDaMesa(tela) {
  const entrar = ({ order, numero }, { mesa }) => {
    if (!order) { tela.handleOpenEmpty(numero, { mesa }); return; }
    if (order.mesa) { tela.handleSelectComanda(order); return; }
    // A comanda aberta sem mesa entra pela mesma janela, com a do pedido já escrita. Sem
    // ela, o próximo pedido e a conta pedida por este QR Code não achariam a comanda.
    tela.setMesaInput(mesa);
    tela.setApelidoInput(order.apelido || "");
    tela.setMesaPendingOrder(order);
    tela.setShowMesa(true);
  };
  const pedido = usePedidoDaMesa({
    products: tela.products,
    abertas: tela.abertas,
    cartItems: tela.cartItems,
    setCartItems: tela.setCartItems,
    emUsoPorOutro: tela.emUsoPorOutro,
    avisar: (texto, porLer) => tela.notify?.(texto, "err", ...(porLer ? [{ fixo: true, chave: `pedido-da-mesa:${porLer}` }] : [])),
    tirarAviso: (id) => tela.notify?.("", "ok", { chave: `pedido-da-mesa:${id}` }),
    entrar,
    // A pergunta do Voltar e do Sair conta os itens por lançar, e eles acabaram de sair.
    aoPerder: () => tela.continuarNoPedido?.(),
    escreveObs: true,
  });
  const { acao, conferindo, desistir } = useLancarConferindo(tela, pedido, (t) => t.selected?.id, (t) => t.mode !== "pedido" || !t.selected);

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
    // Enquanto só confere, nada foi gravado: Sair sem lançar vale, e a resposta que chegar
    // depois não lança. Quando já está gravando, a tela pede para esperar.
    soConferindo: conferindo && !tela.salvando,
    handleBack: (...args) => { desistir(); return tela.handleBack(...args); },
    handleChangeQty: pedido.mudarQtd(tela.handleChangeQty),
    ...(tela.sairSemLancar ? { sairSemLancar: () => { desistir(); return tela.sairSemLancar(); } } : {}),
    handleLancar: acao("handleLancar"),
    handleFinalizar: acao("handleFinalizar"),
    // O "Lançar e sair" da pergunta do Voltar e do Sair. Se não deu para lançar, a pergunta
    // fecha: ela ficaria por cima da escolha que falta.
    ...(tela.lancarESair ? { lancarESair: async () => {
      const lancou = await acao("lancarESair")();
      if (lancou === false) tela.continuarNoPedido?.();
      return lancou;
    } } : {}),
    pedidoDaMesa: pedido,
  };
}
