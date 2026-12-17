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
    if (!op || op.__tenant !== tenantId) continue;
    if (op.tipo === "insert") {
      const nova = op.payload;
      if (!nova?.id || lista.some((c) => c?.id === nova.id)) continue;
      lista = [{ ...nova }, ...lista];
    } else if (op.tipo === "update") {
      mudar(op.id, () => op.changes ?? {});
    } else if (op.tipo === "update_itens") {
      mudar(op.id, () => ({
        ...(op.resto ?? {}),
        ...(Array.isArray(op.items) ? { items: op.items } : {}),
        ...(Number.isFinite(op.total) ? { total: op.total } : {}),
      }));
    } else if (op.tipo === "delete") {
      lista = lista.filter((c) => c?.id !== op.id);
    }
  }
  return lista;
}
