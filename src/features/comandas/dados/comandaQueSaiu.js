// A gravação que não achou a comanda (rodada 348, TD121): ela já saiu das abertas, e o banco não diz isso com um erro.
// Aqui se confere o que aconteceu, para a tela dizer a verdade na hora e para a fila sem internet não jogar o pedido
// fora. Só lê; o que muda na fila é o carimbo da própria operação.

import { supabase } from "@/lib/supabase";
import { assinaturaAtivaNoBanco } from "@/features/assinatura/dados/assinatura";
import {
  COMANDA_FECHADA, MENSALIDADE_ATRASADA, MENSALIDADE_AO_LANCAR, MENSALIDADE_AO_MUDAR_A_COMANDA, NAO_GRAVOU_AGORA,
  ehDoDelivery, oQueAOperacaoPunha, oQueFaltou, textoDaComandaFechada,
} from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { deQuemE } from "@/features/comandas/regras/deQuemEAComanda";
import { mesaDepoisDaOperacao } from "@/features/comandas/regras/mesaDaComanda";
import { desfazerNaOrigem, oQueHouveDepois, ondeFicaram, semElesNoDestino } from "@/features/comandas/regras/transferenciaNaFila";
import { COLUNAS_COMANDA, buscarComandaAbertaPorNumero } from "@/features/comandas/dados/comandaPorNumero";
import { filaOffline } from "@/lib/offline/filaApp";
import { isErroDeRede } from "@/lib/offline/rede";
import { reportarFalha } from "@/lib/observabilidade";
import { tokenLocalDoEstabelecimento } from "@/utils/session";

const UM_DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Por que a gravação de agora não achou a comanda. O nulo do banco também vem com a mensalidade em atraso, que esconde a
 * comanda aberta: a tela não pode dizer que ela fechou.
 *
 * O número pode já ser de outra comanda, talvez de outro cliente, e esta tela ainda não saber. Mandar "abrir de novo"
 * levaria o pedido para a conta dele: a frase diz de quem ela é, e a comanda vai em `aberta` (ajuste 1 da revisão).
 *
 * @param {string} id
 * @param {{ comanda?: string|null, deItens?: boolean, continuar?: () => boolean }} o que estava sendo gravado.
 *   `continuar`: quem pediu ainda está aqui, com o login dele. O de outro estabelecimento leria a comanda dele
 * @returns {Promise<{ code?: string, message: string, aberta?: object }>} o erro, com a frase da tela; ou a falha de
 *   rede, como veio
 */
export async function porQueNaoGravou(id, { comanda = null, deItens = true, continuar = () => true } = {}) {
  const [{ data: emDia, error: semResposta }, { data: abertas, error }, outra] = await Promise.all([
    assinaturaAtivaNoBanco(),
    supabase.from("pending").select("id").eq("id", id),
    comanda ? buscarComandaAbertaPorNumero(comanda) : { data: null, error: null },
  ]);
  if (isErroDeRede(semResposta)) return semResposta;
  if (error) return error;
  if (isErroDeRede(outra.error)) return outra.error;
  if (emDia === false) return { code: MENSALIDADE_ATRASADA, message: deItens ? MENSALIDADE_AO_LANCAR : MENSALIDADE_AO_MUDAR_A_COMANDA };
  if (abertas?.length > 0) return { code: "nao_gravou", message: NAO_GRAVOU_AGORA };
  const aberta = continuar() ? outra.data : null;
  return { code: COMANDA_FECHADA, message: textoDaComandaFechada(comanda, { deItens, quem: aberta && deQuemE(aberta) }), ...(aberta ? { aberta } : {}) };
}

/**
 * De quem é o número agora, antes de pôr um pedido nele: a comanda aberta com ele, ou nenhuma. Com a mensalidade em atraso o
 * banco esconde as abertas, e isso volta como erro, com a frase da tela (ajuste 3 da revisão).
 *
 * @param {string} numero
 * @returns {Promise<{ aberta: object|null, error: object|null }>}
 */
export async function lerQuemEstaCom(numero) {
  try {
    const [{ data: emDia, error: semResposta }, { data, error }] = await Promise.all([assinaturaAtivaNoBanco(), buscarComandaAbertaPorNumero(numero)]);
    if (isErroDeRede(semResposta)) return { aberta: null, error: semResposta };
    if (error) return { aberta: null, error: isErroDeRede(error) ? error : { code: error.code ?? null, message: NAO_GRAVOU_AGORA } };
    if (emDia === false) return { aberta: null, error: { code: MENSALIDADE_ATRASADA, message: MENSALIDADE_AO_LANCAR } };
    return { aberta: data ?? null, error: null };
  } catch (error) {
    return { aberta: null, error: isErroDeRede(error) ? error : { code: null, message: NAO_GRAVOU_AGORA } };
  }
}

