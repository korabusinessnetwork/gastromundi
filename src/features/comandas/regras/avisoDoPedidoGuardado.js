// O aviso do pedido que não entrou na comanda (rodada 348): os cartões, e o que ele diz. O que é um pedido que não entrou
// está em `pedidoQueNaoEntrou.js`; quem lança e descarta, em `hooks/usePedidoGuardado.js`.
import { partesDoItem } from "@/features/comandas/regras/composicaoDoItem";
import { deQuemE, quandoFoi, quantidadeEmTexto } from "@/features/comandas/regras/deQuemEAComanda";
import { naoEntrou, quantos } from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { fmtComanda, rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";

export { quandoFoi };

/**
 * Os pedidos guardados do estabelecimento da sessão, um cartão por comanda, na ordem em que foram feitos. A transferência
 * que não aconteceu não é pedido, e tem o aviso dela (`avisoDaTransferencia.js`).
 *
 * @param {object[]} ops a fila deste aparelho
 * @param {string|null|undefined} tenant
 * @returns {Array<{ chave: string, comanda: string|null, mesa: string|null, apelido: string|null, fechadaEm: string|null,
 *   naoSabe: boolean, abriu: string|null, tentadas: string[], pedidos: Array<{ uid: string, em: string|null, por: string|null, noPapel: boolean, linhas: object[] }> }>}
 *   `tentadas`: os ids das comandas em que uma tentativa anterior mandou pôr o pedido, sem se saber se deu certo;
 *   `abriu`: qual delas nasceria com ele
 */
export function pedidosGuardados(ops, tenant) {
  if (!tenant || !Array.isArray(ops)) return [];
  const cartoes = new Map();
  for (const op of ops) {
    if (!naoEntrou(op) || op.__tenant !== tenant || op.transferencia) continue;
    const { linhas = [], naoSabe = false, comanda = null, mesa = null, apelido = null, fechadaEm = null, abriu = null, tentadas = [] } = op.naoEntrou ?? {};
    const cartao = cartoes.get(op.id) ?? { chave: op.id, comanda, mesa, apelido, fechadaEm, naoSabe: false, abriu: null, tentadas: [], pedidos: [] };
    cartao.naoSabe ||= naoSabe;
    cartao.abriu ??= abriu;
    cartao.tentadas = [...new Set([...cartao.tentadas, ...tentadas])];
    cartao.pedidos.push({ uid: op.uid, em: op.enfileiradaEm ?? null, por: op.lancadoPor ?? null, noPapel: op.noPapel === true, linhas });
    cartoes.set(op.id, cartao);
  }
  return [...cartoes.values()];
}

/** As linhas do cartão, sem as que já estão nestes itens: o uid não muda de uma tentativa para a outra. */
export const linhasPorLancar = ({ pedidos }, items = []) => {
  const la = new Set((Array.isArray(items) ? items : []).map((i) => i?.uid));
  return pedidos.flatMap(({ linhas }) => linhas).filter(({ uid }) => !la.has(uid));
};

export const tituloDosGuardados = (n) => (n === 1 ? "Um pedido não entrou na comanda" : `${n} pedidos não entraram na comanda`);
export const seloDosGuardados = (n) => (n === 1 ? "1 pedido não lançado" : `${n} pedidos não lançados`);

/** "Comanda 5 · Mesa 3 · Ana" */
export const qualComanda = ({ comanda, mesa, apelido }) =>
  [fmtComanda(comanda) || "Comanda sem número", mesa ? `Mesa ${mesa}` : "", apelido].filter(Boolean).join(" · ");

/** "Lançado às 14:32 por Gabi" */
export const textoDeQuemLancou = ({ em, por }, agora, foi = "Lançado") => [foi, quandoFoi(em, agora), por ? `por ${por}` : ""].filter(Boolean).join(" ");

/** O que distingue a linha para a cozinha: o que vem no combo, as escolhas e as observações. */
export const detalhesDaLinha = (item) => [...partesDoItem(item), ...[item.obs ?? []].flat()].filter(Boolean).join(", ");
export const quantidadeDaLinha = (item) => quantidadeEmTexto(quantos(item));

/**
 * O que vai acontecer se a pessoa lançar agora, antes de ela confirmar. A comanda aberta com o mesmo número pode ser de
 * outro cliente: a frase diz de quem é, e o que fazer se não for a dele.
 *
 * @param {string} comanda
 * @param {object|null} aberta a comanda aberta com este número, como está no banco
 */
export function textoDaSituacao(comanda, aberta, agora) {
  const qual = rotuloNaFrase(comanda);
  if (!aberta) return `A ${qual} não está aberta agora. Lançar abre a ${qual} de novo, só com este pedido.`;
  return `A ${qual} está aberta agora: ${deQuemE(aberta, agora)}. Lançar põe este pedido nela. Se ela já é de outro cliente, toque em Voltar, lance os itens em outra comanda e descarte este pedido.`;
}
export const textoDoBotaoDeLancar = (comanda, aberta) => (aberta ? `Pôr na ${rotuloNaFrase(comanda)}` : `Abrir a ${rotuloNaFrase(comanda)}`);

/** `itens`: não era um pedido, e sim os itens de uma transferência que não terminou. */
export const textoDoLancado = (comanda, { naFila = false, itens = false } = {}) => (naFila
  ? `A internet caiu. ${itens ? "Os itens vão" : "O pedido vai"} para a ${rotuloNaFrase(comanda)} assim que ela voltar.`
  : `${itens ? "Itens lançados" : "Pedido lançado"} na ${rotuloNaFrase(comanda)}.`);
/** Quem descarta um pedido que uma tentativa anterior já tinha lançado lê onde ele está (ajuste 2 da revisão). */
export const textoDoQueJaTinhaEntrado = (comanda, { inteiro }) => (inteiro
  ? `Nada foi descartado: este pedido já tinha entrado na ${rotuloNaFrase(comanda)}. Se precisar, cancele os itens nela.`
  : `Parte deste pedido já tinha entrado na ${rotuloNaFrase(comanda)}, e continua nela. O resto foi descartado.`);
export const textoDaComandaEmUso = (comanda, quem) => `A ${rotuloNaFrase(comanda)} está em uso por ${quem}. Espere liberar e toque de novo.`;

/**
 * Por que os pedidos estão ali. Com um em dúvida, a tela não afirma que ele não entrou em conta nenhuma: o item pode já
 * ter sido pago (ajuste 3 da revisão).
 *
 * @param {Array<{ naoSabe: boolean }>} cartoes
 */
export function porQueNaoEntraram(cartoes) {
  const certeza = !cartoes.some(({ naoSabe }) => naoSabe);
  return cartoes.length === 1
    ? `A comanda foi fechada em outro aparelho antes de ele chegar. Ele está guardado aqui${certeza ? ", e não entrou em conta nenhuma" : ""}.`
    : `As comandas foram fechadas em outro aparelho antes de eles chegarem. Eles estão guardados aqui${certeza ? ", e não entraram em conta nenhuma" : ""}.`;
}
export const NAO_SABE_O_QUE_ENTROU = "Não dá para saber ao certo o que deste pedido já tinha entrado. Confira antes de lançar.";
export const SEM_SABER_A_COMANDA = "Não ficou guardado de qual comanda ele era. Anote os itens, lance pela tela e descarte este pedido.";
export const PRECISA_DE_INTERNET = "Sem internet, não dá para saber se a comanda está aberta. Quando ela voltar, lance de novo ou descarte.";
export const LANCAR_PRECISA_DO_CAIXA = "O caixa está fechado. Para lançar de novo, o caixa precisa estar aberto.";
export const A_COMANDA_MUDOU = "A comanda mudou enquanto você lia. Confira de novo:";
export const NAO_DEU_AGORA = "Não deu certo agora. O pedido continua guardado aqui, tente de novo.";
/** Com a mensalidade em atraso o banco esconde a comanda aberta: dizer que ela fechou seria falso (ajuste 3 da revisão). */
export const MENSALIDADE_AO_CONFERIR =
  "O sistema está bloqueado pela mensalidade, e não dá para conferir a comanda agora. Nada foi feito, e continua tudo guardado aqui. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";
export const OUTRA_ABA_LANCANDO = "Outra aba deste aparelho está lançando um pedido guardado. Espere um instante e toque de novo.";
/** A Frente de Caixa manda o papel para a cozinha na hora, mesmo sem internet (ajuste 1 da revisão). */
export const PAPEL_NA_COZINHA = "O papel dele já foi mandado para a cozinha.";
export const perguntaDeDescartar = ({ pedidos }) => (pedidos.some(({ noPapel }) => noPapel)
  ? "Descartar este pedido? O papel dele já foi para a cozinha, e ele não vai entrar em conta nenhuma. Não dá para desfazer."
  : "Descartar este pedido? Ele não vai para nenhuma comanda nem para a cozinha, e não dá para desfazer.");
