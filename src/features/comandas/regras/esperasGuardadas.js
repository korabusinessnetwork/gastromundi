// ── Pedidos em espera guardados no aparelho (rodada 281, TD069) ─────
// O pedido em espera do celular vivia só na memória da tela e sumia ao
// recarregar, sair, fechar o navegador, tocar em "Verificar de novo" ou no
// botão de sem internet. Agora ele vai para o aparelho a cada mudança. Estas
// funções puras decidem o que vai (só o necessário), o que volta (só o que é
// válido e não venceu) e o que a tela diz. Quem lê e grava é
// `@/features/comandas/dados/esperasGuardadas`.
//
// Rodada 314: o carrinho do celular (o pedido sendo montado, antes da comanda)
// também fica guardado, com a mesma validade e o mesmo item. A conferência do
// item e a validade saem daqui (`itensParaGuardar`, `itensDoGuardado`,
// `foraDaValidade`) para `carrinhoGuardado.js`, sem cópia.
//
// Rodada 315 (TD102): a espera levada à página do Wi-Fi do caixa guarda a marca
// `levadaAoCaixa`, como o carrinho, até ser enviada ou tirada da lista. O que volta é
// conferido com o cardápio de agora na tela (`pedidoConferido.js`), e não aqui.

import { oQueEDela } from "@/features/comandas/regras/mesaDaComanda";
import { comOQueEstaEscrito } from "@/features/comandas/regras/observacaoDoItem";
import { rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";

/**
 * Por quanto tempo a espera guardada volta, contado da última mudança nela.
 * Espera é para mandar em minutos, no meio do movimento. Duas horas cobrem o
 * recarregar, a bateria que acabou, o navegador fechado e a internet que caiu e
 * voltou; depois disso a mesa provavelmente já pediu de novo ou foi embora, e o
 * número da comanda pode ser de outro cliente (specs/espera-guardada-no-aparelho.md).
 */
export const HORAS_DE_VALIDADE = 2;
export const VALIDADE_DA_ESPERA_MS = HORAS_DE_VALIDADE * 60 * 60 * 1000;

/** O que do item a comanda, a cozinha e a conta usam. O resto do produto fica no catálogo. */
const CAMPOS_DO_ITEM = ["id", "name", "price", "qty", "category", "produzivel", "combo", "obs"];

const ehObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const textoOuVazio = (v) => (typeof v === "string" ? v : "");
const plural = (n, um, varios) => (n === 1 ? um : varios);

/**
 * Marca a hora da última mudança na espera de uma comanda. As outras ficam
 * como estão (mesmo objeto).
 *
 * @param {object[]} lista
 * @param {string} comanda
 * @param {number} agora ms
 * @returns {object[]}
 */
export const carimbarEspera = (lista, comanda, agora) =>
  (Array.isArray(lista) ? lista : []).map((e) => (e?.comanda === comanda ? { ...e, guardadaEm: agora } : e));

/**
 * A mesma espera na mesma versão: mesma comanda e mesma hora da última mudança. É assim que
 * o envio e o aparelho a reconhecem, e não pelo objeto: a marca de levada ao caixa, posta no
 * meio do envio, troca o objeto e não a versão (ajuste da revisão da rodada 315).
 *
 * @param {{ comanda: string, guardadaEm?: number }} a
 * @param {{ comanda: string, guardadaEm?: number }} b
 * @returns {boolean}
 */
export const mesmaEspera = (a, b) => a?.comanda === b?.comanda && a?.guardadaEm === b?.guardadaEm;

// Com o campo da observação aberto (rodada 343), o que está escrito vai como observação: a página pode
// recarregar no meio da escrita.
function itemParaGuardar(daTela) {
  const item = comOQueEstaEscrito(daTela);
  const guardado = {};
  for (const campo of CAMPOS_DO_ITEM) if (item[campo] !== undefined) guardado[campo] = item[campo];
  return guardado;
}

/**
 * Se o item veio do pedido que o cliente mandou pela mesa (rodada 320). Ele leva
 * a marca `pedidoDaMesa`, e é ela, gravada na comanda, que tira o pedido da
 * lista: o item sem a marca iria para a comanda e o pedido continuaria na lista.
 *
 * @param {object} item
 * @returns {boolean}
 */
export const doPedidoDaMesa = (item) => Boolean(item?.pedidoDaMesa);

/**
 * Os itens como vão para o aparelho: de cada um, só o que a comanda usa. O que
 * não é item fica de fora. Vale para a espera e para o carrinho (rodada 314).
 *
 * O item do pedido da mesa também fica de fora (ajuste 1 da revisão da rodada
 * 314): a marca dele não vai para o aparelho, e o item que voltasse sem ela iria
 * duas vezes para a cozinha. O pedido continua na lista do banco, que é a fonte.
 *
 * @param {unknown} items
 * @returns {object[]}
 */
export const itensParaGuardar = (items) =>
  (Array.isArray(items) ? items : []).filter((i) => ehObjeto(i) && !doPedidoDaMesa(i)).map(itemParaGuardar);

/**
 * Se a hora guardada já passou da validade, para trás ou para a frente (o
 * relógio do aparelho mexido). Vale para a espera e para o carrinho.
 *
 * @param {number} guardadaEm ms
 * @param {number} agora ms
 * @returns {boolean}
 */
export function foraDaValidade(guardadaEm, agora) {
  const idade = agora - guardadaEm;
  return idade > VALIDADE_DA_ESPERA_MS || idade < -VALIDADE_DA_ESPERA_MS;
}

/**
 * As marcas da espera, só quando valem: a levada à página do Wi-Fi do caixa (rodada 315), e a de uma comanda que fechou em
 * outro aparelho, que espera a pessoa decidir (`esperaParada.js`, rodada 348).
 */
const marcasDaEspera = (espera) => ({
  ...(espera.levadaAoCaixa === true ? { levadaAoCaixa: true } : {}),
  ...(espera.comandaFechada === true ? { comandaFechada: true } : {}),
});

/** Qual era a comanda, e a mesa e o apelido dela, só o que houver (`mesaDaEspera`). */
function doQueEraDaComanda({ daComanda }) {
  if (!ehObjeto(daComanda)) return {};
  return oQueEDela({ id: textoOuVazio(daComanda.id), mesa: textoOuVazio(daComanda.mesa), apelido: textoOuVazio(daComanda.apelido) });
}

/**
 * O que vai para o aparelho: comanda, mesa, nome, a hora e, de cada item, só o
 * que a comanda usa. O aviso de erro da tela não vai: é da tentativa de envio
 * que já passou. A espera sem hora recebe a de agora. As marcas vão junto
 * (`marcasDaEspera`).
 *
 * @param {object[]} lista as esperas da tela
 * @param {number} agora ms
 * @returns {object[]}
 */
export function esperasParaGuardar(lista, agora) {
  return (Array.isArray(lista) ? lista : [])
    .filter((e) => ehObjeto(e) && typeof e.comanda === "string" && e.comanda.trim() && Array.isArray(e.items))
    .map((e) => ({
      comanda: e.comanda,
      mesa: textoOuVazio(e.mesa),
      apelido: textoOuVazio(e.apelido),
      guardadaEm: Number.isFinite(e.guardadaEm) ? e.guardadaEm : agora,
      items: itensParaGuardar(e.items),
      ...doQueEraDaComanda(e),
      ...marcasDaEspera(e),
    }));
}

const idValido = (id) => (typeof id === "number" && Number.isFinite(id)) || (typeof id === "string" && id !== "");
const obsValida = (obs) => typeof obs === "string" || (Array.isArray(obs) && obs.every((o) => typeof o === "string"));

/** Lista ausente, ou lista só de objetos que passam na conferência. */
const listaDe = (lista, valido) => lista === undefined || (Array.isArray(lista) && lista.every((x) => ehObjeto(x) && valido(x)));

/**
 * O combo do item como volta do aparelho (ajuste 1 da revisão): `undefined`
 * quando o item não tem, `false` quando está estragado. Escolha, produto e
 * subproduto do combo têm de ser objetos com código; a escolha null derrubava a
 * tela no primeiro "juntar itens" da mesma comanda (`mesmoItemDeVenda` lê
 * `produtoId` de cada uma). O combo estragado tira o item inteiro: o preço do
 * item conta as escolhas, e mandar para a cozinha o lanche sem a escolha certa
 * é pior do que pedir para lançar de novo.
 */
function comboDoGuardado(combo) {
  if (combo === undefined || combo === null) return undefined;
  if (!ehObjeto(combo)) return false;
  if (combo.comboId !== undefined && combo.comboId !== null && !idValido(combo.comboId)) return false;
  const inteiro = listaDe(combo.escolhas, (e) => idValido(e.produtoId))
    && listaDe(combo.produtos, (p) => idValido(p.id))
    && listaDe(combo.subprodutos, (s) => idValido(s.id));
  return inteiro ? combo : false;
}

/** O item como volta do aparelho, ou null se não dá para usar. */
function itemDoGuardado(item) {
  if (!ehObjeto(item) || !idValido(item.id)) return null;
  if (typeof item.name !== "string" || !item.name.trim()) return null;
  if (typeof item.price !== "number" || !Number.isFinite(item.price) || item.price < 0) return null;
  if (typeof item.qty !== "number" || !Number.isFinite(item.qty) || item.qty <= 0) return null;
  const combo = comboDoGuardado(item.combo);
  if (combo === false) return null;
  const volta = { id: item.id, name: item.name, price: item.price, qty: item.qty };
  if (typeof item.category === "string") volta.category = item.category;
  if (typeof item.produzivel === "boolean") volta.produzivel = item.produzivel;
  if (combo) volta.combo = combo;
  if (obsValida(item.obs)) volta.obs = item.obs;
  return volta;
}

/**
 * Os itens como voltam do aparelho: o que não dá para usar fica de fora. Nunca
 * lança. Vale para a espera e para o carrinho (rodada 314).
 *
 * @param {unknown[]} items
 * @returns {object[]}
 */
export const itensDoGuardado = (items) => (Array.isArray(items) ? items : []).map(itemDoGuardado).filter(Boolean);

/**
 * O que volta do aparelho. Nunca lança: o que não dá para usar fica de fora, e
 * o que está todo estragado volta como lista vazia. A espera de mais de
 * `HORAS_DE_VALIDADE` não volta e é contada em `vencidas`. A hora no futuro
 * além da validade (o relógio do aparelho foi mexido) também não volta.
 *
 * @param {unknown} lista
 * @param {number} agora ms
 * @returns {{ esperas: object[], vencidas: number }}
 */
export function esperasDoGuardado(lista, agora) {
  const esperas = [];
  let vencidas = 0;
  if (!Array.isArray(lista)) return { esperas, vencidas };
  for (const e of lista) {
    if (!ehObjeto(e) || typeof e.comanda !== "string" || !e.comanda.trim()) continue;
    if (!Number.isFinite(e.guardadaEm) || !Array.isArray(e.items)) continue;
    if (esperas.some((outra) => outra.comanda === e.comanda)) continue;
    if (foraDaValidade(e.guardadaEm, agora)) {
      vencidas++;
      continue;
    }
    const items = itensDoGuardado(e.items);
    if (items.length === 0) continue;
    esperas.push({ comanda: e.comanda, mesa: textoOuVazio(e.mesa), apelido: textoOuVazio(e.apelido), guardadaEm: e.guardadaEm, items, ...doQueEraDaComanda(e), ...marcasDaEspera(e) });
  }
  return { esperas, vencidas };
}

/**
 * O que fazer com as esperas levadas à página do Wi-Fi do caixa (rodada 315): conferir a
 * comanda antes de enviar, como o carrinho levado (rodada 314).
 */
function textoDasLevadas(levadas, voltaram) {
  const quem = levadas < voltaram ? `${levadas} deles` : plural(levadas, "Ele", "Eles");
  const foram = plural(levadas, "foi levado para a página do Wi-Fi do caixa e pode já ter sido lançado", "foram levados para a página do Wi-Fi do caixa e podem já ter sido lançados");
  let confira = "Confira cada comanda antes de enviar: o que já estiver nela, tire da lista.";
  if (levadas === 1) {
    confira = voltaram === 1
      ? "Confira a comanda antes de enviar: se ele já estiver nela, tire da lista."
      : "Confira a comanda dele antes de enviar: se já estiver nela, tire da lista.";
  }
  return `${quem} ${foram} por lá. ${confira}`;
}

/**
 * O aviso de quando as esperas guardadas voltam para a tela, ou null quando
 * não há nada a dizer.
 *
 * @param {{ voltaram: number, vencidas: number, levadas?: number } | null} volta `levadas`: quantas das que voltaram foram levadas à página do Wi-Fi do caixa
 * @returns {string|null}
 */
export function textoDasEsperasQueVoltaram(volta) {
  const voltaram = volta?.voltaram ?? 0;
  const vencidas = volta?.vencidas ?? 0;
  const levadas = volta?.levadas ?? 0;
  const partes = [];
  if (voltaram > 0) {
    partes.push(`${voltaram} ${plural(voltaram, "pedido em espera voltou", "pedidos em espera voltaram")}.`);
    partes.push(levadas > 0 ? textoDasLevadas(levadas, voltaram) : "Revise e envie.");
  }
  if (vencidas > 0) {
    partes.push(`${vencidas} ${plural(vencidas, "pedido em espera tinha", "pedidos em espera tinham")} mais de ${HORAS_DE_VALIDADE} horas e ${plural(vencidas, "foi descartado", "foram descartados")}.`);
  }
  return partes.length ? partes.join(" ") : null;
}

/**
 * A linha fixa da espera que pode já ter sido lançada pela página do Wi-Fi do caixa, ou
 * null (rodada 315). O aviso da volta some em segundos; a linha fica até a espera ser
 * enviada ou tirada da lista.
 *
 * @param {{ comanda: string, levadaAoCaixa?: true }} espera
 * @returns {string|null}
 */
export const avisoDaEsperaLevada = ({ comanda, levadaAoCaixa }) => (levadaAoCaixa === true
  ? `Este pedido pode já ter sido lançado pela página do Wi-Fi do caixa. Confira a ${rotuloNaFrase(comanda)} antes de enviar.`
  : null);

/**
 * A linha da folha de esperas que diz se elas estão guardadas no celular.
 *
 * @param {boolean} guardadas
 * @returns {string}
 */
export const textoDaListaGuardada = (guardadas) => (guardadas
  ? `Guardados neste celular por até ${HORAS_DE_VALIDADE} horas.`
  : "Não deu para guardar estes pedidos neste celular. Envie antes de sair ou recarregar.");

/**
 * O título da pergunta de sair com esperas. Com o pedido sendo montado (o
 * carrinho, rodada 314), ela diz também que há um, com ou sem espera.
 *
 * @param {number} qtd quantos pedidos em espera
 * @param {boolean} [carrinho] se há um pedido sendo montado
 * @returns {string}
 */
export function perguntaDeSair(qtd, carrinho = false) {
  if (qtd === 0 && carrinho) return "Sair com um pedido sendo montado?";
  const esperas = `${qtd} ${plural(qtd, "pedido em espera", "pedidos em espera")}`;
  return carrinho ? `Sair com ${esperas} e um sendo montado?` : `Sair com ${esperas}?`;
}

/**
 * O que as perguntas de sair dizem dos itens do pedido da mesa (rodada 320) no
 * carrinho: eles não vão para o aparelho (ajuste 1 da revisão da rodada 314), e
 * o pedido continua na lista (ajuste da revisão da rodada 314).
 */
export const PEDIDO_DA_MESA_FICA_NA_ABA =
  "Os itens do pedido da mesa não ficam guardados no celular e continuam na aba Comandas.";

/**
 * O que a pergunta de sair explica: que a espera ainda não foi para a cozinha
 * e, conforme o aparelho conseguiu ou não guardar, se ela fica ou se perde. O
 * pedido sendo montado conta junto (rodada 314): ele também não foi para a
 * cozinha e também fica guardado.
 *
 * Ajuste da revisão da rodada 314: os itens do pedido da mesa não ficam
 * guardados. `carrinho` é o pedido sendo montado que fica no aparelho (tem item
 * que não é do pedido da mesa), e `pedidoDaMesa` diz que há itens dele no
 * carrinho: a explicação acrescenta onde eles continuam, e só com eles não
 * promete guardar nada.
 *
 * @param {number} qtd quantos pedidos em espera
 * @param {boolean} guardadas se o celular guardou tudo (as esperas e o carrinho)
 * @param {boolean} [carrinho] se há um pedido sendo montado que fica no aparelho
 * @param {boolean} [pedidoDaMesa] se há itens do pedido da mesa no carrinho
 * @returns {string}
 */
export function explicacaoDeSair(qtd, guardadas, carrinho = false, pedidoDaMesa = false) {
  const ainda = qtd + (carrinho || pedidoDaMesa ? 1 : 0) === 1
    ? "Ele ainda não foi para a cozinha."
    : "Eles ainda não foram para a cozinha.";
  const mesa = pedidoDaMesa ? ` ${PEDIDO_DA_MESA_FICA_NA_ABA}` : "";
  const ficam = qtd + (carrinho ? 1 : 0);
  if (ficam === 0) return `${ainda}${mesa}`;
  const um = ficam === 1;
  // Sem conseguir gravar a lista inteira, as esperas que não mudaram continuam
  // no aparelho (ajuste 2 da revisão): a frase não afirma que todas se perdem.
  if (!guardadas) {
    return um
      ? `${ainda} Não deu para guardar neste celular: se você sair, ele pode se perder.${mesa}`
      : `${ainda} Não deu para guardar todos neste celular: se você sair, eles podem se perder.${mesa}`;
  }
  return `${ainda} ${um ? "Fica guardado" : "Ficam guardados"} neste celular só para você e ${um ? "volta" : "voltam"} quando você entrar de novo, por até ${HORAS_DE_VALIDADE} horas.${mesa}`;
}

/**
 * O aviso de quando os pedidos, revisados a partir da pergunta de sair, foram
 * todos enviados e o celular vai sair (ajuste 2 da revisão).
 *
 * @param {number} qtd
 * @returns {string}
 */
export const textoDeEnviadosAoSair = (qtd) =>
  `${qtd} ${plural(qtd, "pedido enviado", "pedidos enviados")}. Saindo do sistema.`;

/**
 * O aviso de quando os pedidos, revisados a partir da pergunta de sair, foram
 * para a fila do aparelho por falta de internet. A fila só sobe com alguém no
 * sistema, então o celular não sai, e o aviso diz onde o pedido está e o que
 * fazer (segundo ajuste da revisão). "ela" é a internet.
 *
 * @param {number} qtd quantos foram para a fila
 * @returns {string}
 */
export const textoDeGuardadosSemInternet = (qtd) => (qtd === 1
  ? "Sem internet, 1 pedido ficou guardado para enviar e vai para a cozinha quando ela voltar. Continue no sistema até lá."
  : `Sem internet, ${qtd} pedidos ficaram guardados para enviar e vão para a cozinha quando ela voltar. Continue no sistema até lá.`);
