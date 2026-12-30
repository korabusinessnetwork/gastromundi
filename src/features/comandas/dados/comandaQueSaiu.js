// A gravação que não achou a comanda (rodada 348, TD121): ela já saiu das abertas, e o banco não diz isso com um erro.
// Aqui se confere o que aconteceu, para a tela dizer a verdade na hora e para a fila sem internet não jogar o pedido
// fora. Só lê; o que muda na fila é o carimbo da própria operação.

import { supabase } from "@/lib/supabase";
import { assinaturaAtivaNoBanco } from "@/features/assinatura/dados/assinatura";
import {
  COMANDA_FECHADA, MENSALIDADE_ATRASADA, MENSALIDADE_AO_LANCAR, MENSALIDADE_AO_MUDAR_A_COMANDA, NAO_GRAVOU_AGORA,
  ehDoDelivery, oQueFaltou, textoDaComandaFechada,
} from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { deQuemE } from "@/features/comandas/regras/deQuemEAComanda";
import { buscarComandaAbertaPorNumero } from "@/features/comandas/dados/comandaPorNumero";
import { filaOffline } from "@/lib/offline/filaApp";
import { isErroDeRede } from "@/lib/offline/rede";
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
 * Onde a comanda está agora: aberta, ou as cópias que ela deixou no arquivo. São mais de uma quando a conta paga levou
 * só o que conhecia (o id ganha um sufixo, migrations 20270209 e 20270521).
 *
 * @returns {Promise<{ aberta: object|null, copias: object[], error: object|null }>}
 */
export async function lerRastroDaComanda(id) {
  const [abertas, arquivo] = await Promise.all([
    supabase.from("pending").select("id,items").eq("id", id),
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
    supabase.from("comandas_arquivadas").select("id,items:dados->items").contains("dados", { items: [{ launched_at }] }).gte("arquivada_em", desde),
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

const esperar = (message) => ({ error: { code: null, message, manterNaFila: true } });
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
  let faltou = oQueFaltou(op, ops, rastro.copias);
  const instantes = [...new Set(faltou.faltam.map((l) => l.launched_at).filter(Boolean))];
  if (instantes.length > 0) {
    const quando = Date.parse(op.enfileiradaEm);
    const outras = await comandasDosInstantes(instantes, new Date((Number.isFinite(quando) ? quando : Date.now()) - UM_DIA_MS).toISOString());
    if (outras.error) return isErroDeRede(outras.error) ? { error: outras.error } : esperar("não deu para conferir as outras comandas");
    // Esta leitura também: o outro login não acharia o pedido que está lá, e ele viraria um aviso falso para sempre.
    if (!tokenLocalDoEstabelecimento(op.__tenant)) return esperar(OUTRO_LOGIN);
    faltou = oQueFaltou(op, ops, rastro.copias, outras.data);
  }
  const { faltam: linhas, naoSabe } = faltou;

  for (const fn of querSaberDaSaida) fn({ id: op.id, tenant: op.__tenant });
  if (linhas.length === 0) return { error: null };
  const [copia] = [...rastro.copias].sort((a, b) => String(b.arquivada_em).localeCompare(String(a.arquivada_em)));
  filaOffline.atualizarPorUid(op.uid, {
    retida: { motivo: COMANDA_FECHADA, codigo: null, em: new Date().toISOString() },
    naoEntrou: {
      linhas, naoSabe, comanda: op.comanda ?? copia?.comanda ?? null, mesa: op.mesa ?? copia?.mesa ?? null,
      apelido: op.apelido ?? copia?.apelido ?? null, fechadaEm: copia?.arquivada_em ?? null,
    },
  });
  return { error: { code: null, message: "a comanda já não estava aberta", guardarNaFila: true, motivoGuardada: COMANDA_FECHADA } };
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
