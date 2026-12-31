import { useOffline } from "@/context/AppContext";
import { seloDasTransferencias, tituloDasTransferencias, transferenciasGuardadas } from "@/features/comandas/regras/avisoDaTransferencia";
import { filaOffline } from "@/lib/offline/filaApp";
import QuadroDeGuardados from "./QuadroDeGuardados";
import TransferenciaGuardada from "./TransferenciaGuardada";

/**
 * Rodada 348, ajuste 3 da revisão: a transferência feita sem internet para uma comanda que outro aparelho fechou. Os
 * itens não saem de onde estavam, como acontece com internet, e a tela conta. Não há Descartar: tirar item da conta é
 * cancelamento, com senha.
 *
 * Por que é intuitivo: a frase diz o que não aconteceu e onde os itens estão, e na maioria das vezes não há nada a fazer
 * além de ler.
 *
 * @param {{ aoMudar: () => void }} props `aoMudar`: a fila mudou fora do reenvio
 */
export default function AvisoDasTransferencias({ aoMudar }) {
  const { estabelecimentoDaqui } = useOffline();
  const cartoes = transferenciasGuardadas(filaOffline.listar(), estabelecimentoDaqui?.());
  const n = cartoes.length;
  return (
    <QuadroDeGuardados
      nome="Transferências que não aconteceram" cartoes={cartoes} titulo={tituloDasTransferencias(n)} selo={seloDasTransferencias(n)} aoMudar={aoMudar}
    >
      {(cartao, acoes) => <TransferenciaGuardada key={cartao.chave} cartao={cartao} {...acoes} />}
    </QuadroDeGuardados>
  );
}
