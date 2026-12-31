// ── Montar de novo o item do celular que travou porque a escolha acabou (rodada 350) ──
// Decisão do dono de 2026-12-30: "o item que precisa ser montado de novo, porque a escolha acabou, perde a observação e a
// pessoa escreve outra vez. Recomendo levar a observação junto." Antes ele só saía do pedido, e com ele a quantidade e a
// observação, que pode ser alergia.
//
// - O item novo entra no lugar do antigo: a mesma linha, a mesma quantidade, as mesmas observações, também a que ainda está
//   no campo. O preço é o de agora, porque ele é montado como na grade.
// - Quem é o antigo se decide na hora de confirmar: no carrinho pela chave da linha; na espera pela versão dela (a comanda e
//   a hora da última mudança) e pelo lugar. O que não está mais lá não volta, e a observação não vai para outro.
// - O item do pedido da mesa fica fora. É a marca dele, num item gravado, que tira o pedido da lista, e montado pela grade ele
//   não a teria (`porOndeRefazer`, em pedidoConferido.js).
// - Nada se junta sozinho. Já havendo outra linha igual, ficam as duas: a que a pessoa tocou não some de onde estava, e
//   observação de uma nunca passa a valer para a outra.

import { resolverOpcoes } from "@/features/cardapio/dados/gruposEscolha";
import { montarItemProdutoEscolhas } from "@/features/cardapio/regras/combos";
import { temAOpcao } from "@/features/cardapio/regras/conferirItem";
import { doPedidoDaMesa, mesmaEspera } from "@/features/comandas/regras/esperasGuardadas";
import { comOQueEstaEscrito, observacoesDoItem } from "@/features/comandas/regras/observacaoDoItem";
import { comQuantidade, emLista, nomeDoItem } from "@/features/comandas/regras/pedidoConferido";

const obrigatorio = (grupo) => (Number(grupo.minimo ?? 0) || 0) > 0;
const asObservacoes = (item) => observacoesDoItem(comOQueEstaEscrito(item));

const NAO_CARREGOU = {
  carregando: "As opções dos produtos ainda estão carregando.",
  erro: "As opções dos produtos não carregaram: toque em “Tentar de novo”, na aba Pedido.",
};

/**
 * Se o item que trava se monta de novo aqui, ou null quando não é o caso (saiu da venda, é do pedido da mesa). As opções são
 * as que a grade usa agora. Quando não dá, `porque` toma o lugar do "Monte de novo" na frase do item: a tela não manda fazer
 * o que não funciona. `semBotao` é o que nunca vai dar por aqui, e os outros mostram o botão parado.
 *
 * @param {{ situacao: string }} mudanca de `conferirPedido`
 * @param {object} item
 * @param {{ products: object[], gruposPorProduto: Record<string, object[]>, cargaOpcoes: string }} daGrade
 * @returns {{ pode: true, produto: object, grupos: object[] } | { pode: false, porque: string, semBotao?: true } | null}
 */
function comoMontar({ situacao }, item, { products, gruposPorProduto, cargaOpcoes }) {
  if (situacao !== "remontar" || doPedidoDaMesa(item)) return null;
  // A grade do celular não lança combo. Um só chega ao carrinho da pessoa pelo mais da linha do pedido da mesa.
  if ((item.combo?.comboId ?? null) !== null) return { pode: false, semBotao: true, porque: "Combo só se monta no caixa: tire do pedido e peça por lá." };
  if (NAO_CARREGOU[cargaOpcoes]) return { pode: false, porque: NAO_CARREGOU[cargaOpcoes] };
  const produto = products.find((p) => String(p.id) === String(item.id));
  if (!produto) return null;
  const grupos = gruposPorProduto[produto.id] ?? [];
  // O item tem escolhas que o celular não conhece: as da linha da pessoa foram lidas quando o pedido da mesa entrou, e a tela
  // pode ter aberto antes; a cópia do aparelho também pode ser velha. Sem a pergunta, ele iria para a cozinha sem o sabor. Vale
  // também para uma só delas, como o tamanho. Pela opção e não pelo id do grupo, que muda quando o cadastro é salvo.
  const conhecida = (e) => grupos.some((g) => temAOpcao(g, e.produtoId, products));
  if ((item.escolhasDeAgora || cargaOpcoes === "copia") && !(item.combo?.escolhas ?? []).every(conhecida)) {
    return { pode: false, porque: "Este celular ainda não tem as opções deste item: recarregue a página com internet." };
  }
  const semOpcao = grupos.filter((g) => obrigatorio(g) && resolverOpcoes(g, products).length === 0);
  if (semOpcao.length > 0) return { pode: false, porque: `Nenhuma opção de ${emLista(semOpcao.map((g) => `“${g.nome}”`))} está à venda agora.` };
  return { pode: true, produto, grupos };
}

