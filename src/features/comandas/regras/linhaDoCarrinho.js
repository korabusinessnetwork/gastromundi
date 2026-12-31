// ── Em qual linha do carrinho entra o que a pessoa acrescenta (rodada 340) ──
// Uma regra só, para o celular do garçom e a Frente de Caixa. Decisão do dono de 2026-12-30: "O item
// que o garçom acrescenta vai sem a observação do cliente." Muda a da rodada 320, que somava na linha
// do pedido da mesa, e o Chope do garçom ia para a cozinha com o "sem gelo" do cliente.
//
// - A linha que veio do pedido da mesa é sempre o que o cliente mandou: ela nunca passa do que ele
//   pediu. O que a pessoa acrescenta, pela grade ou pelo mais, tem linha dela, sem a marca do pedido
//   nem a observação dele.
// - O toque no cardápio também não leva a observação que a própria pessoa escreveu (rodada 349, decisão do dono
//   de 2026-12-30): tocar de novo num Chope sem gelo fazia dois sem gelo. O mais da linha é que soma nela.
// - O que é o "mesmo item" não mudou: o produto, o combo e as escolhas (`mesmoItemDeVenda`).

import { mesmoItemDeVenda } from "@/features/cardapio/regras/combos";
import { doPedidoDaMesa } from "@/features/comandas/regras/esperasGuardadas";
import { comOQueEstaEscrito, observacoesDoItem } from "@/features/comandas/regras/observacaoDoItem";
import { semMarcasDaTela } from "@/features/comandas/regras/pedidoConferido";
import { novoUuid } from "@/lib/uuid";

/** Como ela foi escrita não muda o que a cozinha lê: o teclado do tablet começa com maiúscula. */
const semALetra = (obs) => String(obs).trim().toLocaleLowerCase("pt-BR");

/**
 * Uma linha pode receber a quantidade da outra: o mesmo item, e do mesmo dono. A da pessoa e a do pedido
 * da mesa nunca se juntam, nem na comanda: a observação de uma passaria a valer para as duas, e a
 * marca, que tira o pedido da lista, poderia sumir.
 */
export const mesmaLinha = (a, b) => mesmoItemDeVenda(a, b) && (a.pedidoDaMesa ?? null) === (b.pedidoDaMesa ?? null);

/** O mesmo produto, ou o mesmo combo, com qualquer escolha. */
export const mesmoDoCardapio = (a, b) => a.id === b.id && (a.combo?.comboId ?? null) === (b.combo?.comboId ?? null);

/**
 * O item sem o que é do pedido da mesa nem da linha de onde ele saiu. As escolhas do cadastro foram lidas
 * quando o pedido entrou, e as da tela do celular podem ser mais velhas: `escolhasDeAgora` diz à
 * conferência para não o comparar com elas (`dependeDasEscolhas`). Vale também para o produto simples: a
 * tela pode achar que ele ainda pede uma escolha que saiu do cadastro. É só da tela.
 */
function comoDaPessoa(item) {
  if (!doPedidoDaMesa(item)) return item;
  const { pedidoDaMesa: _marca, obs: _doCliente, ...daPessoa } = semMarcasDaTela(item);
  return { ...daPessoa, escolhasDeAgora: true };
}

const temObservacao = (item) => observacoesDoItem(comOQueEstaEscrito(item)).length > 0;

/**
 * O carrinho com mais unidades de um item, postas pela pessoa. Soma na linha dela que não tem observação; se
 * não há, cria uma, logo abaixo da última do mesmo item, para ela ver para onde foi, ou no fim. A observação
 * ainda no campo, sem confirmar, conta: o segundo Chope não ganha o "sem gelo" que ela ia confirmar.
 *
 * @param {object[]} itens o carrinho
 * @param {object} item o produto ou o combo montado; o de uma linha do pedido da mesa vai sem o que é dela
 * @param {{ qtd?: number, podeSomarEm?: (item: object) => boolean }} [opcoes] `podeSomarEm`: a linha que
 *   não pode mais ir (saiu da venda) não recebe o que foi posto depois
 * @returns {object[]}
 */
