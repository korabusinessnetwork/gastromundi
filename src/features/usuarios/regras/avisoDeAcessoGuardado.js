// O aviso de cargo mudado guardado na aba (reteste 3 pela tela da rodada 300).
//
// O aviso fica até o Entendi (acessoMudado.js): quem estava atendendo pode não ter
// olhado para a tela na hora. Ele morava só no estado da sessão, e um F5 o apagava
// sem ninguém tocar em Entendi; a sessão seguia com o cargo novo e o menu menor, e a
// explicação se perdia. Agora ele fica guardado no sessionStorage, que é desta aba e
// morre com ela, até o Entendi, o Sair ou o fim da sessão.
//
// O que fica guardado é o que a tela mostra (a frase e o cargo novo) e de quem ela é:
// a conta (o id do login, que a sessão da aba já guarda) e o estabelecimento (o id
// que vem no login), para o aviso nunca aparecer a outra pessoa que entrar na mesma
// aba. Nada de token, e-mail, nome de login ou permissão.
//
// Ele só volta com o mesmo cargo: o que a releitura do cadastro trouxer ou, na
// abertura sem internet, o da sessão da aba (ajuste da revisão do reteste 3). Se o
// cargo mudou de novo, a frase guardada já não é verdade, e vale o que a releitura
// disser. Só o aviso que muda o cargo é guardado; o de telas mudadas sem mudar o
// cargo fica só na tela (SessaoProvider).

export const CHAVE_AVISO_DE_ACESSO = "kora.aviso-de-acesso.v1";

/** O sessionStorage desta aba, ou null quando o navegador não o oferece (modo privado, bloqueio). */
function abaDoNavegador() {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

const preenchido = (valor) => typeof valor === "string" && valor.length > 0;

/** Tira o aviso guardado da aba: o Entendi, o Sair, o fim da sessão e o próximo login. */
export function esquecerAvisoDeAcesso(aba = abaDoNavegador()) {
  try {
    aba?.removeItem(CHAVE_AVISO_DE_ACESSO);
  } catch {
    /* sem armazenamento: nada a apagar */
  }
}

/**
 * Guarda o aviso que acabou de aparecer. Só os quatro campos: o que vier a mais
 * (token, e-mail, permissões) fica de fora.
 *
 * @param {{ conta: string, estabelecimento: string|null, cargo: string, mensagem: string }} aviso
 * @param {Storage|null} [aba]
 */
export function guardarAvisoDeAcesso({ conta, estabelecimento, cargo, mensagem }, aba = abaDoNavegador()) {
  if (!aba || !preenchido(conta) || !preenchido(cargo) || !preenchido(mensagem)) return;
  try {
    aba.setItem(CHAVE_AVISO_DE_ACESSO, JSON.stringify({ conta, estabelecimento: estabelecimento ?? null, cargo, mensagem }));
  } catch {
    /* sem armazenamento: o aviso fica só na tela, como antes */
  }
}

/**
 * A frase guardada, se ela é desta conta, deste estabelecimento e do cargo que a
 * releitura do cadastro trouxe; senão null, e o que estava guardado sai da aba (é de
 * outra pessoa, de outro estabelecimento ou de um cargo que já mudou). Continua
 * guardada até o Entendi.
 *
 * @param {{ conta: string, estabelecimento: string|null, cargo: string }} quem - a sessão e o cargo relido
 * @param {Storage|null} [aba]
 * @returns {string|null}
 */
export function avisoDeAcessoQueVolta({ conta, estabelecimento, cargo }, aba = abaDoNavegador()) {
  if (!aba) return null;
  let guardado;
  try {
    const bruto = aba.getItem(CHAVE_AVISO_DE_ACESSO);
    if (bruto === null) return null;
    guardado = JSON.parse(bruto);
  } catch {
    esquecerAvisoDeAcesso(aba);
    return null;
  }
  const valeAqui = guardado !== null && typeof guardado === "object"
    && preenchido(guardado.mensagem) && preenchido(guardado.conta) && preenchido(guardado.cargo)
    && guardado.conta === conta
    && (guardado.estabelecimento ?? null) === (estabelecimento ?? null)
    && guardado.cargo === cargo;
  if (valeAqui) return guardado.mensagem;
  esquecerAvisoDeAcesso(aba);
  return null;
}