/**
 * Onde a comanda está agora: aberta, ou as cópias que ela deixou no arquivo. São mais de uma quando a conta paga levou
 * só o que conhecia (o id ganha um sufixo, migrations 20270209 e 20270521).
 *
 * @param {string} id
 * @param {string} [colunas] o que ler da aberta
 * @returns {Promise<{ aberta: object|null, copias: object[], error: object|null }>}
 */
export async function lerRastroDaComanda(id, colunas = "id,items") {
  const [abertas, arquivo] = await Promise.all([
    supabase.from("pending").select(colunas).eq("id", id),
    supabase.from("comandas_arquivadas")
      .select("id,comanda,mesa,arquivada_em,apelido:dados->>apelido,items:dados->items,itens_transferidos:dados->itens_transferidos")
      .like("id", `${id}%`),
  ]);
  const copias = (arquivo.data ?? []).filter((c) => c.id === id || c.id.startsWith(`${id}:`));
  return { aberta: abertas.data?.[0] ?? null, copias, error: abertas.error ?? arquivo.error ?? null };
}

/** As comandas, abertas ou do arquivo, com algum item lançado nestes instantes. */
async function comandasDosInstantes(instantes, desde) {
  const respostas = await Promise.all(instantes.flatMap((launched_at) => [
    supabase.from("pending").select("id,items").contains("items", JSON.stringify([{ launched_at }])),
    supabase.from("comandas_arquivadas").select("id,arquivada_em,items:dados->items").contains("dados", { items: [{ launched_at }] }).gte("arquivada_em", desde),
  ]));
  return { data: respostas.flatMap(({ data }) => data ?? []), error: respostas.find(({ error }) => error)?.error ?? null };
}

const querSaberDaSaida = new Set();
/**
 * Avisa quando a fila descobre que uma comanda já não estava aberta. O aparelho que ficou sem internet não recebeu o
 * aviso do tempo real, e a mostraria aberta, com o pedido dentro.
 *
 * @param {(aviso: { id: string, tenant: string|null }) => void} fn `tenant`: o da operação na fila
 * @returns {() => void} para de avisar
 */
export function aoSaberQueSaiu(fn) {
  querSaberDaSaida.add(fn);
  return () => { querSaberDaSaida.delete(fn); };
}

const querSaberDoQueVoltou = new Set();
/**
 * Avisa quando uma transferência feita aqui sem internet é desfeita na fila: os itens não saem mais da comanda de onde
 * sairiam, e a tela a mostrava sem eles (ajuste 3 da revisão).
 *
 * @param {(aviso: { id: string, comanda: object, voltam: object[], tenant: string|null }) => void} fn `comanda`: como
 *   está no banco. `voltam`: `{ uid, qty, linha }` de cada uma
 * @returns {() => void} para de avisar
 */
export function aoVoltarParaAOrigem(fn) {
  querSaberDoQueVoltou.add(fn);
  return () => { querSaberDoQueVoltou.delete(fn); };
}

const querSaberDoQueNaoEntrou = new Set();
/**
 * Avisa quando o banco não aceita, numa comanda que continua aberta, os itens de uma transferência feita aqui sem internet: a
 * tela a mostrava com eles (terceiro ajuste da revisão).
 *
 * @param {(aviso: { id: string, itens: object[] }) => void} fn `id`: a comanda que os recusou. `itens`: os
 *   da marca da transferência
 * @returns {() => void} para de avisar
 */
export function aoNaoEntrarNoDestino(fn) {
  querSaberDoQueNaoEntrou.add(fn);
  return () => { querSaberDoQueNaoEntrou.delete(fn); };
}

/** A operação fica na fila, sem carimbo, para a próxima passada. */
export const esperar = (message) => ({ error: { code: null, message, manterNaFila: true } });
const OUTRO_LOGIN = "o login deste navegador mudou";

