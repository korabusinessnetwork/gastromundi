// O login de um funcionário novo, cadastrado na aba Usuários (rodada 297).
//
// O login vira o e-mail do Auth (`login@<estabelecimento>.local`, ADR-009) e não
// muda depois de criado: trocar o e-mail do Auth exigiria uma função de servidor
// nova. Por isso o formato só é conferido no cadastro novo.
//
// O formato é o mesmo do Console e do cadastro pelo site, que criam o primeiro
// administrador (`normalizarUsername`, em src/features/console/regras/cadastro.js
// e supabase/functions/_shared/validacaoProvisionamento.ts), e o mesmo que a
// função manage-user aceita ao criar a conta de acesso: letras sem acento,
// números, ponto, hífen e sublinhado. O teste compara com o do Console.

const FORMATO_DO_LOGIN = /^[a-z0-9._-]+$/;

export const MENSAGEM_FORMATO_DO_LOGIN = "Usuário: use só letras sem acento, números, ponto, hífen e _ (sem espaços).";
export const AJUDA_FORMATO_DO_LOGIN = "Letras sem acento, números, ponto, hífen e _ (sem espaços)";

/** O login digitado (já em minúsculas) está no formato que o servidor aceita. */
export const loginNoFormato = (login) => typeof login === "string" && FORMATO_DO_LOGIN.test(login);

// O login delivery é reservado (rodada 335, TD092; decisão do dono em 26/12): a
// comanda que o pedido do cardápio online gera leva o autor "delivery", e a do
// salão leva o login de quem a abriu. A mesma regra e a mesma frase estão na
// função manage-user (supabase/functions/_shared/loginReservado.ts) e no banco
// (gatilho da migration 20270513); o teste compara as três.
const LOGIN_RESERVADO = "delivery";

export const MENSAGEM_LOGIN_RESERVADO = "O usuário delivery é reservado para os pedidos do delivery. Escolha outro nome de usuário.";

/** O login é o reservado, sem diferença de maiúscula e sem contar espaço nenhum. */
export const loginReservado = (login) => typeof login === "string" && login.toLowerCase().replace(/\s+/g, "") === LOGIN_RESERVADO;
