// A transferência da Frente de Caixa feita sem internet (rodada 348, ajuste 3 da revisão). Na fila ela são gravações
// soltas: a que põe os itens no destino, a que os tira da origem, e a que apaga a origem vazia. Cada uma leva a marca
// `transferencia`, com a mesma `chave`, para o reenvio dar no mesmo que com internet: se o destino já fechou, nada sai
// da origem. Tirar item da conta é cancelamento, com senha.
import { ehLinha, totalItensAtivos } from "@/features/comandas/regras/comandaItens";
import { ativas, quantasNaCopia, quantos, saiuDaCopia } from "@/features/comandas/regras/pedidoQueNaoEntrou";

const milesimos = (n) => Math.round(n * 1000) / 1000;

/**
 * As marcas das três gravações de uma transferência.
 *
 * @param {{ chave: string, de: object, para: object, itens: Array<{ linha: object, qty: number, naDestino: string|null }> }}
 *   transferencia `de` e `para`: as comandas. `itens`: a linha de onde saíram, quantas, e o uid da que as recebeu
 */
export function marcasDaTransferencia({ chave, de, para, itens }) {
  const qual = ({ id, comanda, mesa, apelido }) => ({ id, comanda, mesa: mesa || null, apelido: apelido || null });
  const comum = { chave, de: qual(de), para: qual(para) };
  return { destino: { ...comum, papel: "destino", itens }, origem: { ...comum, papel: "origem" }, vazia: { ...comum, papel: "vazia" } };
}

const daMesma = (op) => (outra) => Boolean(op.transferencia) && outra.transferencia?.chave === op.transferencia.chave;
/** A gravação ainda não teve resposta. A que está guardada esperando uma pessoa já teve a dela. */
const semResposta = (o) => !o.subiu && !o.retida;
/** A conta paga aqui levou unidades destas linhas. A tela já as mostra sem elas, e o banco não. */
const levouDelas = (o, uids) => o.tipo === "delete" && Array.isArray(o.linhas) && Array.isArray(uids) && o.linhas.some((l) => l?.uid && uids.includes(l.uid));

/**
 * As gravações dos itens de uma comanda sobem na ordem em que foram feitas, com transferência ou sem: enquanto uma de antes não
 * teve resposta, as seguintes esperam por ela, e a conta cobrada depois também. Cada uma leva a lista inteira, contando com a de
 * antes. Na comanda que perde itens numa transferência, subir na frente os tiraria da conta antes de se saber se a outra os
 * recebeu. Na que recebe, o que já foi pago voltaria para a origem, ou o lançamento levaria para lá os itens que o banco ainda
 * pode recusar. E a que ficou para trás volta depois com as quantidades velhas, por cima das outras.
 *
 * Os passos de uma transferência também sobem na ordem, com as duas comandas dela. E a gravação que partiu do que uma conta paga
 * deixou numa linha vai depois da conta: na frente, a conta tiraria também as unidades que ninguém pagou.
 *
 * Só segura a do mesmo estabelecimento: a que não tem o carimbo dele nunca sobe com este login, e seguraria as outras para sempre.
 *
 * @param {object} op
 * @param {object[]} ops a fila, na ordem
 */
export const esperaOPassoAnterior = (op, ops) => {
  const aqui = ops.findIndex(({ uid }) => uid === op.uid);
  return ops.slice(0, Math.max(0, aqui)).some((o) => semResposta(o) && o.__tenant === op.__tenant
    && (daMesma(op)(o) || (o.id === op.id && (o.tipo === "update_itens" || levouDelas(o, op.baseUids)))));
};

/**
 * Se a lista de itens que a tela quer gravar numa comanda parte do que uma conta paga aqui, ainda na fila, deixou numa linha.
 *
 * @param {object[]} ops a fila
 * @param {string} id
 * @param {string|null|undefined} tenant
 * @param {string[]} uids as linhas que a tela conhecia
 */
export const partiuDaContaPaga = (ops, id, tenant, uids) => ops.some((o) => o.__tenant === tenant && o.id === id && semResposta(o) && levouDelas(o, uids));

/**
 * Se uma transferência feita aqui vai tirar itens desta comanda, ou pôr nela, e ainda não teve resposta: a tela já a mostra
 * sem eles, ou com eles, e o banco não.
 *
 * @param {object[]} ops a fila
 * @param {string} id
 * @param {string|null|undefined} tenant
 */
export const transferenciaSemResposta = (ops, id, tenant) => ops.some((o) => o.__tenant === tenant && o.id === id && semResposta(o)
  && ["origem", "destino"].includes(o.transferencia?.papel));

/**
 * As comandas destas, com as que recebem o que sai delas: mandar só a origem na frente tiraria os itens de uma conta
 * antes de se saber se a outra ainda está aberta.
 *
 * @param {object[]} ops a fila
 * @param {string[]} ids
 * @returns {string[]}
 */
export function comOsDestinos(ops, ids) {
  const todas = new Set(ids);
  let antes;
  do {
    antes = todas.size;
    for (const { transferencia: t } of ops) if (t?.papel === "origem" && todas.has(t.de.id)) todas.add(t.para.id);
  } while (todas.size > antes);
  return [...todas];
}

