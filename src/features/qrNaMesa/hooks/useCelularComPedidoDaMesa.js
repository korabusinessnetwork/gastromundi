import { useEffect, useRef, useState } from "react";
import { usePedidoDaMesa } from "./usePedidoDaMesa";
import { useLancarConferindo } from "./useLancarConferindo";
import { rotuloDaMesa } from "@/features/qrNaMesa/regras/enderecoDaMesa";

const AVISO_MS = 5_000;
const CARRINHO_OCUPADO = "Há um pedido no seu carrinho que ainda não foi lançado. Lance ou limpe o carrinho primeiro.";
const COM_ESPERA = "Há pedidos em espera neste celular. Envie os que estão em espera primeiro.";
// Com o carrinho vazio, o que falta escolher ainda prende a vez: sem isto, o segundo pedido
// tirava o primeiro da tela sem dizer nada.
const faltaEscolher = ({ mesa }) => `Ainda falta escolher itens do pedido da ${rotuloDaMesa(mesa)}. Termine, ou tire o que falta, na aba Pedido.`;
const SEM_ESPERA = "O pedido da mesa é lançado direto, sem ficar em espera.";

/**
 * O celular do garçom com o pedido da mesa (rodada 320): recebe o que `useMobilePage`
 * devolve e devolve a mesma coisa, mais `pedidoDaMesa`. No celular o carrinho é um só, e a
 * comanda é dita na hora de lançar: aqui ela já vem preenchida.
 *
 * O pedido da mesa não vai para a espera: lá os itens se juntam aos de outro pedido, e a
 * marca dele se perderia.
 */
export function useCelularComPedidoDaMesa(tela) {
  const relogio = useRef(null);
  useEffect(() => () => clearTimeout(relogio.current), []);
  // A frase que espera a pessoa ler: o aviso comum some em segundos, e o celular pode estar
  // no bolso. Ela fica no alto da página, e o carrinho aberto cobre a página inteira: ele fecha
  // para ela aparecer (ajuste 1 da revisão da rodada 340).
  const [porLer, setPorLer] = useState(null);
  const avisar = (texto, esperar) => {
    if (esperar) {
      setPorLer({ id: esperar, texto });
      tela.setCartAberto(false, { pelaTela: true });
      return;
    }
    tela.setToast(texto);
    clearTimeout(relogio.current);
    relogio.current = setTimeout(() => tela.setToast(""), AVISO_MS);
  };
  const preencher = ({ comanda, mesa, apelido }) => {
    tela.setLancComanda(comanda);
    tela.setLancMesa(mesa);
    tela.setLancApelido(apelido);
    tela.setLancErro("");
  };

  const travados = tela.mudancasDoCarrinho.filter((m) => m.trava).map((m) => tela.cartItems[m.indice]);
  const pedido = usePedidoDaMesa({
    products: tela.products,
    abertas: tela.abertas,
    cartItems: tela.cartItems,
    setCartItems: tela.setCartItems,
    emUsoPorOutro: tela.emUsoPorOutro,
    avisar,
    tirarAviso: (id) => setPorLer((atual) => (atual?.id === id ? null : atual)),
    impedimento: ({ vendo, naMao: emMaos }) => {
      if (tela.cartItems.length > 0) return CARRINHO_OCUPADO;
      if (tela.esperas.length > 0) return COM_ESPERA;
      return emMaos?.porEscolher.length > 0 && emMaos.id !== vendo.id ? faltaEscolher(emMaos) : "";
    },
    entrar: (_destino, mao) => {
      preencher(mao.destino);
      tela.setCartItems(mao.prontos);
      tela.setAba("pedido");
      if (mao.porEscolher.length === 0) tela.setCartAberto(true);
    },
    aoCompletar: () => tela.setCartAberto(true),
    // Com a janela de lançar aberta, ela ficaria pedindo a comanda de um pedido que já saiu.
    aoPerder: () => tela.setShowLancar(false),
    naoVai: (item) => travados.includes(item),
    // Desde a rodada 343 o carrinho do celular tem o Obs. do computador.
    escreveObs: true,
  });
  const { acao, conferindo } = useLancarConferindo(tela, pedido, (t) => t.lancComanda.trim());

  const { naMao, chegou, largar } = pedido;
  // No celular não há comanda para esperar abrir: os itens já entraram.
  useEffect(() => {
    if (naMao && !naMao.entrou) chegou();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [naMao]);
  // A comanda escrita no lançamento fica presa em uso por este celular enquanto a aba Pedido
  // está aberta. Ela é do pedido, e sai da mão com ele; a que a pessoa digitou fica.
  const destino = useRef(null);
  useEffect(() => {
    const doPedido = destino.current;
    destino.current = naMao?.destino ?? null;
    if (!doPedido || naMao) return;
    const soltar = (mudar, escrito) => mudar((atual) => (atual === escrito ? "" : atual));
    soltar(tela.setLancComanda, doPedido.comanda);
    soltar(tela.setLancMesa, doPedido.mesa);
    soltar(tela.setLancApelido, doPedido.apelido);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [naMao]);

  const [falta] = naMao?.porEscolher ?? [];
  const comAComanda = (abrir) => () => {
    if (falta) { pedido.escolher(falta.chave, falta.qtd === 1); return; }
    abrir();
    if (naMao) preencher(naMao.destino);
  };
  return {
    ...tela,
    salvando: tela.salvando || conferindo,
    // A tela só mexe no carrinho direto para esvaziá-lo, no Limpar carrinho: aí a pessoa
    // desiste do pedido inteiro. Tirar item a item não desiste do que falta escolher.
    setCartItems: (itens) => {
      if (Array.isArray(itens) && itens.length === 0) largar();
      tela.setCartItems(itens);
    },
    handleChangeQty: pedido.mudarQtd(tela.handleChangeQty),
    abrirModalLancar: comAComanda(tela.abrirModalLancar),
    ...(tela.lancarESair ? { lancarESair: () => {
      // A pergunta do Sair ficaria por cima da escolha que falta.
      if (falta) tela.continuarNoPedidoAoSair?.();
      comAComanda(tela.lancarESair)();
    } } : {}),
    handleLancar: async () => {
      const lancou = await acao("handleLancar")();
      if (lancou === false) tela.setShowLancar(false);
    },
    porEmEspera: () => (naMao ? tela.setLancErro(SEM_ESPERA) : tela.porEmEspera()),
    pedidoDaMesa: { ...pedido, porLer: porLer?.texto, jaLi: () => setPorLer(null) },
  };
}
