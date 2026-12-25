import { recusadaPorPermissao } from "@/features/sessao/regras/recusaDePermissao";
import { isErroDeRede } from "@/lib/offline/rede";

// A gravação do cardápio recusada a quem perdeu o cargo de gestão com a tela
// aberta (rodada 300). Desde a 20270331 o banco confere o cadastro em cada
// gravação, e recusa de três jeitos: o insert volta 42501 com o texto da regra
// em inglês, e o update e o delete só não pegam linha nenhuma. Tentar de novo
// nunca resolve; sair e entrar de novo, sim, nos dois casos possíveis (o cargo
// mudou, ou outra pessoa já tinha excluído o item).

/** A gravação conferida (`gravacaoConferida.js`) que não pegou linha nenhuma. */
export const NADA_GRAVADO = "nada_gravado";

/** A frase da main (rodada 290) para a recusa: diz o que houve e a única coisa que resolve. */
export const ACESSO_PODE_TER_MUDADO = "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.";

const SEM_INTERNET = "Nada foi gravado. Confira a internet e tente de novo.";
const NAO_SALVOU = "Não deu para salvar. Nada foi gravado, tente de novo.";

/**
 * A recusa que pode ser de acesso: a da sessão (42501, "permission denied",
 * "policy" e as gravações sem linha), a conferida do cardápio e o P0002 das
 * funções do cadastro (`salvar_combo` e `salvar_subproduto`: "não existe mais,
 * ou seu usuário não pode alterá-lo", o mesmo "sem linha" do update).
 *
 * @param {{ code?: string, message?: string, status?: number }|null|undefined} erro
 */
export function recusaDeAcesso(erro) {
  if (!erro) return false;
  return erro.code === NADA_GRAVADO || erro.code === "P0002" || recusadaPorPermissao(erro);
}

/** O mesmo erro com a frase da tela no lugar do texto do banco; o código fica, para quem decide por ele. */
export function comFraseDeAcesso(erro) {
  return recusaDeAcesso(erro) ? { ...erro, message: ACESSO_PODE_TER_MUDADO } : erro;
}

/**
 * A frase do Salvar do Cadastro de Produtos. Nunca o texto do banco: a recusa
 * de acesso diz o que resolve, sem internet pede a internet, a frase da sessão
 * que mudou (escrita por nós) passa como veio, e o resto vira uma frase só.
 */
export function fraseDaGravacaoDoProduto(erro) {
  if (recusaDeAcesso(erro)) return ACESSO_PODE_TER_MUDADO;
  if (erro?.code === "sessao_mudou" && erro.message) return erro.message;
  if (isErroDeRede(erro)) return SEM_INTERNET;
  return NAO_SALVOU;
}
