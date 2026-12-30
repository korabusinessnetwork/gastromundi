import { useEffect, useReducer, useState } from "react";
import { LuCircleCheck, LuTriangleAlert } from "react-icons/lu";
import { useOffline } from "@/context/AppContext";
import {
  POR_QUE_NAO_ENTRARAM, POR_QUE_NAO_ENTROU, pedidosGuardados, seloDosGuardados, tituloDosGuardados,
} from "@/features/comandas/regras/avisoDoPedidoGuardado";
import { filaOffline } from "@/lib/offline/filaApp";
import PedidoGuardado from "./PedidoGuardado";
// O mesmo aviso das vendas guardadas (rodada 210), no mesmo canto e com o mesmo Recolher: só o que é daqui está no CSS daqui.
import "@/features/caixa/desktop/AvisoVendasGuardadas.css";
import "./AvisoPedidosGuardados.css";

/** Quanto tempo o "Pedido lançado" fica na tela. */
const MS_DO_LANCADO = 6000;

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
  const [, redesenhar] = useReducer((n) => n + 1, 0);
  // As operações que estavam no aviso quando ele foi recolhido.
  const [recolhidoCom, setRecolhidoCom] = useState(null);
  const [lancado, setLancado] = useState(null);
  useEffect(() => {
    if (!lancado) return undefined;
    const relogio = setTimeout(() => setLancado(null), MS_DO_LANCADO);
    return () => clearTimeout(relogio);
  }, [lancado]);

  const cartoes = pedidosGuardados(filaOffline.listar(), estabelecimentoDaqui?.());
  const uids = cartoes.flatMap(({ pedidos }) => pedidos.map(({ uid }) => uid));
  const n = cartoes.length;
  const recolhido = recolhidoCom !== null && uids.every((uid) => recolhidoCom.includes(uid));
  const mudou = () => { aoMudar?.(); redesenhar(); };

  return (
    <>
      {lancado && (
        <div className="aviso-pedido-lancado" role="status">
          <LuCircleCheck size={18} aria-hidden="true" />
          {lancado.texto}
        </div>
      )}
      {n > 0 && recolhido && (
        <button type="button" className="aviso-vendas-guardadas-selo aviso-pedidos-guardados-selo" aria-expanded="false" onClick={() => setRecolhidoCom(null)}>
          <LuTriangleAlert size={18} aria-hidden="true" />
          {seloDosGuardados(n)}
        </button>
      )}
      {n > 0 && !recolhido && (
        <section className="aviso-vendas-guardadas aviso-pedidos-guardados" aria-label="Pedidos que não entraram na comanda">
          <div className="aviso-vendas-guardadas__cabecalho">
            <div className="aviso-vendas-guardadas__titulo">
              <LuTriangleAlert size={18} aria-hidden="true" />
              {tituloDosGuardados(n)}
            </div>
            <button type="button" className="aviso-vendas-guardadas__recolher" aria-expanded="true" onClick={() => setRecolhidoCom(uids)}>
              Recolher
            </button>
          </div>
          <p className="aviso-vendas-guardadas__texto">{n === 1 ? POR_QUE_NAO_ENTROU : POR_QUE_NAO_ENTRARAM}</p>
          <ul className="aviso-vendas-guardadas__lista">
            {cartoes.map((cartao) => (
              <PedidoGuardado key={cartao.chave} cartao={cartao} aoMudar={mudou} aoResolver={(texto) => setLancado({ texto })} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
