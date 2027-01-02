// O pedido lançado numa comanda que outro aparelho já tinha fechado (rodada 348, TD121).
//
// O banco não recusa: gravar_itens_comanda devolve nulo quando não acha a comanda, e a mudança de mesa não acha linha
// nenhuma. Quem lia isso como gravado perdia o pedido calado, na hora e no reenvio da fila sem internet. Aqui ficam as
// contas puras: o que a gravação punha na comanda, o que disso já tinha entrado, e o que a tela de lançar diz. O aviso do
// que ficou guardado está em `avisoDoPedidoGuardado.js`.
import { ehLinha, numeroDoItem } from "@/features/comandas/regras/comandaItens";
import { podeJuntarNaTransferencia } from "@/features/comandas/regras/juntarNaTransferencia";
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

const EM_OUTRO_APARELHO = "foi fechada em outro aparelho";
const aComanda = (comanda) => (comanda ? `A ${rotuloNaFrase(comanda)}` : "A comanda");
/** O número já é de outra comanda, talvez de outro cliente: quem lê precisa saber de quem ela é (ajuste 1 da revisão). */
const jaReaberta = (comanda, quem) => `${aComanda(comanda)} ${EM_OUTRO_APARELHO} e já está aberta de novo: ${quem}.`;

/**
 * @param {string|null|undefined} comanda o número ou o nome, se este aparelho o sabe
 * @param {{ deItens?: boolean, quem?: string|null }} [mudanca] `deItens` falso: era a mesa, o apelido ou o cliente. O
 *   celular grava o nome que faltava antes do pedido, então a frase serve também para quem estava lançando.
 *   `quem`: de quem é a comanda que está aberta agora com o mesmo número (`deQuemE`), se há uma
 */
export const textoDaComandaFechada = (comanda, { deItens = true, quem = null } = {}) => {
  if (!quem) return `${aComanda(comanda)} ${EM_OUTRO_APARELHO}, e ${deItens ? "este pedido não foi lançado" : "nada foi gravado nela"}. Abra a comanda de novo ou escolha outra.`;
  return `${jaReaberta(comanda, quem)} ${deItens
    ? "Este pedido não foi lançado. Se é dela, lance de novo. Se não, escolha outra comanda."
    : "Nada foi gravado. Se é nela mesmo, tente de novo. Se não, escolha outra comanda."}`;
};

/**
 * Na Frente de Caixa o pedido continua no carrinho, e o Lançar pedido abre a comanda de novo, ou o põe na que está aberta.
 * `nadaTransferido`: a pessoa estava transferindo os itens dela.
 */
export const textoDoCarrinhoQueFicou = (comanda, quem = null, { nadaTransferido = false } = {}) => `${nadaTransferido ? "Nada foi transferido. " : ""}${quem
  ? `${jaReaberta(comanda, quem)} Este pedido não foi lançado e continua no carrinho. Se é dela, toque em “Lançar pedido” para pôr nela. Se não, toque em “Lançar em outra comanda”, e ele vai junto.`
  : `${aComanda(comanda)} ${EM_OUTRO_APARELHO}, e este pedido não foi lançado. Ele continua no carrinho: toque em “Lançar pedido” para abrir a comanda de novo com ele.`}`;

/** A Frente de Caixa ainda não pode lançar, e a frase diz por quê: nada foi gravado, e o pedido continua no carrinho. */
export const AINDA_NAO_DA = "ainda_nao_da";
export const emUsoAoLancar = (comanda, quem) =>
  ({ code: AINDA_NAO_DA, message: `${aComanda(comanda)} está em uso por ${quem}, e o pedido não foi lançado. Ele continua no carrinho: espere liberar e toque de novo.` });
export const semSaberDeQuemEAoLancar = (comanda) =>
  ({ code: AINDA_NAO_DA, message: `Sem internet, não dá para saber de quem é a ${rotuloNaFrase(comanda)} agora. O pedido continua no carrinho: toque de novo quando a internet voltar, ou em “Lançar em outra comanda”.` });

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

/** O que este aparelho fez depois desta operação, e ainda está na fila. */
const seguintes = (op, ops) => {
  const onde = ops.findIndex(({ uid }) => uid === op.uid);
  return onde < 0 ? [] : ops.slice(onde + 1).filter((o) => o.__tenant === op.__tenant);
};

/** Quantas unidades da linha este aparelho deixou na comanda, depois do que fez em seguida nela. */
const quantasFicaram = (linha, depois) => depois.reduce((ficaram, o) => {
  // Cobrada aqui, com a linha na conta: ela foi paga. A guardada sem as linhas levava a comanda inteira.
  if (o.tipo === "delete") return !Array.isArray(o.linhas) || ativas(o.linhas).some(({ uid }) => uid === linha.uid) ? 0 : ficaram;
  if (!Array.isArray(o.baseUids) || !o.baseUids.includes(linha.uid)) return ficaram;
  // Quem a conhecia e mandou a lista sem ela a levou para outra comanda.
  return quantos(ativas(itensDaOp(o)).find(({ uid }) => uid === linha.uid) ?? { qty: 0 });
}, quantos(linha));

/** Quantas unidades da linha a cópia da comanda tem, ativas ou canceladas (o pedaço cancelado tem uid próprio). */
export const quantasNaCopia = (uid, { items }) => (Array.isArray(items) ? items : [])
  .filter((i) => ehLinha(i) && (i.uid === uid || i.canceladoDe === uid)).reduce((soma, i) => soma + quantos(i), 0);
/** A linha saiu desta comanda por transferência, ou com uma conta paga (itens_transferidos, migration 20270521). */
export const saiuDaCopia = (uid, { itens_transferidos: levadas }) => Array.isArray(levadas) && levadas.some((t) => t?.uid === uid);

