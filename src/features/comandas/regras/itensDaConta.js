// ── Os itens da comanda, juntos como a conta os mostra ──
// Duas listas, da mesma comanda:
//
// - a da tela de finalizar (`itensDoResumo`), em que a pessoa escolhe o que tirar. A do cliente e a do que
//   a equipe pôs a mais são do mesmo produto e do mesmo preço (rodada 340), e juntas o "tirar 1" cancelava
//   sempre a do cliente, com a alergia dele: quem tem dono ou observação diferente fica em outra linha;
// - a do papel que o cliente recebe (`itensDoPapel`), por nome e preço, como sempre foi. Ali ninguém
//   escolhe nada, e o mesmo Chope em duas linhas pareceria cobrado duas vezes.
//
// Nenhuma das duas é o que se cobra: a venda, a nota e o estoque leem as linhas da comanda.

import { itensNaoCancelados } from "@/features/comandas/regras/comandaItens";
import { doPedidoDaMesa } from "@/features/comandas/regras/esperasGuardadas";

const observacoes = ({ obs }) => [obs ?? []].flat().filter(Boolean);
const emOrdem = (item) => JSON.stringify([...new Set(observacoes(item))].sort());
const mesmoProduto = (a, b) => a.name === b.name && String(a.price) === String(b.price);

/** Duas linhas da comanda são uma só na tela de finalizar, e tirar uma ou outra dá no mesmo para a cozinha. */
export const mesmoNoResumo = (a, b) =>
  mesmoProduto(a, b) && doPedidoDaMesa(a) === doPedidoDaMesa(b) && emOrdem(a) === emOrdem(b);

/** As linhas ativas, com a quantidade somada e as observações de todas, na ordem em que aparecem. */
function juntar(items, mesmo) {
  const juntos = [];
  for (const item of itensNaoCancelados(items)) {
    const igual = juntos.find((j) => mesmo(j, item));
    if (!igual) { juntos.push({ ...item, qty: item.qty ?? 1, obs: observacoes(item) }); continue; }
    igual.qty += item.qty ?? 1;
    igual.obs = [...new Set([...igual.obs, ...observacoes(item)])];
  }
  return juntos;
}

export const itensDoResumo = (items) => juntar(items, mesmoNoResumo);
export const itensDoPapel = (items) => juntar(items, mesmoProduto);
