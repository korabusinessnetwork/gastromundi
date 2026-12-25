import { useEffect, useRef } from "react";
import { diasDoPeriodo, pedidosNoPeriodo, textoDosAgendados } from "@/features/delivery/regras/diasFechados";
import ConferenciaDosPedidos from "./ConferenciaDosPedidos";
import { estaNaTela, trazerParaATela } from "./trazerParaATela";

/**
 * O que aconteceu com o toque, no lugar em que a pessoa tocou: marcou, tirou, ou por que
 * não foi. Depois de marcar, diz também quantos pedidos já estavam agendados para o
 * período, com o caminho até eles e até a linha do dia. A tela não vai sozinha até a
 * linha: quem marca três feriados seguidos perderia o lugar.
 *
 * A caixa chega à vista ao aparecer. A contagem vem um instante depois e a faz crescer: a
 * tela só acompanha se a pessoa ainda está olhando para ela.
 *
 * @param {object} props
 * @param {{tipo: "ok"|"erro", texto: string, periodo?: object}} props.recado
 * @param {Array} props.pedidos os agendados da loja
 * @param {object} props.horario config_delivery.horario
 * @param {object} props.conferencia { estado, tentouDeNovo, onConferir }
 * @param {boolean} props.salvando
 * @param {() => void} props.onVerNaLista
 * @param {(pedido: object) => void} [props.onVerPedido]
 */
export default function RespostaDosDias({ recado, pedidos, horario, conferencia, salvando, onVerNaLista, onVerPedido }) {
  const caixa = useRef(null);
  const { tipo, texto, periodo } = recado;
  const erro = tipo === "erro";
  const agendados = periodo ? pedidosNoPeriodo(pedidos, periodo, horario) : [];
  const umDia = periodo && diasDoPeriodo(periodo) === 1;

  useEffect(() => trazerParaATela(caixa.current), [recado]);
  useEffect(() => {
    if (estaNaTela(caixa.current)) trazerParaATela(caixa.current);
  }, [conferencia.estado]);

  return (
    <div className={`dias-fechados__resposta dias-fechados__resposta--${tipo}`} ref={caixa}>
      <div role={erro ? "alert" : "status"}>
        <p className={`dias-fechados__recado dias-fechados__recado--${tipo}`}>{texto}</p>
        {agendados.length > 0 && (
          <p className="dias-fechados__agendados">
            {textoDosAgendados(agendados.length, umDia)}: fale com {agendados.length === 1 ? "o cliente" : "os clientes"}.
            {!onVerPedido && (agendados.length === 1 ? " Ele está em Delivery, Pedidos." : " Eles estão em Delivery, Pedidos.")}
          </p>
        )}
      </div>
      {periodo && (
        <>
          <ConferenciaDosPedidos {...conferencia} para={umDia ? "esse dia" : "esses dias"} tem={agendados.length > 0} salvando={salvando} />
          <div className="dias-fechados__acoes">
            {agendados.length > 0 && onVerPedido && (
              <button type="button" className="dias-fechados__botao" onClick={() => onVerPedido(agendados[0])} disabled={salvando}>
                {agendados.length === 1 ? "Ver o pedido" : "Ver os pedidos"}
              </button>
            )}
            <button type="button" className="dias-fechados__botao" onClick={onVerNaLista} disabled={salvando}>
              Ver na lista
            </button>
          </div>
        </>
      )}
    </div>
  );
}
