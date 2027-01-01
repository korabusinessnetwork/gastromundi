import { useEffect, useReducer, useState } from "react";
import { LuCircleCheck, LuTriangleAlert } from "react-icons/lu";
// O mesmo aviso das vendas guardadas (rodada 210), no mesmo canto e com o mesmo Recolher: só o que é daqui está no CSS daqui.
import "@/features/caixa/desktop/AvisoVendasGuardadas.css";
import "./AvisoPedidosGuardados.css";

/** Quanto tempo o "Pedido lançado" fica na tela. */
const MS_DO_LANCADO = 6000;

/**
 * A caixa do aviso do que a fila sem internet guardou e só uma pessoa resolve (rodada 348): o título, o porquê, um cartão
 * para cada um, e o Recolher num selo. Uma operação nova o abre outra vez.
 *
 * @param {{ nome: string, cartoes: object[], titulo: string, selo: string, porque?: string, aoMudar: () => void,
 *   children: (cartao: object, acoes: { aoMudar: () => void, aoResolver: (texto: string) => void }) => React.ReactNode }} props
 *   `aoMudar`: a fila mudou fora do reenvio. `children`: o cartão
 */
export default function QuadroDeGuardados({ nome, cartoes, titulo, selo, porque, aoMudar, children }) {
  const [, redesenhar] = useReducer((n) => n + 1, 0);
  // As operações que estavam no aviso quando ele foi recolhido.
  const [recolhidoCom, setRecolhidoCom] = useState(null);
  const [lancado, setLancado] = useState(null);
  useEffect(() => {
    if (!lancado) return undefined;
    const relogio = setTimeout(() => setLancado(null), MS_DO_LANCADO);
    return () => clearTimeout(relogio);
  }, [lancado]);

  const uids = cartoes.flatMap(({ pedidos }) => pedidos.map(({ uid }) => uid));
  const n = cartoes.length;
  const recolhido = recolhidoCom !== null && uids.every((uid) => recolhidoCom.includes(uid));
  const acoes = { aoMudar: () => { aoMudar?.(); redesenhar(); }, aoResolver: (texto) => setLancado({ texto }) };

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
          {selo}
        </button>
      )}
      {n > 0 && !recolhido && (
        <section className="aviso-vendas-guardadas aviso-pedidos-guardados" aria-label={nome}>
          <div className="aviso-vendas-guardadas__cabecalho">
            <div className="aviso-vendas-guardadas__titulo">
              <LuTriangleAlert size={18} aria-hidden="true" />
              {titulo}
            </div>
            <button type="button" className="aviso-vendas-guardadas__recolher" aria-expanded="true" onClick={() => setRecolhidoCom(uids)}>
              Recolher
            </button>
          </div>
          {porque && <p className="aviso-vendas-guardadas__texto">{porque}</p>}
          <ul className="aviso-vendas-guardadas__lista">
            {cartoes.map((cartao) => children(cartao, acoes))}
          </ul>
        </section>
      )}
    </>
  );
}
