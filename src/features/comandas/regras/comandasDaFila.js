import { ehLinha, marcasDaLinha, totalItensAtivos } from "@/features/comandas/regras/comandaItens";
import { refazerGravacaoQueEsperou } from "@/features/comandas/regras/gravacaoQueEsperou";
import { ativas, naoEntrou, quantos } from "@/features/comandas/regras/pedidoQueNaoEntrou";

/** Por que a operação está parada na fila: o banco só a aceita de quem é do caixa (rodada 342). */
export const MOTIVO_ESPERA_O_CAIXA = "espera_o_caixa";

/** Parada sem aviso próprio, até um caixa, gerente ou administrador entrar no aparelho. */
export const esperaOCaixa = (op) => op?.retida?.motivo === MOTIVO_ESPERA_O_CAIXA;

/** Quantas vezes ela parou por isso: a contagem fica depois de ela ser solta. */
export const vezesQueEsperou = (op) => Number(op.guardadaPorMotivo?.[MOTIVO_ESPERA_O_CAIXA]) || 0;
/** Já solta, e ainda com a lista de horas atrás: antes de mandar, o reenvio a refaz sobre a comanda de agora. */
export const faltaRefazer = (op) => vezesQueEsperou(op) > (op.refeitaNaEspera ?? 0);

/**
 * As comandas que já saíram daqui com a fila por cima. A conta paga e a gravação que esperou o caixa valem por diferença, e
 * tirariam duas vezes se a mesma comanda voltasse para cá: a que a busca pelo número achou vai em seguida para a tela, e a da
 * cópia sem internet também.
 */
const comAFilaPorCima = new WeakSet();

/**
 * Os itens da cópia sem internet com uma gravação da fila. A que falta refazer só tira o que tirava, e a cópia pode ter sido
 * guardada já com ela: aí as linhas que ela levava inteiras não estão mais lá (sem uma dessas, o banco não a recusa ao garçom).
 */
function itensNaCopia({ items: naCopia }, op) {
  if (!Array.isArray(op.items)) return {};
  if (faltaRefazer(op)) {
    const levava = ({ uid }) => op.baseUids?.includes(uid) && !op.items.some((i) => i?.uid === uid);
    if (!ativas(naCopia).some(levava)) return {};
    const refeita = refazerGravacaoQueEsperou(op, naCopia);
    if (refeita) return { items: refeita.items, total: totalItensAtivos(refeita.items) };
  }
  return { items: op.items, ...(Number.isFinite(op.total) ? { total: op.total } : {}) };
}

/**
 * As comandas como o aparelho as deixou: a lista de partida (a cópia offline)
 * com as operações de comanda que ainda esperam a internet aplicadas por cima,
 * na ordem em que aconteceram.
 *
 * Rodada 196 (C10 da varredura de 2026-12-17): recarregar a tela sem internet
 * mostrava só a cópia, então sumia o que tinha sido feito offline e comanda
 * cobrada voltava aberta. Cada tipo repete o que `ComandasProvider` fez na
 * tela no momento em que a operação foi para a fila:
 *   - `insert`: a comanda entra no topo. Se a lista já tem a comanda, a lista
 *     fica, porque ela foi gravada depois de a comanda nascer e é mais nova;
 *   - `update`: as mudanças vão por cima da comanda;
 *   - `update_itens`: os itens que a tela mostrava, o total (quando guardado)
 *     e o resto da mudança;
 *   - `delete`: a comanda sai.
 * Mudança em comanda que não está na lista não a cria de volta.
 *
 * Só entra operação carimbada com o estabelecimento informado. A de outro
 * estabelecimento, a sem carimbo e qualquer uma quando o estabelecimento não é
 * conhecido ficam de fora (mesma regra do reenvio da fila, ADR-013 seção 3).
 * Não altera a lista nem as comandas recebidas.
 *
 * A que espera o caixa também fica de fora (rodada 342, ajuste 3): ela passa horas na fila, e a cópia é mais nova.
 * Por cima, a exclusão da conta paga esconderia a comanda do cliente seguinte, e a lista velha, os itens dele.
 * Enquanto espera, o aparelho mostra sem internet o mesmo que mostrava com ela. Nem a que ficou guardada porque a
 * comanda já tinha fechado (rodada 348): o pedido não está nela, e quem o mostra é o aviso.
 *
 * @param {object[]} comandas
 * @param {object[]} ops operações da fila offline
 * @param {string|null|undefined} tenantId
 * @returns {object[]}
 */
