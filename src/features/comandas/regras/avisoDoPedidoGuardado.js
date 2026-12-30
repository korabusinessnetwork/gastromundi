// O aviso do pedido que não entrou na comanda (rodada 348): os cartões, e o que ele diz. O que é um pedido que não entrou
// está em `pedidoQueNaoEntrou.js`; quem lança e descarta, em `hooks/usePedidoGuardado.js`.
import { partesDoItem } from "@/features/comandas/regras/composicaoDoItem";
import { ativas, naoEntrou, quantos } from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { fmtComanda, rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";
import { diaLocalISO, fusoDoEstabelecimento, hojeLocalISO } from "@/utils/datas";

/**
 * Os pedidos guardados do estabelecimento da sessão, um cartão por comanda, na ordem em que foram feitos.
 *
 * @param {object[]} ops a fila deste aparelho
 * @param {string|null|undefined} tenant
 * @returns {Array<{ chave: string, comanda: string|null, mesa: string|null, apelido: string|null, fechadaEm: string|null,
 *   naoSabe: boolean, abriu: string|null, pedidos: Array<{ uid: string, em: string|null, por: string|null, noPapel: boolean, linhas: object[] }> }>}
 *   `abriu`: o id da comanda que uma tentativa anterior mandou abrir, sem se saber se deu certo
 */
export function pedidosGuardados(ops, tenant) {
  if (!tenant || !Array.isArray(ops)) return [];
  const cartoes = new Map();
  for (const op of ops) {
    if (!naoEntrou(op) || op.__tenant !== tenant) continue;
    const { linhas = [], naoSabe = false, comanda = null, mesa = null, apelido = null, fechadaEm = null, abriu = null } = op.naoEntrou ?? {};
    const cartao = cartoes.get(op.id) ?? { chave: op.id, comanda, mesa, apelido, fechadaEm, naoSabe: false, abriu, pedidos: [] };
    cartao.naoSabe ||= naoSabe;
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

/** "às 14:32", ou "em 29/12, às 14:32" quando foi em outro dia. Vazio sem a hora. */
export function quandoFoi(iso, agora = Date.now()) {
  const instante = Date.parse(iso ?? "");
  if (!Number.isFinite(instante)) return "";
  const escrever = (opcoes) => new Intl.DateTimeFormat("pt-BR", { timeZone: fusoDoEstabelecimento(), ...opcoes }).format(instante);
  const hora = `às ${escrever({ hour: "2-digit", minute: "2-digit" })}`;
  return diaLocalISO(new Date(instante)) === hojeLocalISO(agora) ? hora : `em ${escrever({ day: "2-digit", month: "2-digit" })}, ${hora}`;
}

/** "Lançado às 14:32 por Gabi" */
export const textoDeQuemLancou = ({ em, por }, agora) => ["Lançado", quandoFoi(em, agora), por ? `por ${por}` : ""].filter(Boolean).join(" ");

/** O que distingue a linha para a cozinha: o que vem no combo, as escolhas e as observações. */
export const detalhesDaLinha = (item) => [...partesDoItem(item), ...[item.obs ?? []].flat()].filter(Boolean).join(", ");
const emTexto = (n) => String(Math.round(n * 1000) / 1000).replace(".", ",");
export const quantidadeDaLinha = (item) => emTexto(quantos(item));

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
  const n = ativas(aberta.items).reduce((soma, i) => soma + quantos(i), 0);
  const quem = [
    aberta.mesa ? `mesa ${aberta.mesa}` : "", aberta.apelido, `${emTexto(n)} ${n === 1 ? "item" : "itens"}`,
    ["aberta", quandoFoi(aberta.created_at, agora), aberta.garcom ? `por ${aberta.garcom}` : ""].filter(Boolean).join(" "),
  ].filter(Boolean).join(", ");
  return `A ${qual} está aberta agora: ${quem}. Lançar põe este pedido nela. Se ela já é de outro cliente, toque em Voltar, lance os itens em outra comanda e descarte este pedido.`;
}
export const textoDoBotaoDeLancar = (comanda, aberta) => (aberta ? `Pôr na ${rotuloNaFrase(comanda)}` : `Abrir a ${rotuloNaFrase(comanda)}`);

export const textoDoLancado = (comanda, { naFila = false } = {}) => (naFila
  ? `A internet caiu. O pedido vai para a ${rotuloNaFrase(comanda)} assim que ela voltar.`
  : `Pedido lançado na ${rotuloNaFrase(comanda)}.`);
export const textoDaComandaEmUso = (comanda, quem) => `A ${rotuloNaFrase(comanda)} está em uso por ${quem}. Espere liberar e toque de novo.`;

export const POR_QUE_NAO_ENTROU = "A comanda foi fechada em outro aparelho antes de ele chegar. Ele está guardado aqui, e não entrou em conta nenhuma.";
export const POR_QUE_NAO_ENTRARAM = "As comandas foram fechadas em outro aparelho antes de eles chegarem. Eles estão guardados aqui, e não entraram em conta nenhuma.";
export const NAO_SABE_O_QUE_ENTROU = "Não dá para saber ao certo o que deste pedido já tinha entrado. Confira antes de lançar.";
export const SEM_SABER_A_COMANDA = "Não ficou guardado de qual comanda ele era. Anote os itens, lance pela tela e descarte este pedido.";
export const PRECISA_DE_INTERNET = "Sem internet, não dá para saber se a comanda está aberta. Quando ela voltar, lance de novo ou descarte.";
export const LANCAR_PRECISA_DO_CAIXA = "O caixa está fechado. Para lançar de novo, o caixa precisa estar aberto.";
export const A_COMANDA_MUDOU = "A comanda mudou enquanto você lia. Confira de novo:";
export const NAO_LANCOU_AGORA = "Não deu para lançar agora. O pedido continua guardado aqui, tente de novo.";
export const OUTRA_ABA_LANCANDO = "Outra aba deste aparelho está lançando um pedido guardado. Espere um instante e toque de novo.";
export const PERGUNTA_DE_DESCARTAR = "Descartar este pedido? Ele não vai para nenhuma comanda nem para a cozinha, e não dá para desfazer.";
