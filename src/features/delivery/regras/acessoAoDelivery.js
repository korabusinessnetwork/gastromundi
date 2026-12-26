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
// delivery, então nunca vê a lista nem botão que o banco recusaria.
//
// Escolher o entregador (e o valor da corrida) é de quem anda com o pedido:
// o caixa que manda sair registra quem leva, senão a corrida fica sem
// entregador no pagamento e o WhatsApp de saída vai sem o nome. O banco
// aceita (delivery_pedido_so_operacao deixa mudar entregador_id e
// valor_entregador). Ajuste da rodada 291.
//
// Cancelar fica com a gerência, como o computador já fazia. Isso é regra da
// tela: o banco aceita o caixa cancelando pela API (pendência do dono,
// registrada no spec da rodada 291 e no DELIVERY.md).
//
// A configuração do delivery (cardápio, complementos, entregadores, entrega e
// taxas) continua com a permissão de produtos, que o estabelecimento liga por
// cargo. Abrir e fechar a loja pelo topo e cadastrar entregador gravam a
// configuração (config_delivery, delivery_entregadores), que o banco só
// aceita da gerência: pedem as duas coisas (segurança S-1 da rodada 291).
//
// Pura: testada em acessoAoDelivery.test.js.
// ──────────────────────────────────────────────────────────────────
import MODULOS from "@/constants/modulos";

/** Cargos que o banco deixa ler o pedido, mudar a etapa e registrar a venda da entrega. */
export const CARGOS_DOS_PEDIDOS = Object.freeze(["caixa", "gerente", "admin"]);

/** Cargos que cancelam o pedido, abrem e fecham a loja e cadastram entregador. */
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
 *   abrirTela: boolean, abrirFecharLoja: boolean, cadastrarEntregadores: boolean,
 *   ajustarCorridaEncerrada: boolean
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
    // Quem manda sair escolhe quem leva (ajuste da rodada 291).
    atribuirEntregador: verPedidos,
    // Depois de entregue, ou com a corrida já paga, trocar o entregador ou o
    // valor mexe no pagamento dele: fica com a gerência (integração da 291).
    ajustarCorridaEncerrada: verPedidos && gerencia,
    configurar,
    // O Fechamento lê os pedidos e as vendas: só com a configuração e com um
    // cargo que o banco deixa ler os dois, senão a tela mostraria tudo zerado.
    fechamento: configurar && lePedidos,
    abrirTela: verPedidos || configurar,
    // O botão Abrir/Fechar delivery do topo grava config_delivery.aberto: é
    // configuração (permissão de produtos) e o banco só aceita a gerência.
    abrirFecharLoja: configurar && gerencia,
    // O cadastro da aba Entregadores: a mesma conta, pelo mesmo motivo.
    cadastrarEntregadores: configurar && gerencia,
  };
}

/**
 * O pedido leva entregador? Só a entrega: na retirada o cliente busca no balcão,
 * sem entregador nem corrida (DELIVERY.md, Como receber; rodada 298). O pedido
 * antigo, de antes de `tipo_entrega`, era sempre entrega.
 *
 * @param {{ tipo_entrega?: string|null }|null|undefined} pedido
 */
export function pedidoTemEntregador(pedido) {
  return Boolean(pedido) && pedido.tipo_entrega !== "retirada";
}

/**
 * Se quem tem este acesso troca o entregador e o valor da corrida DESTE pedido.
 * O caixa escolhe quem leva enquanto o pedido anda; no pedido entregue, ou com
 * a corrida já paga ao entregador, a troca mexe no pagamento dele e fica com a
 * gerência. No pedido cancelado ninguém troca, e na retirada também não: ela não
 * tem entregador (rodada 298; o banco recusa desde a 20270430).
 *
 * @param {ReturnType<typeof acessoAoDelivery>|null|undefined} acesso
 * @param {{ status?: string, tipo_entrega?: string|null, entregador_pago_em?: string|null }|null|undefined} pedido
 */
export function mudarEntregadorDoPedido(acesso, pedido) {
  if (!acesso?.atribuirEntregador || !pedidoTemEntregador(pedido) || pedido.status === "cancelado") return false;
  if (acesso.ajustarCorridaEncerrada) return true;
  const corridaPaga = pedido.entregador_pago_em != null && pedido.entregador_pago_em !== "";
  return pedido.status !== "entregue" && !corridaPaga;
}