/**
 * O que este aparelho ainda vai fazer tira a linha da comanda em que ela foi achada, ou baixa a quantidade dela? É o caso
 * da transferência feita aqui sem internet: a comanda de onde o item sai ainda o mostra no banco. A lista que não
 * conhece a linha não mexe nela: o banco mescla. A das versões antigas do app não diz o que conhecia, e grava por cima.
 */
const vaiMexerNela = (o, linha) => {
  const lista = itensDaOp(o);
  if (!Array.isArray(lista)) return false;
  if (Array.isArray(o.baseUids) && linha.uid && !o.baseUids.includes(linha.uid)) return false;
  return quantos(lista.find((i) => ehLinha(i) && i.uid === linha.uid) ?? { qty: 0 }) < quantos(linha);
};

/**
 * Procura uma linha nas outras comandas. A Frente de Caixa transfere com uid novo e sem deixar marca, e a comanda que
 * ficou vazia vai para o arquivo sem os itens: o que não muda é o instante do lançamento, e o resto da linha.
 *
 * Na cópia do arquivo este aparelho não mexe mais: o que está nela foi pago ali, ou cancelado (ajuste 3 da revisão).
 *
 * @param {object[]} outras comandas com algum item lançado no mesmo instante, `{ id, items, arquivada_em }`, abertas ou
 *   do arquivo
 * @returns {(linha: object, quer: number) => number} quantas unidades dela estão lá, até `quer`; as contadas para uma
 *   linha não contam para a seguinte
 */
function procurarEm(outras, op, ops) {
  const depois = seguintes(op, ops);
  // A mesma comanda pode ter vindo de duas leituras, uma por instante.
  const la = [...new Map(outras.map((c) => [c.id, c])).values()].filter(({ id }) => id !== op.id)
    .flatMap(({ id, items, arquivada_em: arquivada }) => (Array.isArray(items) ? items : [])
      .filter((i) => ehLinha(i) && (arquivada || !depois.some((o) => o.id === id && vaiMexerNela(o, i))))
      .map((i) => ({ i, sobra: quantos(i) })));
  return (linha, quer) => la
    .filter(({ i }) => linha.launched_at && i.launched_at === linha.launched_at && podeJuntarNaTransferencia(i, linha))
    .reduce((achou, dela) => {
      const daqui = Math.min(dela.sobra, quer - achou);
      dela.sobra = milesimos(dela.sobra - daqui);
      return milesimos(achou + daqui);
    }, 0);
}

/**
 * O que a operação punha e não está em lugar nenhum. A gravação pode ter chegado ao banco com a resposta perdida, e a
 * comanda ter sido paga depois: aí o pedido entrou, e não falta nada.
 *
 * Da linha nova, o uid na cópia diz com certeza. Em outra comanda, quem diz é o instante do lançamento, unidade por
 * unidade: das duas Picanhas lançadas, a que foi para a Comanda 6 não prova que a outra chegou a algum lugar (ajuste 1
 * da revisão). E só prova a do pedido lançado nesta operação. A linha que uma transferência trouxe já tinha irmãs na
 * comanda de onde saiu, com o mesmo instante, e a que o aviso lançou de novo pode ter uma na comanda para onde foi
 * (`jaLancados`, ajuste 2).
 *
 * As unidades a mais de uma linha que já estava lá não têm marca: se a cópia tem tantas quantas esta operação deixaria,
 * elas podem ser dela ou de outro aparelho. Nesses casos quem decide é a pessoa.
 *
 * @param {object} op a operação que o banco não teve onde pôr
 * @param {object[]} ops a fila inteira, na ordem
 * @param {object[]} copias as cópias da comanda no arquivo, `{ items, itens_transferidos }`
 * @param {object[]} [outras] outras comandas com algum item lançado no mesmo instante, `{ id, items, arquivada_em }`
 * @returns {{ faltam: object[], naoSabe: boolean }} as linhas como iriam para outra comanda. O uid de cada uma é
 *   sempre o mesmo para a mesma operação: é ele que não deixa o pedido entrar duas vezes
 */
export function oQueFaltou(op, ops, copias, outras = []) {
  const { sabe, postas } = oQueAOperacaoPunha(op);
  const depois = seguintes(op, ops).filter(({ id }) => id === op.id);
  const quantasEmOutras = procurarEm(outras, op, ops);
  // As versões antigas do app não dizem se os itens já tinham sido lançados antes.
  const lancadaAqui = op.jaLancados === false;
  let naoSabe = !sabe;
  const faltam = postas.flatMap(({ linha, tinha, qtd }, n) => {
    const { uid } = linha;
    const nova = tinha === 0;
    if (nova && uid && copias.some((copia) => quantasNaCopia(uid, copia) > 0 || saiuDaCopia(uid, copia))) return [];
    const deixaria = tinha + qtd;
    const ficaram = quantasFicaram(linha, depois) - tinha;
    const emOutras = quantasEmOutras(linha, deixaria);
    const prova = nova && lancadaAqui;
    const falta = milesimos(Math.min(prova ? qtd - emOutras : qtd, ficaram));
    if (falta <= 0) return [];
    // Achar mais do que este aparelho levou é sinal de que ela tinha entrado: só não se sabe onde está o resto.
    if (prova ? emOutras > Math.max(0, qtd - ficaram) : emOutras >= deixaria) naoSabe = true;
    if (!nova && copias.some((copia) => quantasNaCopia(uid, copia) >= deixaria)) naoSabe = true;
    return [{ ...linha, qty: falta, uid: nova && uid ? uid : `${uid ?? n}+${op.uid}` }];
  });
  return { faltam, naoSabe: faltam.length > 0 && naoSabe };
}