/**
 * As mudanças do pedido, com o que dá para fazer com cada item que precisa ser montado de novo (`montar`) e a observação que
 * ele leva (`obs`): na lista de itens da espera, dois Refri (Coca) só se distinguem por ela.
 *
 * @param {object[]} mudancas de `conferirPedido`
 * @param {object[]} itens os mesmos conferidos
 * @param {object} daGrade o de `comoMontar`
 * @returns {object[]}
 */
export const comMontarDeNovo = (mudancas, itens, daGrade) => mudancas.map((m) => {
  const montar = comoMontar(m, itens[m.indice], daGrade);
  return montar ? { ...m, montar, obs: asObservacoes(itens[m.indice]) } : m;
});

/** O item como a grade o põe no carrinho: com as escolhas, ou o próprio produto quando ele não pede nenhuma. */
export const itemDaGrade = (produto, grupos, escolhas) => (grupos.length > 0 ? montarItemProdutoEscolhas(produto, escolhas) : produto);

/**
 * O montado no lugar do antigo. As marcas de que ele pode já estar numa comanda continuam (`marcasQueFicam`): é o mesmo
 * pedido, com outra escolha, e a mesa o receberia duas vezes.
 */
function noLugarDe(antigo, montado) {
  const { _key, obs, doAparelho, levadoAoCaixa, qty = 1 } = comOQueEstaEscrito(antigo);
  const doAntigo = { obs, doAparelho, levadoAoCaixa, _key };
  return { ...montado, qty, ...Object.fromEntries(Object.entries(doAntigo).filter(([, valor]) => valor !== undefined)) };
}

/** O carrinho com o montado no lugar do item desta chave. Se ele não está mais lá, a mesma lista. */
export function trocarNoCarrinho(itens, chave, montado) {
  const antigo = itens.find((i) => i._key === chave && !doPedidoDaMesa(i));
  return antigo ? itens.map((i) => (i === antigo ? noLugarDe(i, montado) : i)) : itens;
}

/** O item da espera como ela estava no toque, ou undefined: com outra hora ela mudou, e naquele lugar pode estar outro. */
export const itemDaEspera = (lista, { indice, ...qual }) => lista.find((e) => mesmaEspera(e, qual))?.items[indice];

/**
 * As esperas com o montado no lugar do item, ou a mesma lista. A hora muda com o conteúdo, e nunca volta: é a versão que diz
 * ao aparelho qual das duas vale.
 *
 * @param {object[]} lista
 * @param {{ comanda: string, guardadaEm: number, indice: number }} qual
 * @param {object} montado
 * @param {number} agora ms
 */
export function trocarNaEspera(lista, qual, montado, agora) {
  const antigo = itemDaEspera(lista, qual);
  if (!antigo) return lista;
  return lista.map((e) => (mesmaEspera(e, qual)
    ? { ...e, items: e.items.map((i) => (i === antigo ? noLugarDe(i, montado) : i)), guardadaEm: Math.max(agora, (e.guardadaEm ?? 0) + 1) }
    : e));
}

/** O que a folha de escolhas diz da troca: o que sai, com as escolhas de antes, e a observação que vai junto. */
export function textoDaTroca(item) {
  const obs = asObservacoes(item).map((o) => `“${o}”`);
  const juntas = obs.length === 1 ? ` A observação ${obs[0]} vai junto.` : ` As observações ${emLista(obs)} vão junto.`;
  return `Entra no lugar de ${comQuantidade({ nome: nomeDoItem(item), qtd: item.qty ?? 1 })}.${obs.length > 0 ? juntas : ""}`;
}
