// O espelho do pedido do cardápio online na tabela `pending` (a comanda que a
// cozinha prepara). Regra pura, sem rede nem Supabase: a ponte do Palm
// (`ponteComandas.js`) e as telas a usam sem carregar a camada de dados.
// Mudou para cá da `deliveryPedidos.js` na integração de 27/12/2026, que a
// reexporta para os imports de antes.

/**
 * O pedido de delivery é do delivery: ele não é uma comanda do salão.
 * O espelho em `pending` existe para a COZINHA ler e a impressora
 * imprimir — não para o garçom atender nem para o caixa fechar.
 *
 * O espelho é a linha que a RPC pública `criar_pedido_delivery` grava, e
 * só ela: o carimbo `created_by = 'delivery'`, nenhum garçom e o id
 * `'dlv_' || uuid` (todas as versões da RPC, desde a 20260804). O carimbo
 * sozinho não basta (integração da rodada 298, segurança S-1 da rodada
 * 299): a comanda do salão grava em `created_by` o LOGIN de quem abriu
 * (usePdv, useMobilePage), e o funcionário com o login "delivery" tinha as
 * comandas dele tomadas por espelho. O garçom também não basta: a comanda do
 * salão grava o nome de quem abriu, mas o banco aceita nome vazio no cadastro.
 * O id fecha: o app abre a comanda do salão com crypto.randomUUID, ninguém o
 * digita, e nenhuma gravação do app muda id, garcom ou created_by de uma
 * comanda aberta (COLUNAS_ESCRITA_PENDING). Desde a migration 20270513 (rodada
 * 335, TD092) o banco também confere, para quem grava pelo app (o login do
 * estabelecimento e o visitante), pela API ou não: recusa a comanda nova com
 * o id `dlv_`, o garçom, o autor ou o id trocados numa comanda `dlv_`, o id
 * `dlv_` dado a uma comanda do salão e qualquer mudança na lista de itens de
 * uma comanda `dlv_` (regravar a lista igual passa). Só as funções do servidor
 * criam o espelho. O autor `delivery` sozinho continua livre no banco (a comanda do salão de quem já tinha esse
 * login, que agora é reservado). O nome da comanda ("Delivery <n>",
 * "Retirada <n>") não entra: ele é digitado à mão no salão.
 * Pura, sem leitura extra.
 *
 * @param {object} comanda - linha de `pending`
 */
export function ehComandaDeDelivery(comanda) {
  return comanda?.created_by === "delivery"
    && !comanda.garcom
    && typeof comanda.id === "string"
    && comanda.id.startsWith("dlv_");
}

/** As comandas do salão — sem os espelhos do delivery. Pura. */
export function comandasDoSalao(pendentes) {
  return (pendentes ?? []).filter((c) => !ehComandaDeDelivery(c));
}