/**
 * A operação da fila que não achou a comanda: o que o reenvio faz com ela. Antes de alarmar, confere se o pedido já
 * tinha entrado (a resposta se perdeu, e a comanda foi paga depois). Se entrou, ou se não havia nada a pôr, ela está
 * cumprida. Se não, fica guardada com o que faltou, até uma pessoa resolver no aviso.
 *
 * Na dúvida, nem uma coisa nem outra: sem internet, com a mensalidade em atraso ou com outro login neste navegador, a
 * operação continua na fila.
 *
 * @param {object} op
 * @returns {Promise<{ error: object|null }>} a resposta que `drenarFila` conhece
 */
export async function semAComanda(op) {
  if (ehDoDelivery(op.id)) return { error: null };
  const [{ data: emDia, error: semResposta }, rastro] = await Promise.all([assinaturaAtivaNoBanco(), lerRastroDaComanda(op.id)]);
  if (isErroDeRede(semResposta)) return { error: semResposta };
  if (rastro.error) return isErroDeRede(rastro.error) ? { error: rastro.error } : esperar("não deu para conferir a comanda");
  // O login guardado agora é de outro estabelecimento: ele não enxerga a comanda, aberta ou não.
  if (!tokenLocalDoEstabelecimento(op.__tenant)) return esperar(OUTRO_LOGIN);
  if (emDia === false) return { error: { pararNaMensalidade: true, message: "mensalidade em atraso" } };
  if (rastro.aberta) return esperar("a comanda está aberta");

  const ops = filaOffline.listar();
  const { transferencia } = op;
  let faltou = oQueFaltou(op, ops, rastro.copias);
  const instantes = [...new Set(faltou.faltam.map((l) => l.launched_at).filter(Boolean))];
  if (instantes.length > 0) {
    const quando = Date.parse(op.enfileiradaEm);
    const outras = await comandasDosInstantes(instantes, new Date((Number.isFinite(quando) ? quando : Date.now()) - UM_DIA_MS).toISOString());
    if (outras.error) return isErroDeRede(outras.error) ? { error: outras.error } : esperar("não deu para conferir as outras comandas");
    // Esta leitura também: o outro login não acharia o pedido que está lá, e ele viraria um aviso falso para sempre.
    if (!tokenLocalDoEstabelecimento(op.__tenant)) return esperar(OUTRO_LOGIN);
    // Os itens de uma transferência estavam na origem: achá-los nela não diz nada sobre o destino.
    const daOrigem = ({ id }) => transferencia && (id === transferencia.de.id || id.startsWith(`${transferencia.de.id}:`));
    faltou = oQueFaltou(op, ops, rastro.copias, outras.data.filter((c) => !daOrigem(c)));
  }
  const { faltam: linhas, naoSabe } = faltou;

  for (const fn of querSaberDaSaida) fn({ id: op.id, tenant: op.__tenant });
  if (linhas.length === 0) return { error: null };
  let daTransferencia = {};
  if (transferencia) {
    const { origem, error } = await lerAOrigem(op);
    if (error) return { error };
    const { onde, faltam } = naoSaemDaOrigem(op, linhas, origem);
    daTransferencia = { ondeEstao: onde, ...(faltam ? { linhas: faltam } : {}) };
  }
  const [copia] = [...rastro.copias].sort((a, b) => String(b.arquivada_em).localeCompare(String(a.arquivada_em)));
  return guardar(op, {
    linhas, naoSabe, comanda: op.comanda ?? copia?.comanda ?? null, mesa: op.mesa ?? copia?.mesa ?? null,
    apelido: op.apelido ?? copia?.apelido ?? null, fechadaEm: copia?.arquivada_em ?? null, ...daTransferencia,
  });
}

/** A comanda de onde uma transferência tira os itens, como está no banco; ou por que a operação espera a próxima passada. */
async function lerAOrigem({ transferencia, __tenant }) {
  const origem = await lerRastroDaComanda(transferencia.de.id, COLUNAS_COMANDA);
  if (origem.error) return isErroDeRede(origem.error) ? { error: origem.error } : esperar("não deu para conferir a comanda de origem");
  return tokenLocalDoEstabelecimento(__tenant) ? { origem } : esperar(OUTRO_LOGIN);
}

/**
 * A operação fica na fila com o que não entrou, até uma pessoa resolver no aviso. A mesa e o nome são os de agora: o aviso os
 * mostra, e a comanda que ele abrir de novo nasce com eles.
 */
