import { LuBellRing, LuChevronDown } from "react-icons/lu";
// O desenho da faixa mora com o desconto que cada tela faz da altura dela, e a
// guarda (src/lib/avisoPorCimaDaTelaGuard.test.js) lê os dois de lá.
import "./FaixaDosAgendados.css";

/**
 * O aviso da hora de começar o pedido agendado, encolhido: uma faixa no alto, que
 * empurra a tela para baixo em vez de cobrir os botões dela (rodada 300 da main,
 * ajuste 2). Um toque traz o aviso de volta. Ela fica enquanto houver pedido
 * agendado que alguém tirou da frente e ninguém começou ou cancelou. A da central
 * sai na tela do Delivery, a tela inteira e não por aba, para a casca não descer e
 * subir dentro da mesma tela (useMontarCentralPedidosDelivery).
 *
 * Montada pelo provedor da central de pedidos do delivery, para quem lê os pedidos
 * (caixa, gerente e administrador, reteste 3 da rodada 298), que são os mesmos que
 * começam o agendado. O aviso só dos agendados, que também a montava, saiu na rodada
 * 335 (TD094). Tem de vir antes da tela no provedor: o desconto da altura é do irmão
 * que vem depois (`.aviso-agendados__faixa ~ .desktop-layout`).
 *
 * Intuitivo porque diz quantos pedidos esperam, o alvo é a largura inteira e nada do
 * que a pessoa estava usando some de debaixo do dedo.
 *
 * @param {object} props
 * @param {number} props.quantos pedidos agendados para começar; sem nenhum, não há faixa
 * @param {() => void} props.onAbrir traz o aviso de volta
 */
export default function FaixaDosAgendados({ quantos, onAbrir }) {
  if (!(quantos > 0)) return null;
  return (
    <button type="button" className="aviso-agendados__faixa" onClick={onAbrir}>
      <LuBellRing className="aviso-agendados__faixa-icone" aria-hidden="true" />
      <span className="aviso-agendados__faixa-texto">
        {quantos === 1 ? "1 pedido agendado para começar" : `${quantos} pedidos agendados para começar`}
      </span>
      <LuChevronDown className="aviso-agendados__faixa-icone" aria-hidden="true" />
    </button>
  );
}
