// Categorias personalizadas do cardápio (ADR-015, tarefa 1.4). Moram numa
// linha de `config` com a lista inteira. Rodada 254: com o login vencido o banco
// responde vazio SEM erro, então a lista vazia só vale com prova, e cada mudança
// relê a lista e mexe só na categoria tocada (ver `mudarConfig`).

import { supabase } from "@/lib/supabase";
import { lerComSessaoConferida } from "@/lib/dados/leituraConferida";
import { lerConfig, mudarConfig } from "@/lib/dados/mudarConfig";
import { lerEmPaginas } from "@/lib/dados/paginacao";

const CHAVE = "categorias_extra";

/**
 * As categorias criadas pelo estabelecimento, nenhuma se ele ainda não criou.
 *
 * @param {string|null|undefined} tenantId - o estabelecimento aberto na tela
 * @param {string|null} [daCarga] - o de `lerComSessaoConferida`
 * @returns {Promise<{data: string[]|null, error: object|null, estabelecimento?: string|null}>}
 */
export async function lerCategoriasExtra(tenantId, daCarga) {
  const { data, error, estabelecimento } = await lerConfig([CHAVE], tenantId, daCarga);
  const lista = data?.[CHAVE] ?? [];
  if (error || !Array.isArray(lista)) return { data: null, error: error ?? { message: "categorias_extra não é uma lista" }, estabelecimento };
  return { data: lista, error: null, estabelecimento };
}

/**
 * Os produtos que estão nesta categoria no banco AGORA. Os da tela não servem para
 * trocar a categoria de ninguém: eles não chegam ao vivo, e os atrasados desfariam
 * o que outro aparelho fez.
 *
 * @param {string} categoria - o nome exato
 * @param {string|null|undefined} tenantId - o estabelecimento aberto na tela
 * @param {string|null} [daCarga] - o de `lerComSessaoConferida`
 * @returns {Promise<{data: number[]|null, error: object|null}>} os ids; nenhum só com prova
 */
async function lerProdutosDaCategoria(categoria, tenantId, daCarga) {
  const { data, error } = await lerEmPaginas((de, ate) => lerComSessaoConferida(
    () => supabase.from("products").select("id").eq("category", categoria).order("id").range(de, ate), tenantId, { daCarga },
  ));
  return { data: data?.map((p) => p.id) ?? null, error };
}

/**
 * O que renomear ou excluir precisa saber dos produtos antes de mexer na lista.
 *
 * @param {object} mudanca
 * @param {string} mudanca.antes - o nome atual da categoria
 * @param {string} [mudanca.depois] - o nome novo; sem ele, a categoria sai
 * @param {number[]} mudanca.naTela - os produtos que a tela mostrava nela
 * @param {string|null|undefined} tenantId
 * @param {string|null} [daCarga]
 * @returns {Promise<{data: {ids: number[], jaForam: boolean}|null, error: object|null}>} `ids`: os que estão nela no
 *   banco; `jaForam`: não sobrou nenhum, e todos os que a tela mostrava já estão no nome novo
 */
async function conferirProdutos({ antes, depois, naTela }, tenantId, daCarga) {
  const { data: ids, error } = await lerProdutosDaCategoria(antes, tenantId, daCarga);
  if (error) return { data: null, error };
  if (depois === undefined || ids.length > 0 || naTela.length === 0) return { data: { ids, jaForam: false }, error: null };
  const { data: noNovo, error: erroNoNovo } = await lerProdutosDaCategoria(depois, tenantId, daCarga);
  if (erroNoNovo) return { data: null, error: erroNoNovo };
  return { data: { ids, jaForam: naTela.every((id) => noNovo.includes(id)) }, error: null };
}

/**
 * O ÚNICO caminho que grava as categorias. Renomear e excluir conferem antes os
 * produtos da categoria, no mesmo prazo da releitura da lista.
 *
 * @template {{lista: string[], mudou: boolean}} R
 * @param {object} opcoes - `tenantId` e `daCarga`, como em `mudarConfig`
 * @param {boolean} opcoes.tinhaAlgo - se a tela mostrava alguma categoria da lista
 * @param {{antes: string, depois?: string, naTela: number[]}} [opcoes.produtosDe] - a categoria que muda, como em
 *   `conferirProdutos`; categoria nova não tem
 * @param {(lista: string[], produtos?: {ids: number[], jaForam: boolean}) => R} opcoes.mudar - o que fazer com a
 *   lista e os produtos do banco, na hora de gravar
 * @returns {Promise<{data: R|null, error: object|null, etapa?: "conferencia"|"leitura"|"demora"|"vazia"|"gravacao"}>}
 */
export function mudarCategoriasExtra({ produtosDe, mudar, ...opcoes }) {
  return mudarConfig(CHAVE, {
    ...opcoes,
    valido: Array.isArray,
    conferir: produtosDe && (() => conferirProdutos(produtosDe, opcoes.tenantId, opcoes.daCarga)),
    mudar: (lista = [], produtos) => {
      const resultado = mudar(lista, produtos);
      return { valor: resultado.lista, mudou: resultado.mudou, resultado };
    },
  });
}
