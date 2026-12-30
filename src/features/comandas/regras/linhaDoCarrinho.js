// ── Em qual linha do carrinho entra o que a pessoa acrescenta (rodada 340) ──
// Uma regra só, para o celular do garçom e a Frente de Caixa. Decisão do dono de 2026-12-30: "O item
// que o garçom acrescenta vai sem a observação do cliente." Muda a da rodada 320, que somava na linha
// do pedido da mesa, e o Chope do garçom ia para a cozinha com o "sem gelo" do cliente.
//
// - A linha que veio do pedido da mesa é sempre o que o cliente mandou: ela nunca passa do que ele
//   pediu. O que a pessoa acrescenta, pela grade ou pelo mais, tem linha dela, sem a marca do pedido
//   nem a observação dele.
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
 * O carrinho com mais unidades de um item, postas pela pessoa. Soma na linha dela, se houver, com a
 * observação que ela escreveu; havendo mais de uma (o carrinho que voltou do aparelho separa as
 * observações, rodada 343), na que não tem nenhuma. A linha nova entra logo abaixo da do pedido da mesa
 * com o mesmo item, para ela ver para onde foi, ou no fim.
 *
 * @param {object[]} itens o carrinho
 * @param {object} item o produto ou o combo montado; o de uma linha do pedido da mesa vai sem o que é dela
 * @param {{ qtd?: number, podeSomarEm?: (item: object) => boolean }} [opcoes] `podeSomarEm`: a linha que
 *   não pode mais ir (saiu da venda) não recebe o que foi posto depois
 * @returns {object[]}
 */
export function acrescentar(itens, item, { qtd = 1, podeSomarEm = () => true } = {}) {
  const daPessoa = comoDaPessoa(item);
  const recebem = itens.filter((i) => mesmaLinha(i, daPessoa) && podeSomarEm(i));
  const recebe = recebem.find((i) => !temObservacao(i)) ?? recebem[0];
  if (recebe) return itens.map((i) => (i === recebe ? { ...i, qty: i.qty + qtd } : i));
  const nova = { ...daPessoa, qty: qtd, _key: novoUuid() };
  const abaixoDe = itens.map((i) => doPedidoDaMesa(i) && mesmoItemDeVenda(i, nova)).lastIndexOf(true);
  return abaixoDe < 0 ? [...itens, nova] : [...itens.slice(0, abaixoDe + 1), nova, ...itens.slice(abaixoDe + 1)];
}

/**
 * O carrinho com a quantidade que a pessoa pôs numa linha: os botões de mais e de menos, e a lixeira.
 * Na do pedido da mesa, o que passa do que o cliente pediu vai para a linha da pessoa. Até ali o mais
 * só devolve o que ela tinha tirado, e a observação continua valendo.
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

/**
 * O que a pessoa pôs a mais do item de uma linha do pedido da mesa: quantos, e se foi sem alguma
 * observação do cliente (ela pode escrever a mesma na linha dela, em Obs.). `mesmo` diz o
 * que conta como o item da linha.
 *
 * @returns {{ qtd: number, semAObservacao: boolean }}
 */
export function acrescentadoPelaPessoa(itens, linha, mesmo = mesmoItemDeVenda) {
  const dela = itens.filter((i) => !doPedidoDaMesa(i) && mesmo(i, linha));
  const tem = (item, obs) => observacoesDoItem(item).some((o) => semALetra(o) === semALetra(obs));
  const semAObservacao = observacoesDoItem(linha).some((o) => dela.some((i) => !tem(i, o)));
  return { qtd: dela.reduce((soma, i) => soma + i.qty, 0), semAObservacao };
}