function guardar(op, naoEntrou) {
  const ops = filaOffline.listar();
  const deAgora = (comanda) => ({ ...comanda, ...mesaDepoisDaOperacao(comanda, op, ops) });
  const { transferencia: t } = op;
  filaOffline.atualizarPorUid(op.uid, {
    retida: { motivo: COMANDA_FECHADA, codigo: null, em: new Date().toISOString() },
    naoEntrou: { ...naoEntrou, ...mesaDepoisDaOperacao({ ...naoEntrou, id: op.id }, op, ops) },
    ...(t ? { transferencia: { ...t, de: deAgora(t.de), para: deAgora(t.para) } } : {}),
  });
  return { error: { code: null, message: "a comanda já não estava aberta", guardarNaFila: true, motivoGuardada: COMANDA_FECHADA } };
}

/**
 * O destino de uma transferência não recebeu os itens: o que os tiraria da origem sai da fila, e eles continuam na conta
 * onde estavam, como acontece com internet.
 *
 * @returns {{ onde: string, faltam?: object[] }} onde eles estão (`ondeFicaram`), ou "fora": o que os tirava já subiu, e
 *   eles não estão em conta nenhuma
 */
function naoSaemDaOrigem(op, linhas, origem) {
  const desfeita = desfazerNaOrigem(op, filaOffline.listar(), linhas);
  if (!desfeita) return { onde: "fora" };
  const { id } = op.transferencia.de;
  filaOffline.atualizarVarios(desfeita.mudar);
  filaOffline.removerPorUid(desfeita.tirar);
  if (origem.aberta) for (const fn of querSaberDoQueVoltou) fn({ id, comanda: origem.aberta, voltam: desfeita.voltam, tenant: op.__tenant });
  else for (const fn of querSaberDaSaida) fn({ id, tenant: op.__tenant });
  return ondeFicaram(desfeita.voltam, origem);
}

/**
 * O banco recusou de vez os itens no destino, por outro motivo. O que os tiraria da origem sai da fila, senão eles não
 * estariam em conta nenhuma, e esta fica guardada com o cartão: a pessoa viu a transferência acontecer, e os itens voltaram
 * para a comanda. O suporte é avisado aqui, uma vez, e não pelo reenvio: quem mandou a fila pode ter sido um lançamento na
 * origem (segundo ajuste da revisão).
 *
 * @param {object} op a gravação do destino
 * @param {{ error: object }} recusa a resposta do banco
 * @returns {Promise<{ error: object }>} a resposta que `drenarFila` conhece
 */
export async function destinoRecusou(op, { error: recusa }) {
  const { origem, error } = await lerAOrigem(op);
  if (error) return { error };
  const { itens, para } = op.transferencia;
  const depois = oQueHouveDepois(op, filaOffline.listar());
  const { onde, faltam } = naoSaemDaOrigem(op, itens.map(({ naDestino, qty }) => ({ uid: naDestino, qty })), origem);
  filaOffline.atualizarVarios(semElesNoDestino(op, filaOffline.listar()));
  for (const fn of querSaberDoQueNaoEntrou) fn({ id: op.id, itens });
  reportarFalha(recusa, { acao: "destinoRecusou", op: op.tipo, tabela: "pending" });
  return guardar(op, {
    linhas: faltam ?? oQueAOperacaoPunha(op).postas.map(({ linha, qtd }) => ({ ...linha, qty: qtd })), naoSabe: false,
    comanda: op.comanda ?? null, mesa: op.mesa ?? null, apelido: op.apelido ?? null, fechadaEm: null, ondeEstao: onde,
    // A que os itens iam receber, e não a comanda em que uma pessoa os pôs depois, pelo cartão.
    recusada: op.id === para.id, ...depois,
  });
}

/**
 * O papel do pedido que foi para a fila não saiu, porque o estabelecimento não imprime ao lançar ou o item não vai para a
 * cozinha. Quem o marcou como mandado foi o lançamento, antes de tentar: se a comanda já tiver fechado, o aviso diria
 * que a cozinha recebeu um pedido que ela nunca viu (ajuste 1 da revisão).
 *
 * @param {string} id a comanda
 * @param {string} launchedAt o instante do lançamento
 */
export function oPapelNaoSaiu(id, launchedAt) {
  for (const op of filaOffline.listar()) {
    if (op.tipo === "update_itens" && op.id === id && op.noPapel && op.items?.some((i) => i?.launched_at === launchedAt)) {
      filaOffline.atualizarPorUid(op.uid, { noPapel: false });
    }
  }
}