/**
 * O que este aparelho já tinha feito com os itens na comanda que o banco não deixou recebê-los: a conta dela foi cobrada aqui
 * com eles, ou eles seguiram para outra. Voltam para a origem do mesmo jeito, e só a pessoa sabe em qual conta valem.
 *
 * @param {object} op a gravação que os punha no destino
 * @param {object[]} ops a fila, na ordem
 * @returns {{ cobradaAqui?: true, levadosPara?: string }}
 */
export function oQueHouveDepois(op, ops) {
  const uids = op.transferencia.itens.map(({ naDestino }) => naDestino);
  const tem = (lista) => Array.isArray(lista) && lista.some((i) => uids.includes(i?.uid));
  const depois = ops.slice(ops.findIndex(({ uid }) => uid === op.uid) + 1).filter(({ id }) => id === op.id);
  if (depois.some((o) => o.tipo === "delete" && !o.transferencia && (!Array.isArray(o.linhas) || tem(o.linhas)))) return { cobradaAqui: true };
  const segue = depois.find((o) => o.transferencia?.papel === "origem" && (Array.isArray(o.base) ? o.base : []).some(({ uid, qty }) => (
    uids.includes(uid) && ativas(o.items).filter((i) => i.uid === uid).reduce((s, i) => s + quantos(i), 0) < quantos({ qty }))));
  return segue ? { levadosPara: segue.transferencia.para.comanda } : {};
}

/** A lista sem as unidades que uma transferência ia pôr nela, e o banco não aceitou. */
const semOQueNaoEntrou = (lista, itens) => itens.reduce((fica, { naDestino, qty }) => fica.flatMap((i) => {
  if (!naDestino || i?.uid !== naDestino || i.cancelado) return [i];
  const resta = milesimos(quantos(i) - qty);
  return resta > 0 ? [{ ...i, qty: resta }] : [];
}), lista);

/**
 * O que muda nas gravações feitas depois na comanda que não recebeu os itens: elas partiram dela já com eles, e o lançamento
 * seguinte os poria lá. Ficariam nas duas contas (terceiro ajuste da revisão).
 *
 * @returns {Map<string, object>} uid da operação e os campos dela, para `filaOffline.atualizarVarios`
 */
export function semElesNoDestino(op, ops) {
  const { itens } = op.transferencia;
  const depois = ops.slice(ops.findIndex(({ uid }) => uid === op.uid) + 1)
    .filter((o) => o.tipo === "update_itens" && o.id === op.id && Array.isArray(o.items) && Array.isArray(o.base));
  return new Map(depois.map((o) => {
    const items = semOQueNaoEntrou(o.items, itens);
    return [o.uid, { items, base: semOQueNaoEntrou(o.base, itens), ...comOTotal(o, items) }];
  }));
}

/** De quais linhas da origem saiu o que faltou no destino, e quantas; null quando não dá para dizer. */
function deOndeVieram({ uid: daOp, transferencia: { itens = [] } }, faltam) {
  const sobra = itens.map((i) => ({ ...i }));
  const voltam = new Map();
  for (const linha of faltam) {
    let falta = quantos(linha);
    // A linha que o destino já tinha ganha outro uid no que faltou (`oQueFaltou`).
    for (const i of sobra.filter(({ naDestino }) => naDestino && [naDestino, `${naDestino}+${daOp}`].includes(linha.uid))) {
      const daqui = Math.min(i.qty, falta);
      if (daqui <= 0) continue;
      const { uid } = i.linha;
      if (!uid) return null;
      i.qty = milesimos(i.qty - daqui);
      falta = milesimos(falta - daqui);
      voltam.set(uid, { uid, linha: i.linha, qty: milesimos((voltam.get(uid)?.qty ?? 0) + daqui) });
    }
    if (falta > 0) return null;
  }
  return [...voltam.values()];
}

const somarNa = (lista, uid, qty) => lista.map((i) => (i?.uid === uid && !i.cancelado ? { ...i, qty: milesimos(quantos(i) + qty) } : i));
const temNa = (lista, uid) => lista.some((i) => ehLinha(i) && i.uid === uid && !i.cancelado);

/**
 * Uma lista de itens calculada antes de a transferência ser desfeita, com o que voltou. Só importa a linha que ela
 * conhecia: a que tinha saído inteira ela não conhece, e o banco a mantém.
 *
 * @param {{ items: object[], base: object[] }} gravacao o que se quer gravar, e as linhas de onde partiu
 * @param {Array<{ uid: string, qty: number, linha: object }>} voltaram
 * @returns {{ items: object[], base: object[] }}
 */
export const comOQueVoltou = (gravacao, voltaram) => voltaram.reduce(({ items, base }, { uid, qty, linha }) => (temNa(base, uid)
  ? { base: somarNa(base, uid, qty), items: temNa(items, uid) ? somarNa(items, uid, qty) : [...items, { ...linha, qty }] }
  : { items, base }), gravacao);

