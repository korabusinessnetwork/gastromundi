import { LuBellRing, LuX } from "react-icons/lu";
import { textoDoAvisoNaTela } from "@/features/delivery/regras/deliveryAlertas";
import { STATUS_AGENDADO } from "@/features/delivery/regras/agendamento";
import BotaoAtivarSom from "./BotaoAtivarSom";
import "./AvisoPedidosDelivery.css";

/**
 * O aviso de pedido de delivery por cima de qualquer tela do estabelecimento.
 *
 * Duas partes, cada uma só quando faz falta:
 *  • Pedido novo: quem pediu e quanto, num cartão que leva ao pedido com um
 *    toque. Some sozinho quando alguém aceita, cancela ou abre o quadro de
 *    pedidos, e tem o X para tirar da frente. Com o quadro de pedidos na tela
 *    ele não aparece: o pedido já está ali, e o aviso seria repetido. O agendado
 *    cuja hora chegou também vem aqui; o X o encolhe para a faixa no alto
 *    (FaixaDosAgendados, montada pelo provedor antes da tela), e este aviso,
 *    quando volta a abrir, fica abaixo dela (FaixaDosAgendados.css). O X diz o
 *    que faz: "Deixar para depois" quando o cartão só tem agendados, que ele só
 *    encolhe, como o X do aviso só dos agendados, e "Fechar aviso" quando há
 *    pedido de sempre, que ele fecha de verdade (ajuste da revisão do aviso do
 *    agendado, rodada 298).
 *  • Som bloqueado: o navegador só toca som depois que alguém tocou na
 *    página (recarga sozinha por versão nova, computador que acabou de
 *    ligar). Aí aparece o botão "Ativar som dos pedidos" (BotaoAtivarSom).
 *
 * Intuitivo porque diz o que aconteceu com palavras do balcão ("Novo pedido
 * de delivery", "Pedido 1042, Ana, R$ 58,00"), a ação está escrita no próprio
 * cartão ("Ver pedido") e o problema do som vem com a solução no botão.
 *
 * @param {{ central: object }} props o valor da CentralPedidosDelivery
 */
export default function AvisoPedidosDelivery({ central }) {
  const { avisados = [], painelAberto, avisosLigados, som, ativarSom, abrirPedido, dispensarAviso } = central ?? {};
  const mostrarPedido = avisados.length > 0 && !painelAberto;
  const mostrarSom = Boolean(avisosLigados) && som === "bloqueado";
  if (!mostrarPedido && !mostrarSom) return null;

  const texto = textoDoAvisoNaTela(avisados);
  // Os agendados o X não fecha: encolhe para a faixa, de onde voltam com um toque.
  const rotuloDoX = avisados.every((p) => p?.status === STATUS_AGENDADO) ? "Deixar para depois" : "Fechar aviso";

  return (
    <div className="aviso-delivery">
      {mostrarPedido && (
        <div className="aviso-delivery__pedido" role="alert">
          <button type="button" className="aviso-delivery__abrir" onClick={() => abrirPedido(avisados[0])}>
            <LuBellRing className="aviso-delivery__icone" aria-hidden="true" />
            <span className="aviso-delivery__textos">
              <span className="aviso-delivery__titulo">{texto.titulo}</span>
              {texto.detalhe && <span className="aviso-delivery__detalhe">{texto.detalhe}</span>}
            </span>
            <span className="aviso-delivery__acao">{texto.acao}</span>
          </button>
          <button
            type="button"
            className="aviso-delivery__fechar"
            onClick={dispensarAviso}
            aria-label={rotuloDoX}
            title={rotuloDoX}
          >
            <LuX aria-hidden="true" />
          </button>
        </div>
      )}
      {mostrarSom && <BotaoAtivarSom onAtivar={ativarSom} />}
    </div>
  );
}
