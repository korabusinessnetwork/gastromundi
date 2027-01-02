// ── Os itens da comanda, juntos como a conta os mostra ──
// Duas listas, da mesma comanda:
//
// - a da tela de finalizar (`itensDoResumo`), em que a pessoa escolhe o que tirar. A do cliente e a do que
//   a equipe pôs a mais são do mesmo produto e do mesmo preço (rodada 340), e juntas o "tirar 1" cancelava
//   sempre a do cliente, com a alergia dele. Só são uma linha as que a tela mostraria iguais: dono,
//   observação ou escolha diferente fica em outra (o Refri de Coca e o de Fanta);
// - a do papel que o cliente recebe (`itensDoPapel`), na hora e reimpresso em Relatórios. Só são uma linha
//   as que ele escreveria iguais: nome, preço e escolhas (rodada 344). A observação, o dono e a receita do
//   combo não separam: ali ninguém escolhe nada, e o mesmo Chope em duas linhas pareceria cobrado duas vezes.
//
// Nenhuma das duas é o que se cobra: a venda, a nota e o estoque leem as linhas da comanda.

import { itensNaoCancelados, numeroDoItem } from "@/features/comandas/regras/comandaItens";
import { partesDoItem } from "@/features/comandas/regras/composicaoDoItem";
import { doPedidoDaMesa } from "@/features/comandas/regras/esperasGuardadas";
import { escolhasDoItem } from "@/features/impressao/regras/viaProducao";

const observacoes = ({ obs }) => [obs ?? []].flat().filter(Boolean);
const emOrdem = (partes) => JSON.stringify([...partes].sort());
const oQueDistingue = (item) => emOrdem(new Set(observacoes(item))) + emOrdem(partesDoItem(item));
const preco = ({ price }) => numeroDoItem(price, 0);
const mesmoProduto = (a, b) => a.name === b.name && String(preco(a)) === String(preco(b));

/** Duas linhas da comanda são uma só na tela de finalizar, e tirar uma ou outra dá no mesmo para a cozinha. */
export const mesmoNoResumo = (a, b) =>
  mesmoProduto(a, b) && doPedidoDaMesa(a) === doPedidoDaMesa(b) && oQueDistingue(a) === oQueDistingue(b);

// As escolhas saem da mesma função que as escreve no papel. A receita ele não escreve, e por isso não é `partesDoItem`.
// Nem o espaço a mais de um nome: o que só difere nele sairia em duas linhas iguais.
const comoSai = ({ nome, qtd }) => `${qtd}x ${nome.replace(/\s+/g, " ").trim()}`;
const escolhasNoPapel = (item) => emOrdem(escolhasDoItem(item).map(comoSai));
const mesmoNoPapel = (a, b) => mesmoProduto(a, b) && escolhasNoPapel(a) === escolhasNoPapel(b);

/**
 * As linhas ativas, com a quantidade somada e as observações de todas, na ordem em que aparecem. O preço e a
 * quantidade saem lidos como o banco os lê (`numeroDoItem`): em texto, duas de "1.0" emendavam em "1.01.0".
 */
function juntar(items, mesmo) {
  const juntos = [];
  for (const item of itensNaoCancelados(items)) {
    const qty = numeroDoItem(item.qty, 1);
    const igual = juntos.find((j) => mesmo(j, item));
    if (!igual) { juntos.push({ ...item, price: preco(item), qty, obs: observacoes(item) }); continue; }
    igual.qty += qty;
    igual.obs = [...new Set([...igual.obs, ...observacoes(item)])];
  }
  return juntos;
}

export const itensDoResumo = (items) => juntar(items, mesmoNoResumo);

// Um no lugar da quantidade que não é número, como `quantidadeGravada` faz na venda (rodada 345): a reimpressão de
// Relatórios passa por aqui com venda antiga, e somar um texto ("NaN", que o banco já aceitou) emendaria os dois em
// vez de contar.
const comoContada = (item) => {
  const qty = Number(item.qty ?? 1);
  return { ...item, qty: Number.isFinite(qty) ? qty : 1 };
};
export const itensDoPapel = (items) => juntar(itensNaoCancelados(items).map(comoContada), mesmoNoPapel);