/**
 * Uma lista de itens que ainda não sabia o que a fila mudou na comanda: `voltaram`, as linhas de uma transferência desfeita, e
 * `sairam`, as que o banco não aceitou (`itens` da marca). `gravacao` é para o banco (`comOQueVoltou`), e `naTela`, para
 * mostrar: nela aparece também a linha que tinha saído inteira, que a gravação não conhece e o banco mantém.
 *
 * @param {{ items: object[], base: object[] }} gravacao
 * @param {{ voltaram?: object[], sairam?: object[] }} mudou
 * @returns {{ items: object[], base: object[], naTela: object[] }}
 */
export function comOQueAFilaMudou({ items, base }, { voltaram = [], sairam = [] }) {
  const juntos = comOQueVoltou({ items: semOQueNaoEntrou(items, sairam), base: semOQueNaoEntrou(base, sairam) }, voltaram);
  const inteiras = voltaram.filter(({ uid }) => !juntos.items.some((i) => i?.uid === uid)).map(({ linha, qty }) => ({ ...linha, qty }));
  return { ...juntos, naTela: [...juntos.items, ...inteiras] };
}

const comOTotal = ({ total }, items) => (total == null ? {} : { total: totalItensAtivos(items) });

/** A gravação que tirava da origem não tira mais nada: cada linha que ela conhecia continua inteira. */
const naoTiraNada = ({ base }, items) => base.every(({ uid, cancelado, qty }) => cancelado
  || (uid && ativas(items).filter((i) => i.uid === uid).reduce((s, i) => s + quantos(i), 0) >= quantos({ qty })));

/**
 * O que muda na fila quando os itens de uma transferência não têm onde entrar: eles não saem mais da origem. O resto
 * do que a pessoa fez nela depois continua valendo.
 *
 * @param {object} op a gravação que punha os itens no destino
 * @param {object[]} ops a fila, na ordem
 * @param {object[]} faltam o que faltou no destino (`oQueFaltou`)
 * @returns {{ voltam: object[], mudar: Map<string, object>, tirar: Set<string> }|null} `voltam`: as linhas da origem, e
 *   quantas unidades de cada. null: a gravação que tirava já não está na fila, ou não dá para separar o que é de quem
 */
export function desfazerNaOrigem(op, ops, faltam) {
  const onde = ops.findIndex((o) => daMesma(op)(o) && o.transferencia.papel === "origem");
  const tirava = ops[onde];
  const voltam = tirava && Array.isArray(tirava.items) && Array.isArray(tirava.base) ? deOndeVieram(op, faltam) : null;
  if (!voltam) return null;

  const mudar = new Map();
  const tirar = new Set(ops.filter((o) => daMesma(op)(o) && o.transferencia.papel === "vazia").map(({ uid }) => uid));
  const inteiros = voltam.reduce((items, { uid, qty, linha }) => (temNa(items, uid) ? somarNa(items, uid, qty) : [...items, { ...linha, qty }]), tirava.items);
  if (naoTiraNada(tirava, inteiros)) tirar.add(tirava.uid);
  else mudar.set(tirava.uid, { items: inteiros, ...comOTotal(tirava, inteiros) });
  // As gravações feitas depois partiram da comanda já sem eles.
  for (const o of ops.slice(onde + 1)) {
    if (o.tipo !== "update_itens" || o.id !== tirava.id || !Array.isArray(o.items) || !Array.isArray(o.base)) continue;
    const { items, base } = comOQueVoltou(o, voltam);
    if (base !== o.base) mudar.set(o.uid, { items, base, ...comOTotal(o, items) });
  }
  return { voltam, mudar, tirar };
}

/**
 * Onde estão os itens de uma transferência que não aconteceu.
 *
 * @param {Array<{ uid: string, qty: number, linha: object }>} voltam
 * @param {{ aberta: object|null, copias: object[] }} origem a comanda de onde sairiam, como está no banco
 * @returns {{ onde: "aberta"|"fechada"|"conferir"|"nenhuma", faltam?: object[] }} na origem, que está aberta; na origem, que
 *   também fechou; outro aparelho os tirou de lá, e só a pessoa sabe; ou em conta nenhuma, porque o pedido nunca chegou à
 *   origem antes de ela fechar: aí `faltam` são os que não estão nela
 */
export function ondeFicaram(voltam, { aberta, copias }) {
  if (aberta) return { onde: voltam.every(({ uid, qty }) => ativas(aberta.items).filter((i) => i.uid === uid).reduce((s, i) => s + quantos(i), 0) >= qty) ? "aberta" : "conferir" };
  const levados = voltam.filter(({ uid }) => copias.some((copia) => saiuDaCopia(uid, copia)));
  const faltam = voltam.filter((v) => !levados.includes(v)).flatMap(({ uid, qty, linha }) => {
    const falta = milesimos(qty - copias.reduce((s, copia) => s + quantasNaCopia(uid, copia), 0));
    return falta > 0 ? [{ ...linha, uid: `${uid}+volta`, qty: falta }] : [];
  });
  if (faltam.length > 0) return { onde: "nenhuma", faltam };
  return { onde: levados.length > 0 ? "conferir" : "fechada" };
}
