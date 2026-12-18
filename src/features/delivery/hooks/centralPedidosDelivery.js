import { createContext, useContext, useEffect } from "react";

/**
 * A central de pedidos do delivery: a lista ao vivo, o aviso de pedido novo e
 * o som, montados uma vez no nível do app (src/app/ProvedorPedidosDelivery.jsx)
 * para valer em qualquer tela do estabelecimento, e não só com a aba Pedidos
 * aberta. Fora do provedor (teste de uma tela sozinha, usuário sem acesso ao
 * delivery) o valor é null e cada tela segue por conta própria.
 *
 * Formato do valor: veja useCentralPedidosDelivery.
 */
export const CentralPedidosDelivery = createContext(null);

/** A central do app, ou null fora do provedor. */
export function useCentralPedidosDelivery() {
  return useContext(CentralPedidosDelivery);
}

/**
 * Avisa a central que um quadro de pedidos (aba Pedidos do computador, módulo
 * Delivery do celular) está na tela enquanto este componente estiver montado.
 * Com o quadro na frente o aviso por cima da tela não aparece, porque o pedido
 * novo já está ali; o som e a notificação do sistema continuam, uma vez só.
 *
 * @returns o mesmo valor de useCentralPedidosDelivery
 */
export function usePainelDePedidosAberto() {
  const central = useContext(CentralPedidosDelivery);
  const registrar = central?.registrarPainelAberto;
  useEffect(() => (registrar ? registrar() : undefined), [registrar]);
  return central;
}