export function aplicarFilaNasComandas(comandas, ops, tenantId) {
  let lista = Array.isArray(comandas) ? [...comandas] : [];
  if (!tenantId || !Array.isArray(ops)) return lista;

  const mudar = (id, mudanca) => {
    lista = lista.map((c) => (c?.id === id ? { ...c, ...mudanca(c) } : c));
  };

  for (const op of ops) {
    if (!op || op.__tenant !== tenantId || esperaOCaixa(op) || naoEntrou(op)) continue;
    if (op.tipo === "insert") {
      const nova = op.payload;
      if (!nova?.id || lista.some((c) => c?.id === nova.id)) continue;
      lista = [{ ...nova }, ...lista];
    } else if (op.tipo === "update") {
      mudar(op.id, () => op.changes ?? {});
    } else if (op.tipo === "update_itens") {
      mudar(op.id, (c) => ({ ...(op.resto ?? {}), ...itensNaCopia(c, op) }));
    } else if (op.tipo === "delete") {
      lista = lista.filter((c) => c?.id !== op.id);
    }
  }
  for (const c of lista) if (!comandas?.includes(c)) comAFilaPorCima.add(c);
  return lista;
}

const DE_ITENS = ["insert", "update_itens"];
const idDaComanda = (op) => (op.tipo === "insert" ? op.payload?.id : op.id);
/** A operação deste estabelecimento que ainda vai subir com este login. */
const aindaVai = (tenantId) => (op) => Boolean(op) && op.__tenant === tenantId && !op.retida && !op.subiu;

/**
 * O que este aparelho fez nestas comandas e ainda vai subir, na ordem: a comanda aberta aqui, os itens lançados e a
 * mudança de mesa ou de nome. A exclusão não entra: ela espera a venda, e o banco só tira o que ela conhecia. Nem a
 * operação parada, que não sobe com este login, nem a que já subiu (`subiu`) e só sai da fila no fim da passada.
 *
 * @param {object[]} ops operações da fila offline
 * @param {string[]} ids
 * @param {string|null|undefined} tenantId
 * @returns {object[]}
 */
export function porSubirDaComanda(ops, ids, tenantId) {
  if (!tenantId || !Array.isArray(ops)) return [];
  return ops.filter(aindaVai(tenantId)).filter((op) => [...DE_ITENS, "update"].includes(op.tipo) && ids.includes(idDaComanda(op)));
}

/** Se há pedido lançado, ou comanda aberta, por subir: é o que uma transferência apagaria (rodada 342, ajuste 3). */
export const temPedidoPorSubir = (ops, ids, tenantId) => porSubirDaComanda(ops, ids, tenantId).some(({ tipo }) => DE_ITENS.includes(tipo));

/** O que a pessoa muda numa comanda sem mexer nos itens. */
const DA_COMANDA = ["mesa", "apelido", "note", "cliente_id", "cliente_nome"];
const soDaComanda = (mudancas) => Object.fromEntries(Object.entries(mudancas ?? {}).filter(([campo]) => DA_COMANDA.includes(campo)));

/**
 * A lista do banco com o que uma gravação da fila vai fazer nela, pela conta da gravar_itens_comanda: a linha que a gravação
 * mudou fica como ela a manda, a que ela tirou sai, a nova entra, e o resto é o do banco. A quantidade é a que ela manda, e não
 * uma diferença: por isso dá no mesmo com a gravação já feita, que é o que acontece quando a resposta se perde.
 *
 * A cancelada com a senha fica, e a linha que outro aparelho cancelou em parte também: o banco não troca essa pela da lista
 * velha. A linha antiga, sem uid, é a que a gravação levou com um. E a que ela mudou vai como este aparelho a conhecia: se o
 * celular pôs mais unidades nela nesse meio tempo, é pela falta da marca dele (`transferencias`) que o banco soma a diferença.
 */
function comAGravacao(noBanco, { items, baseUids = [], base }) {
  const havia = new Map(ativas(base).map((l) => [l.uid, quantos(l)]));
  const canceladaSemEla = (uid) => noBanco.some((c) => c?.cancelado && c.canceladoDe === uid && !baseUids.includes(c.uid));
  const ficam = noBanco.flatMap((linha) => {
    if (!ehLinha(linha)) return [linha];
    const { uid } = linha;
    if (!uid) return [];
    if (linha.cancelado || !baseUids.includes(uid)) return [linha];
    const mandada = ativas(items).find((i) => i.uid === uid);
    if (!mandada) return [];
    return havia.has(uid) && havia.get(uid) !== quantos(mandada) && !canceladaSemEla(uid) ? [mandada] : [linha];
  });
  return [...ficam, ...items.filter((i) => ehLinha(i) && i.uid && !baseUids.includes(i.uid) && !ficam.some((l) => l?.uid === i.uid))];
}

