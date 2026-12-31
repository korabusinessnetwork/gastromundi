import { useOffline } from "@/context/AppContext";
import { pedidosGuardados, porQueNaoEntraram, seloDosGuardados, tituloDosGuardados } from "@/features/comandas/regras/avisoDoPedidoGuardado";
import { filaOffline } from "@/lib/offline/filaApp";
import PedidoGuardado from "./PedidoGuardado";
import QuadroDeGuardados from "./QuadroDeGuardados";

/**
 * Rodada 348 (TD121): os pedidos lançados sem internet numa comanda que outro aparelho fechou antes de eles chegarem.
 * Antes saíam da fila calados, e o item não ia para comanda nenhuma nem para a cozinha.
 *
 * Aparece no celular e no computador, para quem estiver no aparelho em que o pedido foi feito e for do mesmo
 * estabelecimento, até alguém lançar de novo ou descartar. Recolhe num selo, e um pedido novo o abre outra vez.
 *
 * Por que é intuitivo: o cartão mostra o pedido como a cozinha o leria, a comanda, a hora e quem lançou, e tem dois
 * botões com o nome do que fazem. Antes de lançar, diz em qual comanda o pedido vai entrar.
 *
 * @param {{ aoMudar: () => void }} props `aoMudar`: a fila mudou fora do reenvio
 */
export default function AvisoPedidosGuardados({ aoMudar }) {
  // O contador da fila é do `useOffline`, e muda a cada passada: é ele que desenha o aviso de novo.
  const { estabelecimentoDaqui } = useOffline();
  const cartoes = pedidosGuardados(filaOffline.listar(), estabelecimentoDaqui?.());
  const n = cartoes.length;
  return (
    <QuadroDeGuardados
      nome="Pedidos que não entraram na comanda" cartoes={cartoes} titulo={tituloDosGuardados(n)} selo={seloDosGuardados(n)}
      porque={n > 0 ? porQueNaoEntraram(cartoes) : ""} aoMudar={aoMudar}
    >
      {(cartao, acoes) => <PedidoGuardado key={cartao.chave} cartao={cartao} {...acoes} />}
    </QuadroDeGuardados>
  );
}
