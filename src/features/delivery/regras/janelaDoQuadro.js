/**
 * A janela da lista ao vivo de pedidos do delivery (revisão do delivery de
 * 2026-12-18). A central mantém a lista carregada em qualquer tela do app e a
 * relê a cada pedido novo, então ela não pode trazer o histórico inteiro:
 * traz todo pedido em andamento, de qualquer data, e os já encerrados
 * (entregues e cancelados) só das últimas horas.
 */

/** Por quantas horas o pedido já encerrado continua no quadro de pedidos. */
export const HORAS_DE_ENCERRADOS_NO_QUADRO = 24;

/**
 * Desde quando o quadro mostra os pedidos já encerrados, em texto ISO: as
 * últimas 24 horas. Cobre o dia inteiro de hoje (o "pedidos hoje" do celular
 * continua certo) e o turno que passou da meia-noite. Pura (`agora`
 * injetável).
 *
 * @param {Date} [agora]
 * @returns {string}
 */
export function inicioDosEncerradosNoQuadro(agora = new Date()) {
  return new Date(agora.getTime() - HORAS_DE_ENCERRADOS_NO_QUADRO * 3_600_000).toISOString();
}

/**
 * A partir de quando a leitura de segurança pergunta por pedido novo: o
 * created_at do pedido mais novo da lista ou o começo da janela dos
 * encerrados, o que for mais recente.
 *
 * Sem o piso da janela a pergunta achava pedido que a lista nunca traz. Com a
 * lista vazia (de manhã, antes de abrir) ela perguntava se existia algum
 * pedido, e o entregue de dois dias atrás respondia que sim; com a lista só
 * com um pedido em andamento antigo, o entregue mais novo que ele fazia o
 * mesmo. A lista era relida inteira, voltava igual, e o ciclo se repetia a
 * cada minuto em cada aparelho aberto. Todo pedido criado dentro da janela
 * vem na lista, então o que passar deste marco e não estiver nela é pedido
 * novo de verdade.
 *
 * Devolve o created_at do jeito que veio do banco, com os microssegundos:
 * arredondado para milissegundos, o próprio pedido mais novo passaria do
 * marco e a lista seria relida toda vez. Pura (`agora` injetável).
 *
 * @param {string|null} criadoMaisRecente created_at do pedido mais novo da lista
 * @param {Date} [agora]
 * @returns {string}
 */
export function marcoDaLeituraDeSeguranca(criadoMaisRecente, agora = new Date()) {
  const inicio = inicioDosEncerradosNoQuadro(agora);
  const criado = typeof criadoMaisRecente === "string" ? Date.parse(criadoMaisRecente) : Number.NaN;
  return Number.isFinite(criado) && criado > Date.parse(inicio) ? criadoMaisRecente : inicio;
}
