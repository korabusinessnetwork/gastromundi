import { useEffect, useState } from "react";
import { LuBellRing, LuX } from "react-icons/lu";
import ComecarPreparo from "@/features/delivery/componentes/ComecarPreparo";
import HorarioAgendado from "@/features/delivery/componentes/HorarioAgendado";
import { useHoraDosAgendados } from "@/features/delivery/hooks/useHoraDosAgendados";
import { useListaPedidosDelivery } from "@/features/delivery/hooks/usePedidosDelivery";
import { useSomDosPedidos } from "@/features/delivery/hooks/useSomDosPedidos";
import { lerPreferenciaDeAvisos, tituloDosAgendados } from "@/features/delivery/regras/deliveryAlertas";
import BotaoAtivarSom from "./BotaoAtivarSom";
import "./AvisoPedidosDelivery.css";
import "./AvisoDeAgendados.css";

/** Quanto tempo o recado do que acabou de acontecer fica na tela. */
const RECADO_MS = 8_000;

/** De quanto em quanto tempo o "há 12 min" anda. */
const RELOGIO_MS = 30_000;

/**
 * A hora de começar o pedido agendado, para quem pode começar e não abre o
 * Delivery: o Caixa padrão (rodada 300, ajuste 1). Aparece por cima de qualquer
 * tela, com o som do pedido novo, e o Começar o preparo fica no próprio aviso,
 * porque não há outra tela para onde levar a pessoa.
 *
 * Intuitivo porque repete o cartão do quadro de pedidos (a hora grande, há quanto
 * tempo atrasou, um botão só) e resolve ali mesmo. Quem está cobrando toca no X e
 * o aviso encolhe para uma linha, que continua à vista até o pedido começar: ele
 * não some, porque é o único caminho que esta pessoa tem.
 *
 * @param {{ operador?: string }} props login de quem está no sistema
 */
export default function AvisoDeAgendados({ operador }) {
  const { pedidos, carregando, recarregar } = useListaPedidosDelivery({ soAgendados: true });
  // O gosto deste aparelho, que se muda no quadro de pedidos do Delivery.
  const [avisosLigados] = useState(lerPreferenciaDeAvisos);
  // A loja que não agenda não tem o que ouvir: o som só é assunto quando há pedido.
  const comSom = avisosLigados && pedidos.length > 0;
  const { som, ativarSom } = useSomDosPedidos({ ativo: comSom });
  const { paraComecar, novos, dispensar, reabrir } = useHoraDosAgendados({ ativo: true, pedidos, carregando, avisosLigados });

  const [recado, setRecado] = useState(null);
  useEffect(() => {
    if (!recado) return undefined;
    const t = setTimeout(() => setRecado(null), RECADO_MS);
    return () => clearTimeout(t);
  }, [recado]);

  const temAtraso = paraComecar.length > 0;
  const [, redesenhar] = useState(0);
  useEffect(() => {
    if (!temAtraso) return undefined;
    const t = setInterval(() => redesenhar((n) => n + 1), RELOGIO_MS);
    return () => clearInterval(t);
  }, [temAtraso]);

  const aoComecar = (pedido, { jaComecou }) => {
    setRecado({
      tipo: "ok",
      texto: jaComecou
        ? `O pedido ${pedido.numero} já tinha sido começado em outro aparelho.`
        : `Pedido ${pedido.numero}: em preparo, foi para a cozinha.`,
    });
    recarregar();
  };
  const aoFalhar = (texto) => {
    setRecado({ tipo: "erro", texto });
    recarregar();
  };

  const mostrarSom = comSom && som === "bloqueado";
  if (!recado && !temAtraso && !mostrarSom) return null;

  return (
    <div className="aviso-delivery">
      {recado && (
        <p className={`aviso-agendados__recado aviso-agendados__recado--${recado.tipo}`} role={recado.tipo === "erro" ? "alert" : "status"}>
          {recado.texto}
        </p>
      )}

      {novos.length > 0 && (
        <section className="aviso-agendados">
          <div className="aviso-agendados__topo">
            <LuBellRing className="aviso-delivery__icone" aria-hidden="true" />
            <p className="aviso-agendados__titulo" role="alert">{tituloDosAgendados(paraComecar)}</p>
            <button type="button" className="aviso-delivery__fechar" onClick={dispensar} aria-label="Deixar para depois" title="Deixar para depois">
              <LuX aria-hidden="true" />
            </button>
          </div>
          <ul className="aviso-agendados__lista">
            {paraComecar.map((pedido) => (
              <li key={pedido.id} className="aviso-agendados__pedido">
                <p className="aviso-agendados__quem">{[`Pedido ${pedido.numero}`, pedido.cliente_nome].filter(Boolean).join(", ")}</p>
                <HorarioAgendado pedido={pedido} />
                <ComecarPreparo pedido={pedido} operador={operador} onComecou={(r) => aoComecar(pedido, r)} onErro={aoFalhar} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {temAtraso && novos.length === 0 && (
        <button type="button" className="aviso-agendados__encolhido" onClick={reabrir}>
          <LuBellRing className="aviso-delivery__icone" aria-hidden="true" />
          {paraComecar.length === 1 ? "1 pedido agendado para começar" : `${paraComecar.length} pedidos agendados para começar`}
        </button>
      )}

      {mostrarSom && <BotaoAtivarSom onAtivar={ativarSom} />}
    </div>
  );
}
