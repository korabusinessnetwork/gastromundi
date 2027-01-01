// ── A gravação de itens que esperou o caixa (rodada 342, ajuste 3) ──
// O caixa transfere sem internet e sai, e um garçom entra no aparelho. O banco recusa ao garçom tirar item já
// lançado, e a gravação da comanda de origem para na fila até o caixa voltar, às vezes por horas. As que vinham atrás
// dela sobem antes, e outros aparelhos continuam lançando. Mandada como foi guardada, a lista dela era a de antes de
// tudo isso, e tirava do salão uma cerveja que tinha entrado depois.

import { ehLinha, linhasConhecidas, numeroDoItem, oQueATelaConhecia, totalItensAtivos } from "@/features/comandas/regras/comandaItens";

const milesimos = (n) => Math.round(n * 1000) / 1000;

/**
 * A gravação refeita sobre a comanda de agora: sai dela só o que a gravação tirou, linha por linha, e entra só a linha
 * que ela punha. As quantidades que ela não mudou são as de agora.
 *
 * @param {{ items: object[], baseUids?: string[], base?: object[], total?: number|null }} op a operação da fila. `base`
 *   são as linhas como a tela as via (`linhasConhecidas`); a guardada por uma versão antiga não a tem, e dela só saem
 *   as linhas inteiras
 * @param {object[]|null|undefined} banco os itens da comanda agora
 * @returns {{ items: object[], baseUids: string[], base: object[], total: number|null }|null} null quando não dá para
 *   saber qual linha é qual (a comanda antiga, sem uid), e a gravação segue como foi guardada
 */
export function refazerGravacaoQueEsperou(op, banco) {
  if (!Array.isArray(banco) || !Array.isArray(op.items)) return null;
  const agora = banco.filter(ehLinha);
  const base = Array.isArray(op.base) ? op.base : [];
  if ([...agora, ...base].some(({ uid }) => !uid)) return null;

  const conhecia = new Set(op.baseUids ?? []);
  const sabia = new Map(base.filter((l) => !l.cancelado).map((l) => [l.uid, numeroDoItem(l.qty, 1)]));
  const mandou = new Map(op.items.filter(ehLinha).map((i) => [i.uid, i]));

  const ficam = agora.flatMap((linha) => {
    if (linha.cancelado || !conhecia.has(linha.uid)) return [linha];
    const mandada = mandou.get(linha.uid);
    if (!sabia.has(linha.uid)) return mandada ? [linha] : [];
    const tirou = sabia.get(linha.uid) - (mandada ? numeroDoItem(mandada.qty, 1) : 0);
    const qty = milesimos(numeroDoItem(linha.qty, 1) - tirou);
    // A quantidade que não dá para ler também fica como está: na dúvida, nada sai da comanda.
    if (tirou === 0 || Number.isNaN(qty)) return [linha];
    return qty > 0 ? [{ ...linha, qty }] : [];
  });
  const novas = op.items.filter((i) => ehLinha(i) && i.uid && !conhecia.has(i.uid) && !agora.some(({ uid }) => uid === i.uid));
  const items = [...ficam, ...novas];
  return { items, baseUids: oQueATelaConhecia(agora), base: linhasConhecidas(agora), total: op.total == null ? null : totalItensAtivos(items) };
}

/**
 * O que este aparelho gravou na comanda enquanto outra gravação esperava o caixa: partiu da comanda como o banco a tinha, sem ela.
 * Quando a que esperava volta a valer, ela sobe antes, e esta traria de volta o que ela tirou (rodada 348). Muda como se a que
 * esperava já estivesse feita, no que manda e no que conhecia.
 *
 * @param {{ items: object[], baseUids?: string[], base?: object[], total?: number|null }} op a feita depois
 * @param {{ items: object[], baseUids?: string[], base?: object[] }} solta a que esperava
 * @returns {{ items: object[], baseUids: string[], base: object[], total: number|null }|null} null quando ela já partiu da
 *   comanda sem o que a outra tirou, ou quando não dá para saber qual linha é qual
 */
export function comASoltaJaFeita(op, solta) {
  const levouInteira = (uid) => solta.baseUids?.includes(uid) && !solta.items?.some((i) => i?.uid === uid);
  if (!op.baseUids?.some(levouInteira)) return null;
  const [feita, base] = [op.items, op.base].map((lista) => refazerGravacaoQueEsperou(solta, lista));
  return feita && base && { items: feita.items, baseUids: oQueATelaConhecia(base.items), base: linhasConhecidas(base.items), total: op.total == null ? null : totalItensAtivos(feita.items) };
}
