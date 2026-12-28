import { useState } from "react";
import { LuTriangleAlert } from "react-icons/lu";
import { diasDoPeriodo, nomeDoPeriodo, textoDoPeriodo, textoDosAgendados } from "@/features/delivery/regras/diasFechados";

/**
 * Um dia, ou período, em que a loja não abre, na lista de DiasFechados. Tirar pergunta
 * antes, porque a loja volta a receber pedido nele. No controle manual não volta nem
 * deixa de receber, quem decide é a pessoa, e a pergunta diz isso.
 *
 * O pedido que já estava agendado para o dia continua marcado, e quem resolve é a
 * pessoa: a linha diz quantos são e leva até o primeiro. Quem não abre o Delivery
 * (sem `onVerPedido`) lê onde eles estão.
 *
 * @param {object} props
 * @param {string} props.id para a tela levar até a linha, que por isso recebe foco
 * @param {{de: string, ate: string}} props.periodo
 * @param {string} props.hoje "AAAA-MM-DD"
 * @param {Array} props.pedidos os agendados que caem nele, do mais próximo ao mais distante
 * @param {boolean} props.noAutomatico o horário automático governa o delivery
 * @param {boolean} props.salvando
 * @param {() => void} props.onTirar
 * @param {(pedido: object) => void} [props.onVerPedido]
 */
export default function DiaFechadoLinha({ id, periodo, hoje, pedidos, noAutomatico, salvando, onTirar, onVerPedido }) {
  const [confirmando, setConfirmando] = useState(false);
  const nome = nomeDoPeriodo(periodo);
  const texto = textoDoPeriodo(periodo, hoje);
  const dias = diasDoPeriodo(periodo);
  const um = dias === 1;

  return (
    <li className="dias-fechados__item" id={id} tabIndex={-1}>
      <div className="dias-fechados__linha">
        <div className="dias-fechados__quando">
          {nome && <strong>{nome}</strong>}
          <span className={nome ? "dias-fechados__data" : "dias-fechados__data dias-fechados__data--so"}>{texto}</span>
          {!um && <span className="dias-fechados__data">{dias} dias</span>}
        </div>
        {!confirmando && (
          <button
            type="button"
            className="dias-fechados__botao"
            onClick={() => setConfirmando(true)}
            disabled={salvando}
            aria-label={`Tirar ${nome ? `${nome}, ` : ""}${texto}`}
          >
            Tirar
          </button>
        )}
      </div>

      {confirmando && (
        <div className="dias-fechados__pergunta">
          <span>
            {noAutomatico
              ? `A loja volta a abrir ${um ? "nesse dia" : "nesses dias"}. Tirar da lista?`
              : "No controle manual, quem abre e fecha o delivery é você, e isso não muda. Tirar da lista?"}
          </span>
          <div className="dias-fechados__acoes">
            <button type="button" className="dias-fechados__botao dias-fechados__botao--tirar" onClick={onTirar} disabled={salvando}>
              Sim, tirar
            </button>
            <button type="button" className="dias-fechados__botao" onClick={() => setConfirmando(false)} disabled={salvando}>
              Deixar marcado
            </button>
          </div>
        </div>
      )}

      {pedidos.length > 0 && (
        <div className="dias-fechados__aviso" role="alert">
          <LuTriangleAlert aria-hidden="true" />
          <span>
            {textoDosAgendados(pedidos.length, um)}.{" "}
            {pedidos.length === 1
              ? "Ele continua marcado: fale com o cliente, e cancele se não for sair."
              : "Eles continuam marcados: fale com os clientes, e cancele o que não for sair."}
            {!onVerPedido && (pedidos.length === 1 ? " Ele está em Delivery, Pedidos." : " Eles estão em Delivery, Pedidos.")}
          </span>
          {onVerPedido && (
            <button type="button" className="dias-fechados__botao" onClick={() => onVerPedido(pedidos[0])} disabled={salvando}>
              {pedidos.length === 1 ? "Ver o pedido" : "Ver os pedidos"}
            </button>
          )}
        </div>
      )}
    </li>
  );
}
