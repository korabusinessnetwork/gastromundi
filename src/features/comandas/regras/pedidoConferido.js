// ── O pedido do celular do garçom, conferido com o cardápio (rodadas 315 e 316) ──
// O carrinho e as esperas passam, item a item, por `conferirItem` (o cardápio de agora), e
// saem com o preço de agora e a lista do que mudou, com as frases da tela.
//
// - Todo item que ainda não foi lançado é conferido: o que voltou do aparelho (rodada 315,
//   TD102) e o posto agora, com a tela aberta (rodada 316, decisão do dono de 2026-12-29,
//   que muda a da rodada 231 no celular). O caixa do computador não passa por aqui.
// - A marca de quem voltou do aparelho (`comoDoAparelho`) não entra nesta conta: ela só diz
//   que o item pode já estar numa comanda (`marcasQueFicam`, em carrinhoGuardado.js).
// - O que não pode ir como está fica no pedido, marcado, e trava o envio até a pessoa
//   tirar: nada some do pedido sem ela ver.
// - O pedido montado não é reescrito: a conta é refeita sobre ele a cada mudança do
//   catálogo. O preço de antes continua lá para a tela dizer, também depois de outro
//   recarregar, e trocar o preço não conta como a pessoa mexer no carrinho (as marcas
//   de lançamento interrompido e de levado ao caixa continuam).