/**
 * A exclusão de uma conta paga aqui, e não a que apaga a comanda que uma transferência esvaziou, que não leva item nenhum. A
 * guardada por uma versão antiga do app não diz o que leva, e apaga a comanda inteira.
 */
const daContaPaga = (op) => op.tipo === "delete" && (!Array.isArray(op.linhas) || ativas(op.linhas).length > 0);
const contasPorSubir = (ops, id, tenantId) => (!tenantId || !Array.isArray(ops) ? [] : ops.filter(aindaVai(tenantId)).filter((op) => op.id === id && daContaPaga(op)));
/** Se a conta desta comanda foi paga aqui e ainda não subiu: o banco ainda tem nela o que já foi pago. */
export const temContaPorSubir = (ops, id, tenantId) => contasPorSubir(ops, id, tenantId).length > 0;

/**
 * Se esta mudança troca o cliente vinculado a uma comanda com a conta paga por subir. Ao sair, a conta leva do banco o cliente de
 * quem pagou, e levaria o novo junto: ele vai depois dela. A conta parada à espera do caixa não segura nada, como nas outras.
 *
 * @param {object} mudancas
 * @param {object[]} ops operações da fila offline
 * @param {string} id
 * @param {string|null|undefined} tenantId
 */
export const clienteEsperaAConta = (mudancas, ops, id, tenantId) => ["cliente_id", "cliente_nome"].some((campo) => campo in (mudancas ?? {}))
  && temContaPorSubir(ops, id, tenantId);

const emMilesimos = (qty) => Math.round(qty * 1000) / 1000;

/** As unidades que uma conta paga leva, por linha. A antiga, sem uid, é conhecida pelo nome e pelo preço, e pode ter ganhado um. */
function oQueAContaLeva(linhas) {
  const antiga = ({ name, price }) => JSON.stringify([name, price]);
  const uids = new Set(linhas.map((l) => l?.uid).filter(Boolean));
  const qual = (i, quem) => `${quem}${i.cancelado ? " cancelada" : ""}`;
  const pagas = new Map();
  for (const l of linhas.filter(ehLinha)) pagas.set(qual(l, l.uid || antiga(l)), (pagas.get(qual(l, l.uid || antiga(l))) ?? 0) + quantos(l));
  return { pagas, daLinha: (i) => qual(i, uids.has(i.uid) ? i.uid : antiga(i)) };
}

/**
 * O que fica na comanda quando a conta paga sair dela, pela conta da excluir_comanda_conferida: de cada linha, as unidades que
 * passam das que este aparelho conhecia.
 *
 * A que fica em parte leva a marca da conta, o uid da exclusão, como o banco a põe. A gravar_itens_comanda desconta da lista que
 * chega toda conta cuja marca a linha não traz: sem ela, as unidades que ninguém pagou sumiam. E a que já vem do banco com a
 * marca está sem a conta: ela subiu, e a resposta se perdeu.
 */
function semOQueFoiPago(items, { linhas, uid }) {
  if (!Array.isArray(linhas)) return [];
  const { pagas, daLinha } = oQueAContaLeva(linhas);
  return items.flatMap((i) => {
    if (!ehLinha(i) || marcasDaLinha(i).includes(uid)) return [i];
    const qual = daLinha(i);
    const levou = Math.min(quantos(i), pagas.get(qual) ?? 0);
    if (levou <= 0) return [i];
    pagas.set(qual, pagas.get(qual) - levou);
    const qty = emMilesimos(quantos(i) - levou);
    return qty > 0 ? [{ ...i, qty, transferencias: [...marcasDaLinha(i), uid] }] : [];
  });
}

