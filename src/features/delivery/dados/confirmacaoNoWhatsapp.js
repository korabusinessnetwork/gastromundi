import { carregarConfigDelivery } from "./admin";
import { carregarItensPedido, carregarPedido, linkWhatsAppDoPedido } from "./deliveryPedidos";

/**
 * O link do WhatsApp com a mensagem ao cliente já escrita, na loja que ligou a
 * confirmação (aba Entrega), ou `null`: a loja não usa, ou o pedido não tem
 * telefone utilizável. Aba que se abre sozinha sem nada dentro é pior que aba
 * nenhuma.
 *
 * Os itens são buscados aqui: a confirmação vale muito mais com a lista do que sem
 * ela, e é justamente na confirmação que o cliente pega o item trocado enquanto
 * ainda dá para refazer na cozinha. Falha ao buscar não impede o aviso, ele sai sem
 * a lista.
 *
 * @param {object} pedido com o `status` em que ACABOU de entrar, não o em que
 *   estava: quem saiu para entrega não pode receber "recebemos seu pedido"
 * @param {object|null} config a linha de config_delivery
 * @param {{ nome?: string, entregador?: string }} [loja]
 * @returns {Promise<string|null>}
 */
export async function linkDaConfirmacao(pedido, config, loja = {}) {
  if (!config?.whatsapp_no_aceite) return null;
  const { data: itens } = await carregarItensPedido(pedido.id);
  return linkWhatsAppDoPedido(pedido, { ...loja, tempoPreparo: config.tempo_preparo_min }, itens ?? []);
}

/**
 * O mesmo link para quem começou um pedido agendado sem abrir o Delivery
 * (AvisoDeAgendados): a configuração e o pedido inteiro são lidos só agora, e só na
 * loja que usa a confirmação. O aviso em si não lê o endereço.
 *
 * @param {object} pedido como veio de listarPedidosAgendados
 * @param {string} [nomeDaLoja]
 * @returns {Promise<string|null>} nunca lança: sem o link, o preparo começou igual
 */
export async function linkDaConfirmacaoDoAgendado(pedido, nomeDaLoja) {
  try {
    const { data: config } = await carregarConfigDelivery();
    if (!config?.whatsapp_no_aceite) return null;
    const { data: inteiro } = await carregarPedido(pedido.id);
    return await linkDaConfirmacao({ ...pedido, ...inteiro, status: "em_preparo" }, config, { nome: nomeDaLoja });
  } catch {
    return null;
  }
}
