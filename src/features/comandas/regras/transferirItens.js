// Transferir itens de uma comanda para outra pelo celular (rodada 342, TD116).
//
// Quem transfere é o banco: transferir_itens_comanda (migration 20270521) confere a senha do gerente ou
// administrador, que só o garçom precisa, e faz tudo num passo só. Aqui ficam as contas da folha (o que
// pode ir, quanto, e para onde), as frases que ela mostra e a tradução das recusas do banco.
import { isErroDeRede } from "@/lib/offline/rede";
import { recusaDaMensalidade } from "@/features/caixa/regras/avisosDoCancelamento";
import { CODIGO_ITEM_MUDOU_NO_BANCO, COMANDA_JA_SAIU, pedidoDoItem } from "@/features/comandas/regras/cancelamentoNaComanda";
import { fmtComanda, rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";
import { ehLinha, numeroDoItem } from "@/features/comandas/regras/comandaItens";

/** O teto do nome da comanda nova, o mesmo do banco (o guarda confere). */
export const LETRAS_DA_COMANDA_NOVA = 40;

/** As frases da senha. O banco devolve as mesmas, e o guarda confere que não divergem. */
export const SENHA_RECUSADA_AO_TRANSFERIR = "Senha incorreta. Apenas admin ou gerente pode transferir itens.";
export const FALTA_A_SENHA_PARA_TRANSFERIR = "Para transferir, digite a senha do administrador ou do gerente.";

/** Os códigos próprios do banco: a comanda aberta em outro aparelho, e o nome que já existe. */
export const CODIGO_COMANDA_EM_USO = "GMC07";
export const CODIGO_COMANDA_JA_EXISTE = "GMC08";
/** O garçom não tira item já lançado sem a senha: quem grava é o caixa, o gerente ou o administrador. */
export const CODIGO_SO_O_CAIXA_TIRA = "GMC09";

export const TRANSFERENCIA_NAO_ACONTECEU = "A transferência não aconteceu, e nada mudou. Confira e tente de novo.";
export const TRANSFERENCIA_SEM_CONFIRMACAO =
  "A internet caiu antes de o sistema responder. Ainda não se sabe se os itens mudaram. Você pode continuar trabalhando: quando a internet voltar, o celular confere sozinho e avisa.";
/** Transferir agora levaria a comanda sem o pedido que este aparelho lançou nela e ainda não mandou (ajuste 3). */
export const PEDIDO_NA_FILA =
  "O pedido que você acabou de lançar ainda está sendo enviado, e a transferência espera por ele. Nada mudou, tente de novo em instantes.";
export const TRANSFERENCIA_INDISPONIVEL = "Transferir pelo celular ainda não está disponível. Peça ao caixa.";
export const ITENS_MUDARAM = "Um dos itens já saiu ou mudou em outro aparelho. A comanda foi atualizada, escolha de novo.";
export const DESTINO_JA_SAIU = "A comanda de destino não está mais aberta. Nada mudou, escolha outra.";
export const MENSALIDADE_AO_TRANSFERIR =
  "O sistema está bloqueado pela mensalidade, e só dá para transferir depois do pagamento. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";

// Texto técnico do Postgres que nunca vai para a tela.
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value/i;

/**
 * A recusa do banco como a folha mostra, ou null quando não é uma conhecida (quem chama mostra o recado
 * genérico e registra a falha). A queda da internet não é recusa: não dá para saber se transferiu.
 *
 * @param {{ code?: string, message?: string }|null|undefined} error
 * @returns {{ code: string, message: string }|null}
 */
export function recusaDaTransferencia(error) {
  if (!error || isErroDeRede(error)) return null;
  const mensagem = String(error.message ?? "");
  if (/muitas tentativas/i.test(mensagem)) return { code: "senha_nao_verificada", message: mensagem };
  if (error.code === "P0002") {
    return /destino/.test(mensagem)
      ? { code: "destino_fechado", message: DESTINO_JA_SAIU }
      : { code: "comanda_fechada", message: COMANDA_JA_SAIU };
  }
  if (error.code === CODIGO_ITEM_MUDOU_NO_BANCO) return { code: "item_mudou", message: ITENS_MUDARAM };
  if (error.code === CODIGO_COMANDA_EM_USO) return { code: "em_uso", message: mensagem };
  if (error.code === CODIGO_COMANDA_JA_EXISTE) return { code: "ja_existe", message: mensagem };
  if (recusaDaMensalidade(error)) return { code: "mensalidade_atrasada", message: MENSALIDADE_AO_TRANSFERIR };
  if ((error.code === "42501" || error.code === "22023") && mensagem && !TECNICO.test(mensagem)) {
    return { code: "recusado", message: mensagem };
  }
  return null;
}

/** Caixa, gerente e administrador transferem sem senha, como na Frente de Caixa. O resto precisa dela. */
export const precisaDaSenhaParaTransferir = (usuario) => !["caixa", "gerente", "admin"].includes(usuario?.role);

// ── O que vai ─────────────────────────────────────────────────────

/**
 * As linhas que podem ir: só as lançadas e ativas. A chave é o uid, que não muda se outro aparelho lançar
 * com a folha aberta; a linha antiga, sem uid, fica pela posição.
 *
 * @returns {Array<{ chave: string, indice: number, item: object, tem: number }>}
 */
export function linhasParaTransferir(items) {
  return (Array.isArray(items) ? items : [])
    .map((item, indice) => ({ chave: item?.uid || `#${indice}`, indice, item, tem: numeroDoItem(item?.qty, 1) }))
    .filter(({ item, tem }) => ehLinha(item) && !item.cancelado && tem > 0 && Number.isFinite(tem));
}

/** Quanto de cada linha foi escolhido, sem passar do que ela tem agora. Linha que saiu não conta. */
export const escolhidos = (linhas, quanto) => linhas
  .map((linha) => ({ ...linha, vai: Math.min(Math.max(Number(quanto[linha.chave]) || 0, 0), linha.tem) }))
  .filter(({ vai }) => vai > 0);

/** O mais e o menos de uma linha. O que é vendido por peso (0,35) vai inteiro ou não vai. */
export function mudarQuanto(linha, vai, passo) {
  if (!Number.isInteger(linha.tem)) return passo > 0 ? linha.tem : 0;
  return Math.min(Math.max(vai + passo, 0), linha.tem);
}

/** Os itens escolhidos como o banco os recebe. */
export const pedidosDaTransferencia = (items, lista) => lista.map(({ indice, vai }) => pedidoDoItem(items, indice, vai));

const numero = (n) => String(n).replace(".", ",");
/** "3 itens" */
export function textoDeQuantos(lista) {
  const soma = Math.round(lista.reduce((s, { vai }) => s + vai, 0) * 1000) / 1000;
  return `${numero(soma)} ${soma === 1 ? "item" : "itens"}`;
}

// ── Para onde ─────────────────────────────────────────────────────

const limpo = (texto) => String(texto ?? "").trim();
const semCaixa = (texto) => limpo(texto).toLocaleLowerCase("pt-BR");
const emOrdem = (a, b) => limpo(a.comanda).localeCompare(limpo(b.comanda), "pt-BR", { numeric: true });

/**
 * As comandas que podem receber, em ordem de número, com a busca por número, nome, mesa ou apelido.
 *
 * @param {object[]} abertas as do salão, sem as do delivery
 */
export function destinosPossiveis(abertas, origemId, busca = "") {
  const procura = semCaixa(busca);
  return (Array.isArray(abertas) ? abertas : [])
    .filter((o) => o.id !== origemId)
    .filter((o) => !procura || [o.comanda, fmtComanda(o.comanda), o.mesa, o.apelido].some((t) => semCaixa(t).includes(procura)))
    .sort(emOrdem);
}

/**
 * O que foi digitado como comanda nova: o nome, ou null quando não pode ser uma (nada digitado, já existe
 * uma aberta com ele, ou é a própria comanda de onde os itens saem).
 */
export function nomeDaComandaNova(texto, abertas) {
  const nome = limpo(texto);
  if (!nome) return null;
  return (Array.isArray(abertas) ? abertas : []).some((o) => limpo(o.comanda) === nome) ? null : nome;
}

// ── O que aconteceu ───────────────────────────────────────────────

/**
 * "2 itens foram para a Comanda 6, com a autorização de Gil." `de`: a comanda de onde saíram, para quem já
 * fechou a janela e está em outra. `jaFeita`: quem transferiu foi uma tentativa anterior, que pode ter levado
 * outros itens, e a frase não os conta; sem `destino`, a comanda que os recebeu já saiu das abertas.
 */
export function textoDaTransferencia({ quantos, de, destino, autorizadoPor, jaFeita = false }) {
  if (jaFeita) {
    return destino
      ? `Os itens já tinham ido para a ${rotuloNaFrase(destino)}. Confira as duas comandas.`
      : "Os itens já tinham ido para outra comanda, que não está mais aberta.";
  }
  const foram = /^1 /.test(quantos) ? "foi" : "foram";
  return `${quantos}${de ? ` da ${rotuloNaFrase(de)}` : ""} ${foram} para a ${rotuloNaFrase(destino)}${autorizadoPor ? `, com a autorização de ${autorizadoPor}` : ""}.`;
}

/** Lançar numa comanda que deve a resposta de uma transferência: se ela ficou sem item, já não existe (ajuste 3). */
export const textoDeEsperarAResposta = (de) =>
  `Ainda não se sabe se os itens da ${rotuloNaFrase(de)} mudaram de comanda, e o que for lançado nela agora pode se perder. Espere a internet voltar, ou deixe o pedido em espera.`;
/** A resposta chegou na hora de lançar: a comanda ficou sem item, e já não está aberta. */
export const textoDaOrigemQueSaiu = (de, destino) =>
  `A ${rotuloNaFrase(de)} não está mais aberta: os itens dela foram para ${destino ? `a ${rotuloNaFrase(destino)}` : "outra comanda"}. Escolha de novo a comanda deste pedido.`;

/** Os avisos de quem saiu da janela antes de a resposta chegar. `de`: a comanda de onde os itens saem. */
export const textoDeSairSemResposta = (de) => `Ainda sem resposta sobre os itens da ${rotuloNaFrase(de)}. O celular confere sozinho e avisa aqui.`;
export const textoDoQueNaoFoi = (de, error) => (error.code === "nao_transferiu"
  ? `Os itens da ${rotuloNaFrase(de)} não foram transferidos, e nada mudou. Se ainda quiser, transfira de novo.`
  : `Os itens da ${rotuloNaFrase(de)} não foram transferidos. ${error.message}`);