export function acrescentar(itens, item, { qtd = 1, podeSomarEm = () => true } = {}) {
  const daPessoa = comoDaPessoa(item);
  const recebe = itens.find((i) => mesmaLinha(i, daPessoa) && !temObservacao(i) && podeSomarEm(i));
  if (recebe) return itens.map((i) => (i === recebe ? { ...i, qty: i.qty + qtd } : i));
  const nova = { ...daPessoa, qty: qtd, _key: novoUuid() };
  const abaixoDe = itens.map((i) => mesmoItemDeVenda(i, nova)).lastIndexOf(true);
  return abaixoDe < 0 ? [...itens, nova] : [...itens.slice(0, abaixoDe + 1), nova, ...itens.slice(abaixoDe + 1)];
}

/**
 * O carrinho com a quantidade que a pessoa pôs numa linha: os botões de mais e de menos, e a lixeira.
 * Na dela o mais soma ali, com a observação que ela escreveu. Na do pedido da mesa, o que passa do que o
 * cliente pediu vai para a linha da pessoa, pela regra do toque no cardápio. Até ali o mais só devolve o
 * que ela tinha tirado, e a observação continua valendo.
 *
 * @param {object[]} itens
 * @param {number} indice
 * @param {number} qtd zero tira a linha
 * @param {{ pediu?: number, podeSomarEm?: (item: object) => boolean }} [opcoes] `pediu`: quantos o cliente
 *   pediu nesta linha; sem isso, vale a quantidade em que ela está
 * @returns {object[]}
 */
export function mudarQuantidade(itens, indice, qtd, { pediu = 0, podeSomarEm } = {}) {
  const linha = itens[indice];
  if (!linha) return itens;
  if (qtd <= 0) return itens.filter((_, n) => n !== indice);
  const fica = doPedidoDaMesa(linha) ? Math.min(qtd, Math.max(linha.qty, pediu)) : qtd;
  const mudado = itens.map((i, n) => (n === indice ? { ...i, qty: fica } : i));
  return qtd > fica ? acrescentar(mudado, linha, { qtd: qtd - fica, podeSomarEm }) : mudado;
}

const daPessoaIguais = (itens, linha, mesmo) => itens.filter((i) => !doPedidoDaMesa(i) && mesmo(i, linha));
const leva = (item, obs) => observacoesDoItem(item).some((o) => semALetra(o) === semALetra(obs));
const unidades = (linhas) => linhas.reduce((soma, i) => soma + i.qty, 0);

/** Quantas unidades da pessoa levam cada observação do cliente nesta linha, na ordem das observações dele. */
export function unidadesComAsDele(itens, linha, mesmo = mesmoItemDeVenda) {
  const dela = daPessoaIguais(itens, linha, mesmo);
  return observacoesDoItem(linha).map((obs) => unidades(dela.filter((i) => leva(i, obs))));
}

/**
 * O que a pessoa pôs a mais do item de uma linha do pedido da mesa. Ela pode ter mais de uma linha dele, e
 * escrever a observação do cliente em uma delas (Obs.) ou em todas. `mesmo` diz o que conta como o item, e
 * `jaLevavam`, quantas unidades dela já tinham cada observação antes de o do cliente sair (`unidadesComAsDele`):
 * são de outra pessoa da mesa, e não fazem as vezes da que ele pediu.
 *
 * @returns {{ qtd: number, linhas: number, qtdSemEla: number, semAObservacao: boolean }} `qtdSemEla`: quantas
 *   unidades foram sem alguma observação do cliente; `semAObservacao`: a observação dele ficou para trás, as
 *   unidades que passaram a levá-la são menos do que ele pediu, e há da pessoa sem ela
 */
export function acrescentadoPelaPessoa(itens, linha, mesmo = mesmoItemDeVenda, jaLevavam = []) {
  const dela = daPessoaIguais(itens, linha, mesmo);
  const doCliente = observacoesDoItem(linha);
  return {
    qtd: unidades(dela),
    linhas: dela.length,
    qtdSemEla: unidades(dela.filter((i) => doCliente.some((obs) => !leva(i, obs)))),
    semAObservacao: doCliente.some((obs, n) => {
      const comEla = dela.filter((i) => leva(i, obs));
      return comEla.length < dela.length && unidades(comEla) < linha.qty + (jaLevavam[n] ?? 0);
    }),
  };
}