import { conferirItem } from "@/features/cardapio/regras/conferirItem";
import { doPedidoDaMesa } from "@/features/comandas/regras/esperasGuardadas";
import { rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";
import { escolhasDoItem } from "@/features/impressao/regras/viaProducao";
import { formatarReais } from "@/lib/dinheiro";

const plural = (n, um, varios) => (n === 1 ? um : varios);

/** "A", "A e B", "A, B e C". */
const emLista = (partes) => (partes.length < 2 ? partes.join("") : `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`);

/**
 * O item que voltou do aparelho, com a marca de que ele pode já ter ido para uma comanda
 * (`marcasQueFicam`). Ela é da tela: não é guardada nem vai para a comanda, e não decide a
 * conferência, que é de todo item (rodada 316).
 */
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
 * O item só pode ir depois de conferido com as escolhas e os combos da tela. O do pedido da
 * mesa (rodada 320) não: ele é montado com as escolhas e os combos lidos na hora em que entra
 * no carrinho, e os da tela são de quando ela abriu. Conferido com eles, o combo cadastrado
 * depois "não existiria" e o acréscimo voltaria ao preço velho.
 */
export const dependeDasEscolhas = (item) => !doPedidoDaMesa(item);

/**
 * O item conferido com o que vale para ele: o do pedido da mesa, só com o que depende dos
 * produtos, que é onde mora o aviso da cozinha. Com as escolhas ainda a caminho
 * (`escolhasACaminho`) os outros ficam como estão, à espera delas.
 */
function conferirCom(item, { escolhasACaminho, ...catalogo }) {
  if (!dependeDasEscolhas(item)) return conferirItem(item, { products: catalogo.products, combos: null, gruposPorProduto: null });
  return escolhasACaminho ? { situacao: "igual", item } : conferirItem(item, catalogo);
}

const ehCombo = (item) => (item.combo?.comboId ?? null) !== null;
/** O cliente escreveu algo neste item ("sem gelo", "alergia a limão"). */
const temObservacao = (item) => (item.obs?.length ?? 0) > 0;

/**
 * Por onde refazer a escolha do item travado que veio do pedido da mesa, sem o pedido ir duas
 * vezes nem perder o que o cliente escreveu. É a marca dele, num item gravado na comanda, que
 * o tira da lista. `ficam` são os itens do carrinho que não travam:
 * - `grade`: outro item do pedido fica e leva a marca; monta-se de novo como qualquer produto;
 * - `limpar`: também fica outro, mas a grade do celular não serve: ela não tem combo, nem onde
 *   escrever a observação; e o item montado nela soma na linha do mesmo produto, e iria com a
 *   observação de outro (ajuste 1 da revisão). Limpando o carrinho, o pedido é posto de novo
 *   inteiro;
 * - `pedido`: não fica nenhum. Montado pela grade, o item novo iria sem a marca, e o pedido
 *   continuaria na lista para alguém lançar outra vez: a escolha é refeita pelo próprio pedido;
 * - `depois`: o mesmo, mas fica um item da pessoa, e com ele no carrinho o Ver pedido é
 *   recusado: antes é preciso lançar ou limpar o carrinho (ajuste 1 da revisão).
 */
function porOndeRefazer(item, ficam) {
  if (!ficam.some(doPedidoDaMesa)) return ficam.length > 0 ? "depois" : "pedido";
  const iriaComAObservacaoDeOutro = ficam.some((i) => i.id === item.id && !ehCombo(i) && temObservacao(i));
  return ehCombo(item) || temObservacao(item) || iriaComAObservacaoDeOutro ? "limpar" : "grade";
}

/**
 * O pedido com os preços de agora e o que mudou nele. Sem catálogo confiável (null)
 * nada é conferido: os mesmos itens, sem mudança nenhuma. Com os produtos e sem as
 * escolhas (`combos` e `gruposPorProduto` null), só o que depende dos produtos; com elas
 * ainda a caminho (`escolhasACaminho`), só o item do pedido da mesa.
 *
 * `mesa`, no que trava, diz que o item veio do pedido da mesa e por onde refazer a escolha
 * (`porOndeRefazer`).
 *
 * @param {object[]} itens o carrinho, ou os itens de uma espera
 * @param {{ products: object[], combos: object[]|null, gruposPorProduto: object|null, escolhasACaminho?: true } | null} catalogo
 * @returns {{ itens: object[], mudancas: Array<{ indice: number, nome: string, situacao: "mudou"|"fora"|"remontar", trava: boolean, de?: number, para?: number, porque?: string, parte?: true, mesa?: "grade"|"limpar"|"pedido"|"depois" }> }}
 */
export function conferirPedido(itens, catalogo) {
  if (!Array.isArray(itens)) return { itens: [], mudancas: [] };
  if (!catalogo) return { itens, mudancas: [] };
  const conferidos = itens.map((montado) => conferirCom(montado, catalogo));
  const ficam = itens.filter((_, n) => !naoVai(conferidos[n]));
  const mudancas = conferidos.flatMap(({ item: _deAgora, ...conferido }, indice) => {
    if (conferido.situacao === "igual") return [];
    const montado = itens[indice];
    const trava = naoVai(conferido);
    const mesa = trava && doPedidoDaMesa(montado) ? { mesa: porOndeRefazer(montado, ficam) } : {};
    return [{ indice, nome: nomeDoItem(montado), trava, ...conferido, ...mesa }];
  });
  return { itens: conferidos.map(({ item }) => item), mudancas };
}

/** Algo do pedido não pode ir como está. */
export const temTrava = (mudancas) => mudancas.some((m) => m.trava);

/** O item não pode ir como está. */
export const itemTravado = (item, catalogo) => Boolean(catalogo && naoVai(conferirCom(item, catalogo)));

const REFAZER_O_DA_MESA = {
  grade: "Avise a mesa, e monte de novo com outra escolha.",
  limpar: "Avise a mesa. Para trocar, limpe o carrinho e toque em Ver pedido na aba Comandas.",
  pedido: "Avise a mesa. Para trocar, tire do pedido e toque em Ver pedido na aba Comandas.",
  depois: "Avise a mesa. Para trocar, tire do pedido, lance ou limpe o carrinho, e depois toque em Ver pedido na aba Comandas.",
};

/** O que fazer com o item que não pode ir, além de tirar: montar de novo, avisar a mesa que mandou o pedido. */
const oQueFazer = ({ situacao, parte, mesa }) => {
  if (mesa) return ` ${situacao === "fora" ? "Avise a mesa." : REFAZER_O_DA_MESA[mesa]}`;
  if (situacao !== "remontar") return "";
  return parte ? " Monte de novo com outra escolha." : " Monte de novo.";
};

/** Uma mudança, com o nome do item: "Suco mudou de preço: era R$ 10,00, agora é R$ 12,00." */
export function fraseDaMudanca(mudanca) {
  const { situacao, nome, de, para, porque, parte } = mudanca;
  if (situacao === "mudou") return `${nome} mudou de preço: era ${formatarReais(de)}, agora é ${formatarReais(para)}.`;
  return `${parte ? `${nome}: ` : ""}${porque}${oQueFazer(mudanca)}`;
}

/** A mesma mudança na linha do item no carrinho, onde o nome e o preço de agora já estão escritos. */
export function fraseNaLinha(mudanca) {
  if (mudanca.situacao === "mudou") return `Mudou de preço, era ${formatarReais(mudanca.de)}.`;
  return `${mudanca.porque}${oQueFazer(mudanca)}`;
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
 * A linha fixa da tela principal quando algo do pedido mudou no cardápio: onde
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

/** O que dizer do pedido da mesa quando um item dele sai do carrinho. */
const DO_PEDIDO_DA_MESA = {
  ficou: "Avise a mesa.",
  voltou: "O pedido da mesa continua na aba Comandas: toque em Ver pedido para lançar de novo ou avisar a mesa.",
  depois: "O pedido da mesa continua na aba Comandas. Lance ou limpe o carrinho primeiro, e depois toque em Ver pedido para lançar de novo ou avisar a mesa.",
};

/** Tirada a escolha que só o próprio pedido refaz, o caminho some com a linha do item: é preciso repetir. */
export const soPeloPedido = (tirados) => tirados.some((t) => t.situacao === "remontar" && t.mesa === "limpar");

/**
 * O aviso de depois do toque em Tirar do pedido.
 *
 * `pedidoDaMesa`, com item dele entre os tirados: `ficou`, ainda há outro dele no carrinho ou
 * por escolher; `voltou`, não há nenhum, e o carrinho ficou vazio; `depois`, não há nenhum, e
 * ficou um item da pessoa, que barra o Ver pedido.
 *
 * @param {Array<{ nome: string, situacao?: string, mesa?: string }>} tirados
 * @param {{ comanda?: string, vazio?: boolean, pedidoDaMesa?: "ficou"|"voltou"|"depois", ficouAberta?: string }} [onde]
 *   a comanda da espera, se não sobrou nada no pedido, e a comanda que o lançamento abriu e ficou sem itens
 * @returns {string}
 */
export function textoDoQueSaiuDoPedido(tirados, { comanda, vazio = false, pedidoDaMesa, ficouAberta } = {}) {
  const deOnde = comanda ? `do pedido da ${rotuloNaFrase(comanda)}` : "do pedido";
  const partes = [`${emLista(tirados.map((t) => t.nome))} ${plural(tirados.length, "saiu", "saíram")} ${deOnde}${vazio ? ", e não sobrou nada nele" : ""}.`];
  if (pedidoDaMesa) partes.push(soPeloPedido(tirados) ? REFAZER_O_DA_MESA.limpar : DO_PEDIDO_DA_MESA[pedidoDaMesa]);
  if (ficouAberta) partes.push(`A ${rotuloNaFrase(ficouAberta)} ficou aberta, sem itens: use no próximo pedido, ou peça ao caixa para cancelar.`);
  return partes.join(" ");
}
