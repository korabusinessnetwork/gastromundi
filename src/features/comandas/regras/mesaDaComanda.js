import { itensNaoCancelados } from "./comandaItens";
import { porSubirDaComanda } from "./comandasDaFila";
import { comObservacao } from "./observacaoDoItem";
import { fmtComanda, rotuloNaFrase } from "./rotuloComanda";
import { mesmaMesa, rotuloDaMesa } from "@/features/qrNaMesa/regras/enderecoDaMesa";

// ── A mesa e o apelido da comanda (rodada 347) ──
// Decisão do dono de 2026-12-30: o garçom muda a mesa da comanda pelo celular, sem senha. A mesa mora só na comanda:
// a cozinha, o mapa, o papel e a conta a leem dela, então mudar ali muda em todo lugar.

/** O mesmo da Frente de Caixa (ModalEscolherMesa). O banco não limita. */
export const LETRAS_DA_MESA = 40;

/**
 * O que foi escrito na mesa ou no apelido, pronto para a comanda. A limpeza é a da observação do item: o que se cola
 * de outro aplicativo pode trazer código de controle, que na impressora vira comando, e o invisível que embaralha as letras.
 */
export const limparMesa = (texto) => (comObservacao({}, texto).obs?.[0] ?? "").slice(0, LETRAS_DA_MESA).trim();

/**
 * O que a pessoa mudou, e só isso: `{ mesa }`, `{ apelido }` ou os dois. Nulo quando nada mudou ou a mesa ficou vazia.
 * Só o que mudou vai para o banco, para não levar de volta o que outra pessoa trocou nesse meio tempo.
 *
 * @param {{ mesa?: string|null, apelido?: string|null }} antes a comanda de quando a pessoa começou a escrever
 * @param {{ mesa: string, apelido: string }} escrito
 */
export function mudancaDaMesa(antes, escrito) {
  const mesa = limparMesa(escrito.mesa);
  const apelido = limparMesa(escrito.apelido);
  if (!mesa) return null;
  const mudou = {
    ...(mesa !== limparMesa(antes.mesa) ? { mesa } : {}),
    ...(apelido !== limparMesa(antes.apelido) ? { apelido } : {}),
  };
  return Object.keys(mudou).length > 0 ? mudou : null;
}

/** "Mesa 5 · João", ou o que a comanda tiver dos dois. */
export const mesaEApelido = ({ mesa, apelido }) => [mesa ? rotuloDaMesa(mesa) : "", apelido].filter(Boolean).join(" · ");

/** Se a mesa é mesmo outra: alguém pode ter posto a mesma com a janela aberta. */
const mesaDiferente = (comanda, { mesa }) => Boolean(mesa) && mesa !== limparMesa(comanda.mesa);

/**
 * O que a tela diz depois de gravar. O papel que saiu antes não muda, e quem leva o prato lê a mesa nele: a frase só vem
 * quando pode ter saído papel com outra mesa.
 *
 * @param {object} comanda como estava antes de mudar
 */
export function textoDaMesaMudada(comanda, mudou, { semInternet = false } = {}) {
  const qual = rotuloNaFrase(comanda.comanda);
  const frases = [];
  if ("mesa" in mudou) frases.push(`A ${qual} agora está na ${rotuloDaMesa(mudou.mesa)}.`);
  else frases.push(mudou.apelido ? `O apelido da ${qual} agora é “${mudou.apelido}”.` : `A ${qual} ficou sem apelido.`);
  if (semInternet) frases.push("Sem internet, os outros aparelhos só veem quando ela voltar.");
  if (mesaDiferente(comanda, mudou) && comanda.mesa && itensNaoCancelados(comanda.items).length > 0) {
    frases.push(`Se já saiu papel na cozinha, ele continua com a ${rotuloDaMesa(comanda.mesa)}.`);
  }
  return frases.join(" ");
}

/** O que vai para o histórico de ações, ou nulo quando a mesa não mudou. O apelido é nome de cliente, e fica fora. */
export function registroDaMesa(comanda, { mesa }) {
  if (!mesaDiferente(comanda, { mesa })) return null;
  const antes = comanda.mesa || null;
  const caminho = antes ? `mudou da ${rotuloDaMesa(antes)} para a` : "foi para a";
  return { msg: `${fmtComanda(comanda.comanda)} ${caminho} ${rotuloDaMesa(mesa)}`, comanda: comanda.comanda, mesa_antes: antes, mesa };
}

