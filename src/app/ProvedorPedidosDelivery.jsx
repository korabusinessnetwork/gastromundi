import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useSessao } from "@/context/AppContext";
import MODULOS from "@/constants/modulos";
import { CentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import { useMontarCentralPedidosDelivery } from "@/features/delivery/hooks/useMontarCentralPedidosDelivery";
import { podeComecarAgendado } from "@/features/delivery/regras/agendamento";
import AvisoDeAgendados from "./AvisoDeAgendados";
import AvisoPedidosDelivery from "./AvisoPedidosDelivery";

const ROTA_DELIVERY = "/app/delivery";

/** O caminho é do Palm (celular)? */
function ehDoPalm(caminho) {
  return caminho === "/palm" || caminho.startsWith("/palm/");
}

/**
 * A central de pedidos do delivery no nível do app (revisão do delivery de
 * 2026-12-18, item 3). Antes, a escuta de pedido novo morava dentro da aba
 * Pedidos e morria com ela: quem passava a noite na Frente de Caixa não
 * ouvia nada. Montada em volta do computador (/app) e do celular (/palm), ela
 * fica viva em qualquer tela: lista ao vivo, som, notificação do sistema e o
 * aviso clicável por cima da tela.
 *
 * Só liga para quem pode ver o delivery, com a mesma regra da rota
 * /app/delivery: permissão de produtos e módulo Delivery no plano. Para os
 * outros é transparente, com uma exceção (rodada 300): o Caixa padrão não abre o
 * Delivery, mas é quem o banco deixa começar o pedido agendado, que não tem
 * comanda até alguém começar. Ele recebe só o aviso da hora, com o botão ali
 * mesmo (AvisoDeAgendados). Ele vem antes da tela porque, encolhido, é uma faixa
 * que a empurra para baixo em vez de cobrir o cabeçalho dela.
 *
 * A árvore de baixo nunca é remontada quando o acesso muda (a carga do
 * estabelecimento chega depois do primeiro desenho), porque o provedor está
 * sempre lá, e ela, no mesmo lugar; só o valor dele muda.
 */
export default function ProvedorPedidosDelivery({ children }) {
  const { currentUser, moduloHabilitado, tenant } = useSessao();
  const navigate = useNavigate();
  const location = useLocation();
  const temDelivery = Boolean(moduloHabilitado?.(MODULOS.DELIVERY));
  const ativo = temDelivery && Boolean(currentUser?.permissions?.produtos);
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

  const central = useMontarCentralPedidosDelivery({ ativo, aoAbrirPedido });

  return (
    <CentralPedidosDelivery.Provider value={ativo ? central : null}>
      {soOsAgendados && <AvisoDeAgendados key={currentUser.id} operador={currentUser.username} loja={tenant} />}
      {children}
      {ativo && <AvisoPedidosDelivery central={central} />}
    </CentralPedidosDelivery.Provider>
  );
}
