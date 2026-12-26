import { fraseDoCargoMudado } from "./acessoMudado";

// O aviso de cargo mudado guardado na aba (reteste 3 pela tela da rodada 300).
//
// O aviso fica até o Entendi (acessoMudado.js): quem estava atendendo pode não ter
// olhado para a tela na hora. Ele morava só no estado da sessão, e um F5 o apagava
// sem ninguém tocar em Entendi; a sessão seguia com o cargo novo e o menu menor, e a
// explicação se perdia. Agora ele fica guardado no sessionStorage, que é desta aba e
// morre com ela, até o Entendi, o Sair ou o fim da sessão.
//
// O que fica guardado é o cargo novo e de quem é o aviso: a conta (o id do login, que a
// sessão da aba já guarda) e o estabelecimento (o id que vem no login), para o aviso
// nunca aparecer a outra pessoa que entrar na mesma aba. Nada de frase, token, e-mail,
// nome de login ou permissão.
//
// Ele só volta com o mesmo cargo: o que a releitura do cadastro trouxer ou, na
// abertura sem internet, o da sessão da aba (ajuste da revisão do reteste 3). Se o
// cargo mudou de novo, o aviso já não é verdade, e vale o que a releitura disser. Só
// o aviso que muda o cargo é guardado; o de telas mudadas sem mudar o cargo fica só na
// tela (SessaoProvider).
//
// Segundo ajuste da revisão do reteste 3: o que volta é só a frase do cargo, montada
// pelo cargo guardado (fraseDoCargoMudado, a mesma do começo do aviso da tela), e não a
// frase inteira de antes do F5. O cargo diz se "Seu cargo mudou para Caixa." ainda é
// verdade, mas não a parte do menu ("Algumas telas saíram do seu menu."), que vem da
// comparação com a tela de antes do F5: o administrador pode ter dado ao caixa, antes
// do F5, uma exceção com mais telas do que ele tinha (sonda R1). Por isso a frase
// deixou de ser guardada. O aviso de cargo guardado no formato de antes, com a frase
// (`mensagem`), continua valendo e volta só com a frase do cargo; o aviso de telas que
// o primeiro formato também guardava é descartado (ehAvisoDeCargo).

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
 * Guarda o aviso de cargo que acabou de aparecer. Só os três campos: o que vier a
 * mais (a frase, token, e-mail, permissões) fica de fora.
 *
 * @param {{ conta: string, estabelecimento: string|null, cargo: string }} aviso
 * @param {Storage|null} [aba]
 */
export function guardarAvisoDeAcesso({ conta, estabelecimento, cargo }, aba = abaDoNavegador()) {
  if (!aba || !preenchido(conta) || !preenchido(cargo)) return;
  try {
    aba.setItem(CHAVE_AVISO_DE_ACESSO, JSON.stringify({ conta, estabelecimento: estabelecimento ?? null, cargo }));
  } catch {
    /* sem armazenamento: o aviso fica só na tela, como antes */
  }
}

/**
 * O guardado é de um aviso de cargo? O de agora não tem frase e é sempre de cargo. O
 * de antes tinha a frase (`mensagem`), e o primeiro deles (6214f8ec) guardava também o
 * aviso de telas sem mudança de cargo, com o cargo de sempre: esse não começa pela
 * frase do cargo e não pode voltar como "Seu cargo mudou para ..." (sonda S5).
 */
function ehAvisoDeCargo(guardado) {
  if (!Object.hasOwn(guardado, "mensagem")) return true;
  return typeof guardado.mensagem === "string" && guardado.mensagem.startsWith(fraseDoCargoMudado(guardado.cargo));
}

/**
 * A frase do cargo guardado ("Seu cargo mudou para Caixa."), se o aviso é desta
 * conta, deste estabelecimento e do cargo que a releitura do cadastro trouxe (ou o da
 * sessão da aba, sem internet); senão null, e o que estava guardado sai da aba (é de
 * outra pessoa, de outro estabelecimento ou de um cargo que já mudou). Continua
 * guardado até o Entendi.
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
    && preenchido(guardado.conta) && preenchido(guardado.cargo)
    && ehAvisoDeCargo(guardado)
    && guardado.conta === conta
    && (guardado.estabelecimento ?? null) === (estabelecimento ?? null)
    && guardado.cargo === cargo;
  if (valeAqui) return fraseDoCargoMudado(guardado.cargo);
  esquecerAvisoDeAcesso(aba);
  return null;
}
