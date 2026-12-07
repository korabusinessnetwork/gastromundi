// Leitura sem teto escondido (rodada 0.3 da revisão de 2026-12, D-10).
//
// O PostgREST devolve no máximo um número fixo de linhas por pedido, sem avisar
// que cortou, e um `.in("id", ids)` com milhares de ids estoura o tamanho do
// endereço. Estes dois ajudantes leem tudo, em pedaços, e só devolvem dado
// quando todos os pedaços vieram: nada de lista pela metade sem erro.

/**
 * Lê página por página até vir uma página incompleta.
 * @param {(de: number, ate: number) => PromiseLike<{data: any[]|null, error: any}>} buscarPagina
 * @param {number} [tamanho]
 * @returns {Promise<{data: any[]|null, error: any}>}
 */
export async function lerEmPaginas(buscarPagina, tamanho = 1000) {
  const tudo = [];
  for (let de = 0; ; de += tamanho) {
    const { data, error } = await buscarPagina(de, de + tamanho - 1);
    if (error) return { data: null, error };
    const pagina = data ?? [];
    tudo.push(...pagina);
    if (pagina.length < tamanho) return { data: tudo, error: null };
  }
}

/**
 * Divide os ids em lotes, lê cada lote e junta o resultado.
 * @param {string[]} ids
 * @param {(lote: string[]) => PromiseLike<{data: any[]|null, error: any}>} buscarLote
 * @param {number} [tamanho]
 * @returns {Promise<{data: any[]|null, error: any}>}
 */
export async function lerEmLotes(ids, buscarLote, tamanho = 100) {
  const tudo = [];
  for (let i = 0; i < ids.length; i += tamanho) {
    const { data, error } = await buscarLote(ids.slice(i, i + tamanho));
    if (error) return { data: null, error };
    tudo.push(...(data ?? []));
  }
  return { data: tudo, error: null };
}
