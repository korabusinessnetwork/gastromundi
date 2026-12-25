import { useEffect, useRef } from "react";
import { usePedidoDaMesa } from "./usePedidoDaMesa";
import { useLancarConferindo } from "./useLancarConferindo";
import { pedidosNoCarrinho } from "@/features/qrNaMesa/regras/pedidoDaMesa";

const AVISO_MS = 5_000;
const CARRINHO_OCUPADO = "Há um pedido no seu carrinho que ainda não foi lançado. Lance ou limpe o carrinho primeiro.";
const COM_ESPERA = "Há pedidos em espera neste celular. Envie os que estão em espera primeiro.";
const SEM_ESPERA = "O pedido da mesa é lançado direto, sem ficar em espera.";

/**
 * O celular do garçom com o pedido da mesa (rodada 310): recebe o que `useMobilePage`
 * devolve e devolve a mesma coisa, mais `pedidoDaMesa`. No celular o carrinho é um só, e a
 * comanda é dita na hora de lançar: aqui ela já vem preenchida.
 *
 * O pedido da mesa não vai para a espera: lá os itens se juntam aos de outro pedido, e a
 * marca dele se perderia.
 */
export function useCelularComPedidoDaMesa(tela) {
  const relogio = useRef(null);
  useEffect(() => () => clearTimeout(relogio.current), []);
  const avisar = (texto) => {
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

  const pedido = usePedidoDaMesa({
    products: tela.products,
    abertas: tela.abertas,
    cartItems: tela.cartItems,
    setCartItems: tela.setCartItems,
    emUsoPorOutro: tela.emUsoPorOutro,
    avisar,
    impedimento: () => (tela.cartItems.length > 0 ? CARRINHO_OCUPADO : tela.esperas.length > 0 ? COM_ESPERA : ""),
    entrar: (_destino, mao) => {
      preencher(mao.destino);
      tela.setCartItems(mao.prontos);
      tela.setAba("pedido");
      if (mao.porEscolher.length === 0) tela.setCartAberto(true);
    },
    aoCompletar: () => tela.setCartAberto(true),
  });
  const { acao, conferindo } = useLancarConferindo(tela, pedido);

  const { naMao, chegou, largar } = pedido;
  const vazio = tela.cartItems.length === 0;
  const estavaVazio = useRef(true);
  useEffect(() => {
    // "Limpar carrinho" desiste do pedido inteiro, também do que esperava a escolha.
    const limpou = vazio && !estavaVazio.current;
    estavaVazio.current = vazio;
    if (!naMao) return;
    if (!naMao.entrou) chegou();
    else if (limpou) largar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [naMao, vazio]);

  const [falta] = naMao?.porEscolher ?? [];
  const comAComanda = (abrir) => () => {
    if (falta) { pedido.escolher(falta.chave, falta.qtd === 1); return; }
    abrir();
    if (naMao) preencher(naMao.destino);
  };
  return {
    ...tela,
    salvando: tela.salvando || conferindo,
    abrirModalLancar: comAComanda(tela.abrirModalLancar),
    ...(tela.lancarESair ? { lancarESair: comAComanda(tela.lancarESair) } : {}),
    handleLancar: async () => {
      const lancou = await acao("handleLancar")();
      if (lancou === false) tela.setShowLancar(false);
    },
    porEmEspera: () => (pedidosNoCarrinho(tela.cartItems).length > 0 ? tela.setLancErro(SEM_ESPERA) : tela.porEmEspera()),
    pedidoDaMesa: pedido,
  };
}