/**
 * A mesa e o apelido que vão com um lançamento. A comanda que já os tem fica com os dela: quem os troca é o Mudar mesa,
 * e a folha de lançar mostra os da comanda no lugar do campo.
 *
 * @param {object|undefined} comanda a aberta com o número digitado, se há
 */
export const mesaDoLancamento = (comanda, { mesa, apelido }) => ({ mesa: comanda?.mesa || mesa.trim(), apelido: comanda?.apelido || apelido.trim() });

/**
 * A mesa e o apelido que vão com um pedido em espera. O que é da comanda vai à parte, em `daComanda`, e só serve para a que a
 * espera vier a abrir. Até ela ser enviada, alguém pode apagar o apelido, ou a comanda ser paga e reaberta para outro cliente,
 * e o que era dela não pode preencher a de agora. O id vai junto: é por ele que o envio sabe se a aberta com o número ainda é
 * esta (`mudouDeMao`).
 *
 * @param {object|undefined} comanda a aberta com o número digitado, se há
 */
export const mesaDaEspera = (comanda, { mesa, apelido }) => ({
  mesa: comanda?.mesa ? "" : mesa.trim(),
  apelido: comanda?.apelido ? "" : apelido.trim(),
  ...oQueEDela(comanda),
});

/** @param {object|null|undefined} comanda a aberta @returns {{ daComanda?: { id?: string, mesa: string, apelido: string } }} */
export const oQueEDela = (comanda) => (comanda?.id || comanda?.mesa || comanda?.apelido
  ? { daComanda: { ...(comanda.id ? { id: comanda.id } : {}), mesa: comanda.mesa || "", apelido: comanda.apelido || "" } } : {});

/**
 * O pedido foi para uma comanda que outro aparelho abriu, e que já tinha outra mesa: a digitada não vale, e a tela diz
 * qual ficou. Vazio quando a mesa é a mesma, ou não foi digitada.
 */
export const textoDaMesaQueJaTinha = (comanda, digitada) => (digitada.trim() && comanda.mesa && !mesmaMesa(comanda.mesa, digitada)
  ? `A ${rotuloNaFrase(comanda.comanda)} já estava na ${rotuloDaMesa(comanda.mesa)}, e a ${rotuloDaMesa(digitada.trim())} não valeu.` : "");

/**
 * A mesa e o apelido de uma comanda depois de uma operação da fila: o que a pessoa mudou em seguida, e ainda esperava subir,
 * vale por cima do que a operação guardou. A comanda que fechou não recebe a mudança, mas é na mesa nova que o cliente está
 * (terceiro ajuste da revisão da rodada 348).
 *
 * @param {{ id: string, mesa?: string|null, apelido?: string|null }} comanda como a operação a conhecia
 * @param {object} op
 * @param {object[]} ops a fila, na ordem
 * @returns {{ mesa: string|null, apelido: string|null }}
 */
export const mesaDepoisDaOperacao = ({ id, mesa = null, apelido = null }, op, ops) => ops
  .slice(ops.findIndex(({ uid }) => uid === op.uid) + 1)
  .filter((o) => o.tipo === "update" && o.id === id && o.__tenant === op.__tenant)
  .reduce((atual, { changes }) => ({ mesa: changes?.mesa ?? atual.mesa, apelido: changes?.apelido ?? atual.apelido }), { mesa, apelido });

/** Onde cada operação da fila guarda a mesa. */
const ONDE_NA_FILA = { insert: "payload", update: "changes", update_itens: "resto" };

/**
 * O que a fila deste aparelho ainda vai mandar desta comanda, com o que mudou agora no lugar do que era. Sem isto, a
 * mudança feita sem internet, que sobe depois desta, traria a mesa velha de volta; e a comanda que nasceu sem internet
 * subiria com ela, porque o banco ainda não a tinha para mudar.
 *
 * @param {object[]} ops operações da fila offline
 * @returns {Map<string, object>} uid da operação e os campos dela, para `filaOffline.atualizarVarios`
 */
export function mesaNovaNaFila(ops, id, tenantId, mudou) {
  return new Map(porSubirDaComanda(ops, [id], tenantId).flatMap((op) => {
    const onde = ONDE_NA_FILA[op.tipo];
    const antes = op[onde] ?? {};
    const vale = Object.entries(mudou).filter(([campo]) => op.tipo === "insert" || campo in antes);
    return vale.length > 0 ? [[op.uid, { [onde]: { ...antes, ...Object.fromEntries(vale) } }]] : [];
  }));
}
