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
// - Se o que trava é uma escolha, o item da pessoa se monta de novo no mesmo lugar (rodada 350,
//   montarDeNovo.js, que acrescenta `montar` e `obs` à mudança dele).
// - O pedido montado não é reescrito: a conta é refeita sobre ele a cada mudança do
//   catálogo. O preço de antes continua lá para a tela dizer, também depois de outro
//   recarregar, e trocar o preço não conta como a pessoa mexer no carrinho (as marcas
//   de lançamento interrompido e de levado ao caixa continuam).

import { conferirItem } from "@/features/cardapio/regras/conferirItem";
import { doPedidoDaMesa } from "@/features/comandas/regras/esperasGuardadas";
import { comOQueEstaEscrito } from "@/features/comandas/regras/observacaoDoItem";
import { rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";
import { escolhasDoItem } from "@/features/impressao/regras/viaProducao";
import { formatarReais } from "@/lib/dinheiro";

const plural = (n, um, varios) => (n === 1 ? um : varios);

/** "A", "A e B", "A, B e C". */
export const emLista = (partes) => (partes.length < 2 ? partes.join("") : `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`);

/**
 * O item que voltou do aparelho, com a marca de que ele pode já ter ido para uma comanda
 * (`marcasQueFicam`). Ela é da tela: não é guardada nem vai para a comanda, e não decide a
 * conferência, que é de todo item (rodada 316).
 */
export const comoDoAparelho = (item) => ({ ...item, doAparelho: true });

/**
 * O item sem o que é só da tela (a chave da lista e as marcas dela), como ele vai para a comanda. O que
 * ainda estava sendo escrito em Obs. vai como observação (rodada 343).
 */
export const semMarcasDaTela = ({ _key, doAparelho: _doAparelho, levadoAoCaixa: _levado, escolhasDeAgora: _deAgora, ...item }) => comOQueEstaEscrito(item);

const naoVai = ({ situacao }) => situacao === "fora" || situacao === "remontar";

/** O item como a tela o chama: o nome e, entre parênteses, o que foi escolhido. */
export function nomeDoItem(item) {
  const escolhas = escolhasDoItem(item).map((e) => (e.qtd > 1 ? `${e.qtd}× ${e.nome}` : e.nome)).join(", ");
  return escolhas ? `${item.name} (${escolhas})` : item.name;
}

/**
 * O item só pode ir depois de conferido com as escolhas e os combos da tela. O do pedido da
 * mesa (rodada 320) não: ele é montado com as escolhas e os combos lidos na hora em que entra
 * no carrinho, e os da tela são de quando ela abriu. Conferido com eles, o combo cadastrado
 * depois "não existiria" e o acréscimo voltaria ao preço velho. Nem o que a pessoa pôs pelo mais
 * dessa linha, que nasce com as mesmas escolhas (`escolhasDeAgora`, rodada 340).
 */
export const dependeDasEscolhas = (item) => !doPedidoDaMesa(item) && !item?.escolhasDeAgora;

/**
 * O item conferido com o que vale para ele: o do pedido da mesa, só com o que depende dos
 * produtos, que é onde mora o aviso da cozinha. Com as escolhas ainda a caminho
 * (`escolhasACaminho`) os outros ficam como estão, à espera delas.
 */
function conferirCom(item, { escolhasACaminho, ...catalogo }) {
  if (!dependeDasEscolhas(item)) return conferirItem(item, { products: catalogo.products, combos: null, gruposPorProduto: null });
  return escolhasACaminho ? { situacao: "igual", item } : conferirItem(item, catalogo);
}

/**
 * Por onde refazer a escolha do item travado que veio do pedido da mesa: sempre pelo próprio
 * pedido, que traz a observação do cliente e a marca. É a marca, num item gravado na comanda,
 * que tira o pedido da lista. Montado pela grade o item não a leva: se o outro item do pedido
 * também sai, o pedido volta inteiro para a lista, e ele vai duas vezes para a cozinha (ajuste
 * da revisão). `ficam` são os itens do carrinho que não travam:
 * - `limpar`: fica outro item do pedido. Limpando o carrinho, ele é posto de novo inteiro. Limpar
 *   leva também o que a pessoa acrescentou, que tem linha dela (rodada 340): a frase sempre lembra
 *   de pôr de novo (integração);
 * - `pedido`: não fica nenhum, e tirar o que travou já esvazia o carrinho;
 * - `depois`: não fica nenhum do pedido, mas fica um da pessoa, e com ele no carrinho o Ver
 *   pedido é recusado: antes é preciso lançar ou limpar o carrinho.
 */
function porOndeRefazer(ficam) {
  if (ficam.some(doPedidoDaMesa)) return "limpar";
  return ficam.length > 0 ? "depois" : "pedido";
}

/**
 * O pedido com os preços de agora e o que mudou nele. Sem catálogo confiável (null)
 * nada é conferido: os mesmos itens, sem mudança nenhuma. Com os produtos e sem as
 * escolhas (`combos` e `gruposPorProduto` null), só o que depende dos produtos; com elas
 * ainda a caminho (`escolhasACaminho`), só o item do pedido da mesa.
 *
 * `mesa`, no que trava, diz que o item veio do pedido da mesa e por onde refazer a escolha
 * (`porOndeRefazer`); com `semInternet`, que isso espera ela voltar: o Ver pedido não põe o
 * pedido na comanda sem ela, e o carrinho limpo antes prenderia o resto, que podia ir pela
 * fila do aparelho (integração). `qtd` é quantos do item estão no pedido.
 *
 * @param {object[]} itens o carrinho, ou os itens de uma espera
 * @param {{ products: object[], combos: object[]|null, gruposPorProduto: object|null, escolhasACaminho?: true, semInternet?: true } | null} catalogo
 * @returns {{ itens: object[], mudancas: Array<{ indice: number, nome: string, qtd: number, situacao: "mudou"|"fora"|"remontar", trava: boolean, de?: number, para?: number, porque?: string, parte?: true, mesa?: "limpar"|"pedido"|"depois", semInternet?: true }> }}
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
    const mesa = trava && doPedidoDaMesa(montado)
      ? { mesa: porOndeRefazer(ficam), ...(catalogo.semInternet ? { semInternet: true } : {}) }
      : {};
    return [{ indice, nome: nomeDoItem(montado), qtd: montado.qty ?? 1, trava, ...conferido, ...mesa }];
  });
  return { itens: conferidos.map(({ item }) => item), mudancas };
}

/** Algo do pedido não pode ir como está. */
export const temTrava = (mudancas) => mudancas.some((m) => m.trava);

/** O item não pode ir como está. */
export const itemTravado = (item, catalogo) => Boolean(catalogo && naoVai(conferirCom(item, catalogo)));

const REFAZER_O_DA_MESA = {
  limpar: "limpe o carrinho, toque em Ver pedido na aba Comandas e ponha de novo o que você tiver acrescentado.",
  pedido: "tire do pedido e toque em Ver pedido na aba Comandas.",
  depois: "tire do pedido, lance ou limpe o carrinho, e depois toque em Ver pedido na aba Comandas.",
  antesDeLancar: "toque em Ver pedido na aba Comandas antes de lançar.",
};
/** "limpe o carrinho, toque em Ver pedido...": as mesmas palavras em toda frase que manda refazer pelo pedido. */
export const comoRefazerODaMesa = (caminho, semInternet) => `${semInternet ? "espere a internet voltar e só então " : ""}${REFAZER_O_DA_MESA[caminho]}`;
const paraTrocar = (caminho, semInternet) => `Avise a mesa. Para trocar, ${comoRefazerODaMesa(caminho, semInternet)}`;

/** O que fazer com o item que não pode ir, além de tirar: montar de novo, ou por que agora não dá, e avisar a mesa que mandou o pedido. */
const oQueFazer = ({ situacao, parte, mesa, semInternet, montar }) => {
  if (mesa) return ` ${situacao === "fora" ? "Avise a mesa." : paraTrocar(mesa, semInternet)}`;
  if (situacao !== "remontar") return "";
  if (montar?.porque) return ` ${montar.porque}`;
  return parte ? " Monte de novo com outra escolha." : " Monte de novo.";
};

/** "Pão", ou "3× Pão": como a faixa do pedido da mesa e a lista de esperas escrevem. */
export const comQuantidade = ({ nome, qtd }) => (qtd > 1 ? `${qtd}× ${nome}` : nome);

/**
 * Uma mudança, com o nome do item: "Suco mudou de preço: era R$ 10,00, agora é R$ 12,00.". O que
 * trava diz também quantos eram, quando passa de um: a quantidade sai com o item, e quem vai
 * montar de novo precisa dela (ajuste da revisão). E a observação do que se monta de novo (`obs`):
 * é ela que diz qual dos dois é (rodada 350).
 */
export function fraseDaMudanca(mudanca) {
  const { situacao, nome, qtd, de, para, porque, parte, obs = [] } = mudanca;
  if (situacao === "mudou") return `${nome} mudou de preço: era ${formatarReais(de)}, agora é ${formatarReais(para)}.`;
  const leva = obs.length > 0 ? ` “${obs.join(", ")}”` : "";
  return `${parte || qtd > 1 || leva ? `${comQuantidade(mudanca)}${leva}: ` : ""}${porque}${oQueFazer(mudanca)}`;
}

/** A mesma mudança na linha do item no carrinho, onde o nome, a quantidade e o preço de agora já estão escritos. */
export function fraseNaLinha(mudanca) {
  if (mudanca.situacao === "mudou") return `Mudou de preço, era ${formatarReais(mudanca.de)}.`;
  return `${mudanca.porque}${oQueFazer(mudanca)}`;
}

/** Há item que dá para montar de novo aqui (rodada 350): as frases dizem as duas saídas, e não só a de tirar. */
export const daParaMontar = (mudancas) => mudancas.some((m) => m.montar?.pode);

/**
 * A linha fixa embaixo da lista do carrinho: o que fazer com o que trava, e que o total já é
 * com o preço de agora. Null sem mudança.
 */
export function resumoDasMudancas(mudancas, { enviando = false } = {}) {
  const travam = mudancas.filter((m) => m.trava).length;
  const precos = mudancas.length - travam;
  const partes = [];
  const quais = plural(travam, "o item que não pode ir", `os ${travam} itens que não podem ir`);
  // Do tamanho da outra, para a folha não andar embaixo do dedo quando o envio termina.
  if (travam > 0 && enviando) partes.push("Enviando os pedidos em espera. Espere terminar para resolver o que não pode ir.");
  else if (travam > 0) partes.push(`Para lançar, ${daParaMontar(mudancas) ? "monte de novo ou tire" : "tire"} do pedido ${quais}.`);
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

/** O que dizer do pedido da mesa quando um item dele sai do carrinho (`pedidoDaMesaDepoisDeTirar`). */
const DO_PEDIDO_DA_MESA = {
  ficou: () => "Avise a mesa.",
  limpar: (semInternet) => paraTrocar("limpar", semInternet),
  antesDeLancar: (semInternet) => paraTrocar("antesDeLancar", semInternet),
  voltou: () => "O pedido da mesa continua na aba Comandas: toque em Ver pedido para lançar de novo ou avisar a mesa.",
  depois: () => "O pedido da mesa continua na aba Comandas. Lance ou limpe o carrinho primeiro, e depois toque em Ver pedido para lançar de novo ou avisar a mesa.",
};

/**
 * Como fica o pedido da mesa depois do toque em Tirar do pedido, ou undefined se nada dele saiu:
 * - `voltou` e `depois`: não há mais item dele no carrinho nem por escolher, e ele volta para a
 *   lista. No `depois`, ficou um item da pessoa, que barra o Ver pedido;
 * - `ficou`: ele segue na mão, e o que saiu não tem o que trocar;
 * - `limpar` e `antesDeLancar`: também segue, e saiu uma escolha. Lançado o resto,
 *   ele sai da lista e o item se perde: o aviso diz antes por onde trocar, porque a frase saiu com
 *   a linha do item. No `antesDeLancar` o carrinho está vazio, e só falta escolher outro.
 *
 * @param {Array<{ situacao: string, mesa?: string }>} tirados o que saiu, como `conferirPedido` o achou
 * @param {object[]} ficam os itens que continuam no carrinho
 * @param {boolean} [faltaEscolher] ainda há item dele por escolher, fora do carrinho
 * @returns {keyof typeof DO_PEDIDO_DA_MESA | undefined}
 */
export function pedidoDaMesaDepoisDeTirar(tirados, ficam, faltaEscolher = false) {
  const daMesa = tirados.filter((t) => t.mesa);
  if (daMesa.length === 0) return undefined;
  const vazio = ficam.length === 0;
  if (!faltaEscolher && !ficam.some(doPedidoDaMesa)) return vazio ? "voltou" : "depois";
  if (!daMesa.some((t) => t.situacao === "remontar")) return "ficou";
  return vazio ? "antesDeLancar" : "limpar";
}

/** O que saiu, com o nome uma vez: a linha do cliente e a da pessoa podem travar juntas (rodada 340). */
const porNome = (tirados) => tirados.reduce((juntos, { nome, qtd = 1 }) => {
  const igual = juntos.find((j) => j.nome === nome);
  if (!igual) return [...juntos, { nome, qtd }];
  return juntos.map((j) => (j === igual ? { nome, qtd: j.qtd + qtd } : j));
}, []);

/**
 * O aviso de depois do toque em Tirar do pedido, com quantos saíram de cada item.
 *
 * @param {Array<{ nome: string, qtd?: number, semInternet?: true }>} tirados
 * @param {{ comanda?: string, vazio?: boolean, pedidoDaMesa?: ReturnType<typeof pedidoDaMesaDepoisDeTirar>, ficouAberta?: string }} [onde]
 *   a comanda da espera, se não sobrou nada no pedido, como fica o pedido da mesa, e a comanda que o
 *   lançamento abriu e ficou sem itens
 * @returns {string}
 */
export function textoDoQueSaiuDoPedido(tirados, { comanda, vazio = false, pedidoDaMesa, ficouAberta } = {}) {
  const deOnde = comanda ? `do pedido da ${rotuloNaFrase(comanda)}` : "do pedido";
  const sairam = porNome(tirados);
  const partes = [`${emLista(sairam.map(comQuantidade))} ${plural(sairam.length, "saiu", "saíram")} ${deOnde}${vazio ? ", e não sobrou nada nele" : ""}.`];
  if (pedidoDaMesa) partes.push(DO_PEDIDO_DA_MESA[pedidoDaMesa](tirados.some((t) => t.semInternet)));
  if (ficouAberta) partes.push(`A ${rotuloNaFrase(ficouAberta)} ficou aberta, sem itens: use no próximo pedido, ou peça ao caixa para cancelar.`);
  return partes.join(" ");
}
