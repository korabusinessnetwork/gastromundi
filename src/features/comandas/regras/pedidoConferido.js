// ── O pedido que voltou do aparelho, conferido com o cardápio (rodada 315, TD102) ──
// O carrinho e a espera do celular voltam do aparelho como foram montados, até 2 horas
// antes. Aqui eles passam, item a item, por `conferirItem` (o cardápio de agora), e
// saem com o preço de agora e a lista do que mudou, com as frases da tela.
//
// - Só o que VOLTOU do aparelho é conferido (`comoDoAparelho`). O item posto agora no
//   carrinho segue a decisão da rodada 231: se acaba com o carrinho aberto, continua
//   nele e pode ser lançado.
// - O que não pode ir como está fica no pedido, marcado, e trava o envio até a pessoa
//   tirar: nada some do pedido sem ela ver.
// - O pedido guardado não é reescrito: a conta é refeita sobre ele a cada mudança do
//   catálogo. O preço de antes continua lá para a tela dizer, também depois de outro
//   recarregar, e trocar o preço não conta como a pessoa mexer no carrinho (as marcas
//   de lançamento interrompido e de levado ao caixa continuam).

import { conferirItem } from "@/features/cardapio/regras/conferirItem";
import { rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";
import { escolhasDoItem } from "@/features/impressao/regras/viaProducao";
import { formatarReais } from "@/lib/dinheiro";

const plural = (n, um, varios) => (n === 1 ? um : varios);

/** "A", "A e B", "A, B e C". */
const emLista = (partes) => (partes.length < 2 ? partes.join("") : `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`);

/** O item que voltou do aparelho, com a marca que o faz ser conferido. Ela é da tela: não é guardada nem vai para a comanda. */
export const comoDoAparelho = (item) => ({ ...item, doAparelho: true });

/** O item sem o que é só da tela (a chave da lista, a marca de cima e a de levado ao caixa), como ele vai para a comanda. */
export const semMarcasDaTela = ({ _key, doAparelho: _doAparelho, levadoAoCaixa: _levado, ...item }) => item;

const naoVai = ({ situacao }) => situacao === "fora" || situacao === "remontar";

/** O item como a tela o chama: o nome e, entre parênteses, o que foi escolhido. */
function nomeDoItem(item) {
  const escolhas = escolhasDoItem(item).map((e) => (e.qtd > 1 ? `${e.qtd}× ${e.nome}` : e.nome)).join(", ");
  return escolhas ? `${item.name} (${escolhas})` : item.name;
}

/**
 * O pedido com os preços de agora e o que mudou nele. Sem catálogo confiável (null)
 * nada é conferido: os mesmos itens, sem mudança nenhuma. Com os produtos e sem as
 * escolhas (`combos` e `gruposPorProduto` null), só o que depende do produto.
 *
 * @param {object[]} itens o carrinho, ou os itens de uma espera
 * @param {{ products: object[], combos: object[]|null, gruposPorProduto: object|null } | null} catalogo
 * @returns {{ itens: object[], mudancas: Array<{ indice: number, nome: string, situacao: "mudou"|"fora"|"remontar", trava: boolean, de?: number, para?: number, porque?: string, parte?: true }> }}
 */
export function conferirPedido(itens, catalogo) {
  if (!Array.isArray(itens)) return { itens: [], mudancas: [] };
  if (!catalogo) return { itens, mudancas: [] };
  const mudancas = [];
  const deAgora = itens.map((guardado, indice) => {
    if (!guardado?.doAparelho) return guardado;
    const { item, ...conferido } = conferirItem(guardado, catalogo);
    if (conferido.situacao !== "igual") mudancas.push({ indice, nome: nomeDoItem(guardado), trava: naoVai(conferido), ...conferido });
    return item;
  });
  return { itens: deAgora, mudancas };
}

/** Algo do pedido não pode ir como está. */
export const temTrava = (mudancas) => mudancas.some((m) => m.trava);

/** O item voltou do aparelho e não pode ir como está. */
export const itemTravado = (item, catalogo) => Boolean(catalogo && item?.doAparelho && naoVai(conferirItem(item, catalogo)));

/** O que fazer com o item que precisa ser montado de novo. */
const montarDeNovo = ({ situacao, parte }) => {
  if (situacao !== "remontar") return "";
  return parte ? " Monte de novo com outra escolha." : " Monte de novo.";
};

/** Uma mudança, com o nome do item: "Suco mudou de preço: era R$ 10,00, agora é R$ 12,00." */
export function fraseDaMudanca(mudanca) {
  const { situacao, nome, de, para, porque, parte } = mudanca;
  if (situacao === "mudou") return `${nome} mudou de preço: era ${formatarReais(de)}, agora é ${formatarReais(para)}.`;
  return `${parte ? `${nome}: ` : ""}${porque}${montarDeNovo(mudanca)}`;
}

/** A mesma mudança na linha do item no carrinho, onde o nome e o preço de agora já estão escritos. */
export function fraseNaLinha(mudanca) {
  if (mudanca.situacao === "mudou") return `Mudou de preço, era ${formatarReais(mudanca.de)}.`;
  return `${mudanca.porque}${montarDeNovo(mudanca)}`;
}

/**
 * A linha fixa embaixo da lista do carrinho: o que fazer com o que trava, e que o total já é
 * com o preço de agora. Null sem mudança.
 */
export function resumoDasMudancas(mudancas) {
  const travam = mudancas.filter((m) => m.trava).length;
  const precos = mudancas.length - travam;
  const partes = [];
  if (travam > 0) partes.push(`Para lançar, tire do pedido ${plural(travam, "o item que não pode ir", `os ${travam} itens que não podem ir`)}.`);
  if (precos > 0) partes.push(`${precos} ${plural(precos, "item mudou", "itens mudaram")} de preço, e o total já é o de agora.`);
  return partes.length > 0 ? partes.join(" ") : null;
}

/**
 * A linha fixa da tela principal quando algo que voltou do aparelho mudou no cardápio: onde
 * conferir, o carrinho e as esperas pela comanda de cada uma. Null sem mudança.
 *
 * @param {object[]} mudancasDoCarrinho
 * @param {Array<{ comanda: string, mudancas?: object[] }>} esperas
 * @returns {string|null}
 */
export function avisoDoCardapioMudado(mudancasDoCarrinho, esperas) {
  const comandas = esperas.filter((e) => e.mudancas?.length > 0).map((e) => `a ${rotuloNaFrase(e.comanda)}`);
  const onde = [];
  if (mudancasDoCarrinho.length > 0) onde.push("o carrinho antes de lançar");
  if (comandas.length > 0) onde.push(`${emLista(comandas)} antes de enviar`);
  return onde.length > 0 ? `O cardápio mudou: confira ${onde.join(", e ")}.` : null;
}

/**
 * O aviso de depois do toque em Tirar do pedido.
 *
 * @param {Array<{ nome: string }>} tirados
 * @param {{ comanda?: string, vazio?: boolean }} [onde] a comanda da espera, e se não sobrou nada no pedido
 * @returns {string}
 */
export function textoDoQueSaiuDoPedido(tirados, { comanda, vazio = false } = {}) {
  const deOnde = comanda ? `do pedido da ${rotuloNaFrase(comanda)}` : "do pedido";
  return `${emLista(tirados.map((t) => t.nome))} ${plural(tirados.length, "saiu", "saíram")} ${deOnde}${vazio ? ", e não sobrou nada nele" : ""}.`;
}
