// O pedido lançado numa comanda que outro aparelho já tinha fechado (rodada 348, TD121).
//
// O banco não recusa: gravar_itens_comanda devolve nulo quando não acha a comanda, e a mudança de mesa não acha linha
// nenhuma. Quem lia isso como gravado perdia o pedido calado, na hora e no reenvio da fila sem internet. Aqui ficam as
// contas puras: o que a gravação punha na comanda, o que disso já tinha entrado, e o que a tela de lançar diz. O aviso do
// que ficou guardado está em `avisoDoPedidoGuardado.js`.
import { ehLinha, numeroDoItem } from "@/features/comandas/regras/comandaItens";
import { rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";

/** O código do erro na hora de lançar, e o motivo da operação que ficou guardada na fila. */
export const COMANDA_FECHADA = "comanda_fechada";
/** A comanda está aberta, e é a mensalidade em atraso que a esconde do app. */
export const MENSALIDADE_ATRASADA = "mensalidade_atrasada";

/** A operação da fila guardada por isto: só uma pessoa a resolve, no aviso (`AvisoPedidosGuardados`). */
export const naoEntrou = (op) => op?.retida?.motivo === COMANDA_FECHADA;

/** O espelho do pedido do delivery nunca é comanda do salão: nada daqui vale para ele. */
export const ehDoDelivery = (id) => typeof id === "string" && id.startsWith("dlv_");

// ── O que a tela diz ──────────────────────────────────────────────

const EM_OUTRO_APARELHO = "foi fechada em outro aparelho, e";
const aComanda = (comanda) => (comanda ? `A ${rotuloNaFrase(comanda)}` : "A comanda");

/**
 * @param {string|null|undefined} comanda o número ou o nome, se este aparelho o sabe
 * @param {{ deItens?: boolean }} [mudanca] falso: era a mesa, o apelido ou o cliente
 */
export const textoDaComandaFechada = (comanda, { deItens = true } = {}) =>
  `${aComanda(comanda)} ${EM_OUTRO_APARELHO} ${deItens ? "este pedido não foi lançado" : "nada foi gravado nela"}. Abra a comanda de novo ou escolha outra.`;

/** Na Frente de Caixa o pedido continua no carrinho, e o Lançar pedido abre a comanda de novo. */
export const textoDoCarrinhoQueFicou = (comanda) =>
  `${aComanda(comanda)} ${EM_OUTRO_APARELHO} este pedido não foi lançado. Ele continua no carrinho: toque em “Lançar pedido” para abrir a comanda de novo com ele.`;

export const MENSALIDADE_AO_LANCAR =
  "O sistema está bloqueado pela mensalidade, e o pedido não foi lançado. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";
export const MENSALIDADE_AO_MUDAR_A_COMANDA =
  "O sistema está bloqueado pela mensalidade, e nada foi gravado. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";
export const NAO_GRAVOU_AGORA = "O sistema não gravou na comanda agora. Tente de novo.";

// ── O que a gravação punha ────────────────────────────────────────

const itensDaOp = (op) => (op?.tipo === "update" ? op.changes?.items : op?.tipo === "update_itens" ? op.items : null);
const milesimos = (n) => Math.round(n * 1000) / 1000;
/** Quantas unidades a linha tem. A quantidade que não dá para ler conta um, como a venda a grava. */
export const quantos = (linha) => {
  const n = numeroDoItem(linha.qty, 1);
  return Number.isFinite(n) ? n : 1;
};
export const ativas = (items) => (Array.isArray(items) ? items : []).filter((i) => ehLinha(i) && !i.cancelado);

/**
 * As linhas que a operação acrescentava: as novas, e as unidades a mais de uma linha que já estava na comanda (a
 * transferência da Frente de Caixa soma na linha igual).
 *
 * @param {object} op `update_itens`, ou o `update` com a lista inteira das versões antigas do app
 * @returns {{ sabe: boolean, postas: Array<{ linha: object, tinha: number, qtd: number }> }} `sabe` falso: a operação
 *   não diz o que a tela conhecia, e não dá para separar com certeza o que era novo
 */
export function oQueAOperacaoPunha(op) {
  const lista = ativas(itensDaOp(op));
  const tudo = { sabe: false, postas: lista.map((linha) => ({ linha, tinha: 0, qtd: quantos(linha) })) };
  if (!Array.isArray(op.baseUids)) return tudo;

  const base = Array.isArray(op.base) ? ativas(op.base) : null;
  const tinhaDe = new Map((base ?? []).filter(({ uid }) => uid).map((l) => [l.uid, quantos(l)]));
  // A linha antiga, sem uid, ganha um ao ser gravada: ela não é nova.
  const semUid = (base ?? []).filter(({ uid }) => !uid);
  const quantosTinha = (linha) => {
    if (tinhaDe.has(linha.uid)) return tinhaDe.get(linha.uid);
    // Conhecida, sem se saber quantas eram: nada a mais que dê para provar.
    if (op.baseUids.includes(linha.uid)) return Infinity;
    const antiga = semUid.findIndex((l) => l.name === linha.name && l.price === linha.price);
    return antiga < 0 ? 0 : quantos(semUid.splice(antiga, 1)[0]);
  };
  const postas = lista.flatMap((linha) => {
    const tinha = quantosTinha(linha);
    const qtd = milesimos(quantos(linha) - tinha);
    return qtd > 0 ? [{ linha, tinha, qtd }] : [];
  });
  return base === null && postas.length === 0 ? tudo : { sabe: base !== null, postas };
}

// ── O que disso já tinha destino ──────────────────────────────────

/** O que este aparelho fez na mesma comanda depois desta operação, e ainda está na fila. */
const depoisDela = (op, ops) => {
  const onde = ops.findIndex(({ uid }) => uid === op.uid);
  return onde < 0 ? [] : ops.slice(onde + 1).filter((o) => o.__tenant === op.__tenant && o.id === op.id);
};

/** Quantas unidades da linha este aparelho deixou na comanda, depois do que fez em seguida. */
const quantasFicaram = (linha, depois) => depois.reduce((ficaram, o) => {
  // Cobrada aqui, com a linha na conta: ela foi paga. A guardada sem as linhas levava a comanda inteira.
  if (o.tipo === "delete") return !Array.isArray(o.linhas) || ativas(o.linhas).some(({ uid }) => uid === linha.uid) ? 0 : ficaram;
  if (!Array.isArray(o.baseUids) || !o.baseUids.includes(linha.uid)) return ficaram;
  // Quem a conhecia e mandou a lista sem ela a levou para outra comanda.
  return quantos(ativas(itensDaOp(o)).find(({ uid }) => uid === linha.uid) ?? { qty: 0 });
}, quantos(linha));

/** Quantas unidades da linha a cópia da comanda tem, ativas ou canceladas (o pedaço cancelado tem uid próprio). */
const quantasNaCopia = (uid, { items }) => (Array.isArray(items) ? items : [])
  .filter((i) => ehLinha(i) && (i.uid === uid || i.canceladoDe === uid)).reduce((soma, i) => soma + quantos(i), 0);
/** A linha saiu desta comanda por transferência, ou com uma conta paga (itens_transferidos, migration 20270521). */
const saiuDaCopia = (uid, { itens_transferidos: levadas }) => Array.isArray(levadas) && levadas.some((t) => t?.uid === uid);

/**
 * O que a operação punha e não está em lugar nenhum. A gravação pode ter chegado ao banco com a resposta perdida, e a
 * comanda ter sido paga depois: aí o pedido entrou, e não falta nada.
 *
 * Da linha nova, o uid diz com certeza. As unidades a mais de uma linha que já estava lá não têm marca: se a cópia tem
 * tantas quantas esta operação deixaria, elas podem ser dela ou de outro aparelho, e quem decide é a pessoa.
 *
 * @param {object} op a operação que o banco não teve onde pôr
 * @param {object[]} ops a fila inteira, na ordem
 * @param {object[]} copias as cópias da comanda no arquivo, `{ items, itens_transferidos }`
 * @returns {{ faltam: object[], naoSabe: boolean }} as linhas como iriam para outra comanda. O uid de cada uma é
 *   sempre o mesmo para a mesma operação: é ele que não deixa o pedido entrar duas vezes
 */
export function oQueFaltou(op, ops, copias) {
  const { sabe, postas } = oQueAOperacaoPunha(op);
  const depois = depoisDela(op, ops);
  let naoSabe = !sabe;
  const faltam = postas.flatMap(({ linha, tinha, qtd }, n) => {
    const { uid } = linha;
    const nova = tinha === 0;
    if (nova && uid && copias.some((copia) => quantasNaCopia(uid, copia) > 0 || saiuDaCopia(uid, copia))) return [];
    const falta = milesimos(Math.min(qtd, quantasFicaram(linha, depois) - tinha));
    if (falta <= 0) return [];
    if (!nova && copias.some((copia) => quantasNaCopia(uid, copia) >= tinha + qtd)) naoSabe = true;
    return [{ ...linha, qty: falta, uid: nova && uid ? uid : `${uid ?? n}+${op.uid}` }];
  });
  return { faltam, naoSabe: faltam.length > 0 && naoSabe };
}

/**
 * Sem o que a Frente de Caixa já levou para outra comanda. Ela transfere com uid novo e sem deixar marca, e a comanda
 * que ficou vazia vai para o arquivo sem os itens: o que não muda é o instante do lançamento.
 *
 * As comandas em que este aparelho ainda vai mexer ficam de fora: na transferência feita aqui sem internet, a de onde
 * o item sai ainda o mostra no banco, e tomá-lo por entregue o perderia.
 *
 * @param {object[]} faltam
 * @param {object[]} outras comandas com algum item lançado no mesmo instante, `{ id, items }`
 */
export function semOQueFoiParaOutra(faltam, outras, op, ops) {
  const porMexer = new Set(ops.slice(ops.findIndex(({ uid }) => uid === op.uid) + 1).map(({ id }) => id));
  const itens = outras.filter(({ id }) => id !== op.id && !porMexer.has(id)).flatMap(({ items }) => (Array.isArray(items) ? items : []).filter(ehLinha));
  return faltam.filter((linha) => !linha.launched_at || !itens.some((i) => (
    i.launched_at === linha.launched_at && i.id === linha.id && i.name === linha.name)));
}