/**
 * As linhas que vão para o banco, como se a conta paga que ainda não saiu dele não tivesse acontecido: sem a marca dela, e com as
 * unidades que ela vai tirar. É o que acontece quando um garçom entra no aparelho: a conta para à espera do caixa, e o que foi
 * lançado depois dela sobe antes. Gravada antes da hora, a marca faria o banco tomar por nova a lista que outro aparelho leu nesse
 * meio tempo, e o que já foi pago voltaria para a comanda. E sem as unidades o banco tirava a conta de uma quantidade que já
 * vinha sem ela: o que foi transferido para a linha sumia.
 *
 * @param {object[]} items
 * @param {object[]} ops operações da fila offline
 * @param {string} id
 */
export function semAMarcaDaConta(items, ops, id) {
  const contas = ops.filter((op) => op?.tipo === "delete" && op.id === id && !op.subiu && Array.isArray(op.linhas));
  if (contas.length === 0 || !Array.isArray(items)) return items;
  return items.map((i) => {
    const delas = ehLinha(i) ? contas.filter(({ uid }) => marcasDaLinha(i).includes(uid)) : [];
    if (delas.length === 0) return i;
    const levaram = delas.reduce((soma, { linhas }) => { const { pagas, daLinha } = oQueAContaLeva(linhas); return soma + (pagas.get(daLinha(i)) ?? 0); }, 0);
    return { ...i, qty: emMilesimos(quantos(i) + levaram), transferencias: marcasDaLinha(i).filter((m) => !delas.some(({ uid }) => uid === m)) };
  });
}

const unidades = (items) => ativas(items).reduce((soma, i) => soma + quantos(i), 0);

/** Os itens do banco com uma operação da fila, como o reenvio a mandaria agora. */
function comAOperacao(noBanco, op) {
  if (op.tipo === "delete") return semOQueFoiPago(noBanco, op);
  return (faltaRefazer(op) ? refazerGravacaoQueEsperou(op, noBanco)?.items : null) ?? comAGravacao(noBanco, op);
}

/**
 * As comandas como a tela as mostra: a linha que o banco mandou, com o que este aparelho ainda não mandou por cima, as linhas
 * lançadas aqui, o que uma transferência tira ou soma, a mesa e o nome. Tudo que põe uma linha do banco na tela passa por
 * aqui: sem isto o pedido sumia até a fila subir, ou o item transferido voltava, e o lançamento seguinte gravava isso no banco
 * (rodada 348). Ao contrário de `aplicarFilaNasComandas`, aqui o banco é o mais novo: a linha em que o aparelho não mexeu é a
 * dele. O que já foi pago aqui sai dela, na ordem do que foi feito, e o que entrou depois da conta fica para ser cobrado.
 *
 * @param {object[]} comandas
 * @param {object[]} ops operações da fila offline
 * @param {string|null|undefined} tenantId
 * @returns {object[]} a comanda sem nada por subir volta como veio
 */
export const comOQueFaltaSubir = (comandas, ops, tenantId) => comandas.map((comanda) => {
  if (comAFilaPorCima.has(comanda)) return comanda;
  const delas = new Set([...porSubirDaComanda(ops, [comanda.id], tenantId), ...contasPorSubir(ops, comanda.id, tenantId)]);
  if (delas.size === 0) return comanda;
  const pronta = ops.filter((op) => delas.has(op)).reduce((atual, op) => {
    const { tipo, items, changes, resto } = op;
    const mudada = { ...atual, ...soDaComanda(tipo === "update" ? changes : resto) };
    if (tipo !== "delete" && (tipo !== "update_itens" || !Array.isArray(items))) return mudada;
    const antes = Array.isArray(atual.items) ? atual.items : [];
    const juntos = comAOperacao(antes, op);
    // Quem pagou foi embora, e leva os dados dele: o CPF na nota e o fiado do cliente seguinte iriam para ele.
    const semOCliente = tipo === "delete" && unidades(juntos) < unidades(antes) ? { cliente_id: null, cliente_nome: null } : {};
    return { ...mudada, ...semOCliente, items: juntos, total: totalItensAtivos(juntos) };
  }, comanda);
  comAFilaPorCima.add(pronta);
  return pronta;
});

/**
 * As mesmas, sem a que já foi paga aqui e em que não entrou mais nada. Ela saiu da tela quando foi cobrada, e continua aberta no
 * banco até a exclusão subir: posta de volta, a conta seria cobrada outra vez, do cliente seguinte.
 *
 * @returns {object[]}
 */
export const comoATelaMostra = (comandas, ops, tenantId) => comOQueFaltaSubir(comandas, ops, tenantId)
  .filter(({ id, items }) => ativas(items).length > 0 || !temContaPorSubir(ops, id, tenantId));
