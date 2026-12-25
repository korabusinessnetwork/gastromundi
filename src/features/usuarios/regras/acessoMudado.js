import { ROLES } from "@/constants/roles";

// O aviso de acesso mudado (rodada 300).
//
// A sessão relê o próprio cadastro na renovação do token e quando uma gravação
// volta recusada por permissão (rodada 297, g21). Quando o cargo ou as telas
// mudam, a rota protegida tira a pessoa da tela na mesma hora, e a frase de
// erro da tela que saiu some com ela. Sem aviso, quem perdeu o cargo caía na
// Frente de Caixa sem saber por quê. A frase diz o que mudou, em palavras de
// quem usa: o cargo novo e se o menu perdeu ou ganhou telas.

/** O cadastro relido achou a pessoa desligada (ou excluída): a sessão sai, e o login diz isto. */
export const ACESSO_DESLIGADO = "Seu acesso a este estabelecimento foi desligado. Para voltar a entrar, fale com o administrador.";

const ligadas = (permissoes) => Object.keys(permissoes ?? {}).filter((chave) => permissoes[chave] === true);

/**
 * A frase do cargo mudado, sozinha: "Seu cargo mudou para Caixa.", ou "Seu cargo
 * mudou." quando o sistema não conhece o cargo (o nome cru nunca aparece). É o começo
 * do aviso da tela quando o cargo muda, e é a frase inteira do aviso que volta da aba
 * depois do F5 (avisoDeAcessoGuardado.js, segundo ajuste da revisão do reteste 3):
 * as duas saem daqui para nunca divergirem.
 *
 * @param {string|null|undefined} cargo - o cargo novo
 * @returns {string}
 */
export function fraseDoCargoMudado(cargo) {
  const rotulo = typeof cargo === "string" && Object.hasOwn(ROLES, cargo) ? ROLES[cargo].label : null;
  return rotulo ? `Seu cargo mudou para ${rotulo}.` : "Seu cargo mudou.";
}

/**
 * A frase para quem teve o acesso mudado pela releitura, ou null quando nada
 * que a pessoa vê mudou (o nome, por exemplo, ou a renovação de toda hora).
 *
 * @param {{ id: unknown, role: string, permissions?: Record<string, boolean> }|null|undefined} antes - quem estava na tela
 * @param {{ id: unknown, role: string, permissions?: Record<string, boolean> }|null|undefined} depois - o cadastro relido
 * @returns {string|null}
 */
export function avisoDoAcessoMudado(antes, depois) {
  if (!antes || !depois || antes.id !== depois.id) return null;
  const tinha = ligadas(antes.permissions);
  const tem = ligadas(depois.permissions);
  const perdeu = tinha.some((chave) => !tem.includes(chave));
  const ganhou = tem.some((chave) => !tinha.includes(chave));
  const menu = perdeu && ganhou ? "O seu menu mudou."
    : perdeu ? "Algumas telas saíram do seu menu."
    : ganhou ? "Novas telas entraram no seu menu."
    : "";
  if (antes.role !== depois.role) {
    const cargo = fraseDoCargoMudado(depois.role);
    return menu ? `${cargo} ${menu}` : cargo;
  }
  return menu ? `O administrador mudou o seu acesso. ${menu}` : null;
}
