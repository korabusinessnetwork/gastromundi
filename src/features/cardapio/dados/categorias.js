// Categorias personalizadas do cardápio (ADR-015, tarefa 1.4). Moram numa
// linha de `config` com a lista inteira. Rodada 254: com o login vencido o banco
// responde vazio SEM erro, então a lista vazia só vale com prova, e cada mudança
// relê a lista e mexe só na categoria tocada (ver `mudarConfig`).

import { supabase } from "@/lib/supabase";
import { lerComSessaoConferida } from "@/lib/dados/leituraConferida";
import { lerConfig, mudarConfig } from "@/lib/dados/mudarConfig";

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
export async function lerProdutosDaCategoria(categoria, tenantId, daCarga) {
  const { data, error } = await lerComSessaoConferida(
    () => supabase.from("products").select("id").eq("category", categoria), tenantId, { daCarga },
  );
  return { data: data?.map((p) => p.id) ?? null, error };
}

/**
 * O ÚNICO caminho que grava as categorias.
 *
 * @template {{lista: string[], mudou: boolean}} R
 * @param {object} opcoes - `tenantId` e `daCarga`, como em `mudarConfig`
 * @param {boolean} opcoes.tinhaAlgo - se a tela mostrava alguma categoria da lista
 * @param {(lista: string[]) => R} opcoes.mudar - regra pura, sobre a lista do banco
 * @returns {Promise<{data: R|null, error: object|null, etapa?: "leitura"|"demora"|"vazia"|"gravacao"}>}
 */
export function mudarCategoriasExtra({ mudar, ...opcoes }) {
  return mudarConfig(CHAVE, {
    ...opcoes,
    valido: Array.isArray,
    mudar: (lista = []) => {
      const resultado = mudar(lista);
      return { valor: resultado.lista, mudou: resultado.mudou, resultado };
    },
  });
}
