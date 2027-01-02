import { useCallback, useMemo, useRef } from "react";
import { matchPath, useLocation, useNavigate } from "react-router-dom";
import { useSessao } from "@/context/AppContext";
import { acessoAoDelivery } from "@/features/delivery/regras/acessoAoDelivery";
import { CentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import { useMontarCentralPedidosDelivery } from "@/features/delivery/hooks/useMontarCentralPedidosDelivery";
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
 * chega pela central, com o mesmo som do pedido novo. Quem começa o agendado
 * (CARGOS_QUE_COMECAM) é quem lê os pedidos pela regra da rodada 291, e por isso o
 * aviso só dos agendados, que a main deu ao Caixa da regra antiga, saiu na rodada
 * 335 (TD094): nenhum cargo chegava a ele.
 *
 * Quem ouve o agendado pela central não o perde no X (reteste 3 da rodada 298): o
 * aviso encolhe para uma faixa (FaixaDosAgendados), que vem antes da tela porque
 * a empurra para baixo em vez de cobrir o cabeçalho dela, e fica até o pedido
 * começar ou ser cancelado. Na tela do
 * Delivery ela sai, porque o pedido está ali, e sai pela rota, em qualquer aba: a
 * aba Pedidos só existe com ela escolhida, e a faixa por aba fazia a casca descer e
 * subir a cada troca entre Pedidos e Cardápio (ajuste da revisão do aviso do agendado).
 *
 * A árvore de baixo nunca é remontada quando o acesso muda (a carga do
 * estabelecimento chega depois do primeiro desenho), porque o provedor está
 * sempre lá, e ela, no mesmo lugar; só o valor dele muda.
 *
 * O "Ver pedido" do aviso troca de tela, e passa pela mesma guarda do menu
 * (integração das rodadas 330 a 336, resíduo da rodada 334): com item no
 * carrinho da Frente de Caixa, a pergunta do Voltar; com um lançamento correndo,
 * o pedido de esperar. O provedor fica por fora do layout do computador (na rota
 * /app ele o envolve), então o layout registra aqui o `antesDeTrocarDeTela` dele
 * (`registrarAntesDeTrocarDeTela`), e o aviso o consulta antes de navegar. Sem
 * guarda registrada (o Palm, ou o layout ainda não montado), navega direto.
 */
export default function ProvedorPedidosDelivery({ children }) {
  const { currentUser, moduloHabilitado } = useSessao();
  const navigate = useNavigate();
  const location = useLocation();
  const ativo = acessoAoDelivery(currentUser, moduloHabilitado).verPedidos;

  // A guarda da troca de tela do layout do computador: devolve true quando ficou
  // com a troca (perguntou ou pediu para esperar), e então chama `ir` ela mesma
  // se a pessoa escolher sair.
  const antesDeTrocarDeTela = useRef(null);
  const registrarAntesDeTrocarDeTela = useCallback((guarda) => {
    antesDeTrocarDeTela.current = guarda;
    return () => { if (antesDeTrocarDeTela.current === guarda) antesDeTrocarDeTela.current = null; };
  }, []);

  const caminho = location.pathname;
  const aoAbrirPedido = useCallback(() => {
    // No Palm o pedido abre dentro do próprio celular: a central já gravou o
    // foco, e o Palm abre o módulo Delivery por ele (useMobilePage). Levar
    // para /app tirava a pessoa do Palm e a deixava no layout do computador,
    // sem caminho de volta.
    if (ehDoPalm(caminho)) return;
    if (caminho === ROTA_DELIVERY) return;
    const ir = () => navigate(ROTA_DELIVERY);
    if (antesDeTrocarDeTela.current?.(ir)) return;
    ir();
  }, [caminho, navigate]);

  const central = useMontarCentralPedidosDelivery({ ativo, aoAbrirPedido, naTelaDoDelivery: ehDaTelaDoDelivery(caminho) });
  const valor = useMemo(
    () => (ativo ? { ...central, registrarAntesDeTrocarDeTela } : null),
    [ativo, central, registrarAntesDeTrocarDeTela],
  );

  return (
    <CentralPedidosDelivery.Provider value={valor}>
      {ativo && <FaixaDosAgendados quantos={central.agendadosNaFaixa} onAbrir={central.reabrirAgendados} />}
      {children}
      {ativo && <AvisoPedidosDelivery central={central} />}
    </CentralPedidosDelivery.Provider>
  );
}
