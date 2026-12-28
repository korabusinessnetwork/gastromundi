/**
 * A liberação do Relatório pela senha de um gerente (rodada 280, TD068 item 2).
 *
 * Quem tem a Frente de Caixa e não tem a permissão Relatórios, como o Caixa de
 * fábrica, vê o item do menu com um cadeado. A janela pede o usuário e a senha de
 * um gerente ou administrador, o banco confere (`verificar_senha_admin`) e só
 * então a liberação é anotada aqui, para a pessoa logada.
 *
 * Fica só na memória desta aba, nunca no aparelho: recarregar a página, trocar de
 * login ou sair do Relatório acaba com ela. A rota do Relatório
 * (`RotaDoRelatorio`) a gasta ao entrar, então ela vale para uma visita só, e
 * a que não for usada logo perde a validade.
 *
 * Por que abrir a tela não abre dado novo: o Relatório lê com o token de quem
 * está logado, e a RLS já entrega à caixa as vendas, os fechamentos e as comandas
 * canceladas da loja dela, que ela usa na Frente de Caixa (cenário de banco 160,
 * bloco 10). As abas da gerência continuam fechadas dentro do Relatório.
 */

/** Quanto tempo a liberação espera a rota do Relatório abrir. */
export const VALIDADE_DA_LIBERACAO_MS = 60_000;

let liberacao = null; // { usuarioId, em }

/** Anota a liberação para quem está logado, depois de o banco conferir a senha. */
export function liberarRelatorio(usuarioId) {
  liberacao = usuarioId == null ? null : { usuarioId, em: Date.now() };
}

/** Se há liberação de pé para esta pessoa (e ela ainda vale). */
export function relatorioLiberadoPara(usuarioId) {
  if (usuarioId == null || !liberacao || liberacao.usuarioId !== usuarioId) return false;
  return Date.now() - liberacao.em <= VALIDADE_DA_LIBERACAO_MS;
}

/** Acaba com a liberação: a visita começou, ou a pessoa saiu. */
export function encerrarLiberacaoDoRelatorio() {
  liberacao = null;
}
