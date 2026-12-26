// O login delivery é reservado (rodada 335, TD092; decisão do dono em 26/12).
//
// A comanda que o pedido do cardápio online gera é gravada com o autor
// "delivery" (delivery_lancar_comanda), e a comanda do salão grava o login de
// quem a abriu. Um funcionário com o login delivery confundia as duas. A
// manage-user não cria conta de acesso com esse login; a mesma regra, com a
// mesma frase, está na tela de usuários
// (src/features/sessao/regras/loginDoFuncionario.js) e no banco (gatilho
// login_delivery_reservado, migration 20270513). Puro, sem nada do Deno, para o
// vitest executar (src/lib/manageUserLoginReservado.test.js).

export const LOGIN_RESERVADO = "delivery";

export const MENSAGEM_LOGIN_RESERVADO =
  "O usuário delivery é reservado para os pedidos do delivery. Escolha outro nome de usuário.";

/** O login é o reservado, sem diferença de maiúscula e sem contar espaço nenhum. */
export function loginReservado(login: unknown): boolean {
  return typeof login === "string" && login.toLowerCase().replace(/\s+/g, "") === LOGIN_RESERVADO;
}
