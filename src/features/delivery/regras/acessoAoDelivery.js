// ──────────────────────────────────────────────────────────────────
// Quem abre a central de pedidos do delivery e quem pode cada ação
// (rodada 291, QA de 24/12/2026, g4).
//
// Antes eram três regras: a rota, a central do app e o Palm pediam a
// permissão de produtos; o cartão do computador mostrava os botões só à
// gerência; e o celular mostrava avançar e cancelar a quem entrasse. O caixa,
// que o banco deixa confirmar a entrega, não tinha caminho no computador.
//
// A regra é a do banco, que decide pelo cargo do login:
//   • ler o pedido: delivery_pedidos_select_caixa_up (20260814);
//   • mudar a etapa: delivery_pedidos_update_caixa_up (20270207);
//   • a venda da entrega: o teste de cargo de registrar_venda_delivery
//     (20270306).
// Os três aceitam caixa, gerente e administrador. O garçom não lê pedido do
// delivery, então nunca vê a lista nem botão que o banco recusaria. Cancelar
// e escolher o entregador ficam com a gerência, como o computador já fazia
// (o banco aceitaria o caixa; restringir na tela nunca mostra botão que o
// banco recusa, só deixa de mostrar um que ele aceitaria). A configuração do
// delivery (cardápio, complementos, entregadores, entrega e taxas) continua
// com a permissão de produtos, que o estabelecimento liga por cargo.
//
// Pura: testada em acessoAoDelivery.test.js.
// ──────────────────────────────────────────────────────────────────
import MODULOS from "@/constants/modulos";

/** Cargos que o banco deixa ler o pedido, mudar a etapa e registrar a venda da entrega. */
export const CARGOS_DOS_PEDIDOS = Object.freeze(["caixa", "gerente", "admin"]);

/** Cargos que cancelam o pedido e escolhem o entregador. */
export const CARGOS_QUE_CANCELAM = Object.freeze(["gerente", "admin"]);

/**
 * O que este usuário pode no delivery.
 *
 * @param {{ role?: string, permissions?: Record<string, boolean> }|null|undefined} usuario
 * @param {((modulo: string) => boolean)|boolean} moduloHabilitado - a função
 *   da sessão, ou o módulo Delivery já resolvido
 * @returns {{
 *   verPedidos: boolean, avancar: boolean, cancelar: boolean,
 *   atribuirEntregador: boolean, configurar: boolean, fechamento: boolean,
 *   abrirTela: boolean
 * }}
 */
export function acessoAoDelivery(usuario, moduloHabilitado) {
  const temModulo = typeof moduloHabilitado === "function"
    ? Boolean(moduloHabilitado(MODULOS.DELIVERY))
    : Boolean(moduloHabilitado);
  const cargo = usuario?.role;
  const lePedidos = CARGOS_DOS_PEDIDOS.includes(cargo);
  const gerencia = CARGOS_QUE_CANCELAM.includes(cargo);

  // A lista ao vivo, o aviso de pedido novo e a aba Pedidos.
  const verPedidos = temModulo && lePedidos;
  // As abas de configuração do delivery.
  const configurar = temModulo && Boolean(usuario?.permissions?.produtos);

  return {
    verPedidos,
    // Aceitar e preparar, saiu para entrega (ou pronto para retirar) e
    // confirmar a entrega (ou a retirada).
    avancar: verPedidos,
    cancelar: verPedidos && gerencia,
    atribuirEntregador: verPedidos && gerencia,
    configurar,
    // O Fechamento lê os pedidos e as vendas: só com a configuração e com um
    // cargo que o banco deixa ler os dois, senão a tela mostraria tudo zerado.
    fechamento: configurar && lePedidos,
    abrirTela: verPedidos || configurar,
  };
}
