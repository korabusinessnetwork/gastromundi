import { useCallback } from "react";
import { matchPath, useLocation, useNavigate } from "react-router-dom";
import MODULOS from "@/constants/modulos";
import { useSessao } from "@/context/AppContext";
import { acessoAoDelivery } from "@/features/delivery/regras/acessoAoDelivery";
import { CentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import { useMontarCentralPedidosDelivery } from "@/features/delivery/hooks/useMontarCentralPedidosDelivery";
import { podeComecarAgendado } from "@/features/delivery/regras/agendamento";
import AvisoDeAgendados from "./AvisoDeAgendados";
import AvisoPedidosDelivery from "./AvisoPedidosDelivery";
import FaixaDosAgendados from "./FaixaDosAgendados";

const ROTA_DELIVERY = "/app/delivery";

/** O caminho é do Palm (celular)? */
function ehDoPalm(caminho) {
  return caminho === "/palm" || caminho.startsWith("/palm/");
}

/**
 * O caminho é da tela do Delivery do computador, em qualquer aba? Pela regra do
 * próprio roteador, que não diferencia maiúsculas: /app/Delivery digitado na barra
 * abre a mesma tela, e a faixa tem de saber disso.
 */
function ehDaTelaDoDelivery(caminho) {
  return matchPath({ path: ROTA_DELIVERY, end: false }, caminho) !== null;
}

/**
 * A central de pedidos do delivery no nível do app (revisão do delivery de
 * 2026-12-18, item 3). Antes, a escuta de pedido novo morava dentro da aba
 * Pedidos e morria com ela: quem passava a noite na Frente de Caixa não
 * ouvia nada. Montada em volta do computador (/app) e do celular (/palm), ela
 * fica viva em qualquer tela: lista ao vivo, som, notificação do sistema e o
 * aviso clicável por cima da tela.
 *
 * Só liga para quem vê os pedidos do delivery, pela regra única do delivery
 * (regras/acessoAoDelivery.js, rodada 291): o cargo que o banco deixa ler o
 * pedido (caixa, gerente e administrador) e o módulo Delivery no plano. Antes
 * pedia a permissão de produtos, e o caixa, que confirma a entrega, nunca
 * ouvia o pedido novo. Para os outros é transparente.
 *
 * O pedido agendado (rodada 300 da main, specs/agendar-pedido-com-a-loja-fechada.md)
 * só vira comanda quando alguém toca em Começar o preparo, e a hora de começar
 * chega pela central, com o mesmo som do pedido novo. A main nasceu com a regra
 * antiga, em que o Caixa padrão não abria o Delivery, e deu a ele só o aviso da
 * hora (AvisoDeAgendados). Com a regra da rodada 291, quem começa o agendado
 * (CARGOS_QUE_COMECAM) já lê os pedidos e ouve a central inteira; o aviso só dos
 * agendados fica para um cargo que comece e não leia, o que hoje não existe. Ele
 * vem antes da tela porque, encolhido, é uma faixa que a empurra para baixo em vez
 * de cobrir o cabeçalho dela.
 *
 * Quem ouve o agendado pela central também não o perde no X (reteste 3 da rodada
 * 298): o aviso encolhe para a mesma faixa (FaixaDosAgendados), que vem antes da
 * tela pelo mesmo motivo e fica até o pedido começar ou ser cancelado. Na tela do
 * Delivery ela sai, porque o pedido está ali, e sai pela rota, em qualquer aba: a
 * aba Pedidos só existe com ela escolhida, e a faixa por aba fazia a casca descer e
 * subir a cada troca entre Pedidos e Cardápio (ajuste da revisão do aviso do agendado).
 *
 * A árvore de baixo nunca é remontada quando o acesso muda (a carga do
 * estabelecimento chega depois do primeiro desenho), porque o provedor está
 * sempre lá, e ela, no mesmo lugar; só o valor dele muda.
 */
export default function ProvedorPedidosDelivery({ children }) {
  const { currentUser, moduloHabilitado, tenant } = useSessao();
  const navigate = useNavigate();
  const location = useLocation();
  const ativo = acessoAoDelivery(currentUser, moduloHabilitado).verPedidos;
  const temDelivery = Boolean(moduloHabilitado?.(MODULOS.DELIVERY));
  const soOsAgendados = temDelivery && !ativo && podeComecarAgendado(currentUser);

  const caminho = location.pathname;
  const aoAbrirPedido = useCallback(() => {
    // No Palm o pedido abre dentro do próprio celular: a central já gravou o
    // foco, e o Palm abre o módulo Delivery por ele (useMobilePage). Levar
    // para /app tirava a pessoa do Palm e a deixava no layout do computador,
    // sem caminho de volta.
    if (ehDoPalm(caminho)) return;
    if (caminho !== ROTA_DELIVERY) navigate(ROTA_DELIVERY);
  }, [caminho, navigate]);

  const central = useMontarCentralPedidosDelivery({ ativo, aoAbrirPedido, naTelaDoDelivery: ehDaTelaDoDelivery(caminho) });

  return (
    <CentralPedidosDelivery.Provider value={ativo ? central : null}>
      {soOsAgendados && <AvisoDeAgendados key={currentUser.id} operador={currentUser} loja={tenant} />}
      {ativo && <FaixaDosAgendados quantos={central.agendadosNaFaixa} onAbrir={central.reabrirAgendados} />}
      {children}
      {ativo && <AvisoPedidosDelivery central={central} />}
    </CentralPedidosDelivery.Provider>
  );
}
