// S-03 da revisão de 2026-12: a nota é montada com os itens que o caixa
// manda, mas só sai se o total bater com a venda gravada no banco. Sem
// imports: a função emitir-nfce (Deno) carrega este arquivo direto.

const cent = (v) => Math.round((Number(v) || 0) * 100);

/** Total da nota pelos itens: Σ (vProd − vDesc + vOutro), ao centavo. */
export function totalDosItensFiscais(itens) {
  const total = (Array.isArray(itens) ? itens : [])
    .reduce((s, it) => s + cent(it?.vProd) - cent(it?.vDesc) + cent(it?.vOutro), 0);
  return total / 100;
}

/**
 * @param {Array<object>} itens itens da nota (já com vDesc e vOutro)
 * @param {{total: number, cancelada?: boolean}|null} venda linha de `vendas`
 * @returns {{ok: true} | {ok: false, motivo: string, mensagem: string}}
 */
export function conferirNotaComVenda(itens, venda) {
  if (!venda) {
    return { ok: false, motivo: "venda_nao_gravada", mensagem: "A venda ainda não foi gravada. A nota sai assim que ela subir." };
  }
  if (venda.cancelada === true) {
    return { ok: false, motivo: "venda_cancelada", mensagem: "Esta venda foi cancelada, não dá para emitir a nota." };
  }
  // Item a peso arredonda no item (vProd) e a venda arredonda no total: até
  // um centavo de diferença por item é arredondamento, não divergência.
  const folga = Math.max(1, Array.isArray(itens) ? itens.length : 0);
  if (Math.abs(cent(totalDosItensFiscais(itens)) - cent(venda.total)) > folga) {
    return { ok: false, motivo: "total_diferente", mensagem: "A nota não confere com a venda gravada. Confira a venda e tente de novo." };
  }
  return { ok: true };
}

// C4 da varredura de 2026-12-17: a venda de cortesia (desconto de 100%) ia
// para a emissão sem forma de pagamento, a função de borda reservava um número,
// a montagem do XML falhava e a fila pedia de novo a cada minuto, gastando um
// número por tentativa. Sem valor a pagar, a nota não é pedida pelo caixa e a
// função recusa antes de reservar número. Se a cortesia precisa de outro
// documento fiscal é decisão do dono com o contador.
export const MENSAGEM_SEM_VALOR_A_PAGAR = "Venda sem valor a pagar não gera nota fiscal.";

/**
 * A nota não tem nenhum pagamento de valor positivo (menos de um centavo não conta).
 * @param {Array<{vPag?: number}>|null|undefined} pagamentos pagamentos da nota (tPag, vPag)
 * @returns {boolean}
 */
export function notaSemValorAPagar(pagamentos) {
  return !(Array.isArray(pagamentos) && pagamentos.some((p) => cent(p?.vPag) > 0));
}
