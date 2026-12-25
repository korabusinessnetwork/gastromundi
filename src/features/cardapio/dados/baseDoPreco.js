// O que o preço sugerido precisa saber (rodada 312): as fichas técnicas e o custo
// máximo, que moram em `config`, os combos vendidos no lugar de um produto e os
// produtos com opções de escolha. Só é lido em tela da gestão, e fica só na
// memória dela: custo não vai para a cópia guardada no aparelho.

import { supabase } from "@/lib/supabase";
import { lerConfig } from "@/lib/dados/mudarConfig";

const FICHAS = "fichas_tecnicas";
const CUSTO_MAXIMO = "cmv_maximo";

/**
 * Tudo com prova, ou erro. Sem sessão o banco responde vazio sem dar erro, e a
 * tela diria que o produto não tem ficha (rodada 236). As duas listas vão com o
 * mesmo token da leitura já conferida, então o vazio delas também vale.
 *
 * @param {string|null|undefined} tenantId - o estabelecimento aberto na tela
 * @returns {Promise<{data: {fichas: object[], limite: number|null, combosNoLugar: object[], comOpcoes: (number|string)[]}|null, error: any}>}
 *   `limite` nulo é o de quem nunca escolheu o custo máximo
 */
export async function lerBaseDoPreco(tenantId) {
  try {
    const { data: config, error, nestaSessao } = await lerConfig([FICHAS, CUSTO_MAXIMO], tenantId);
    if (error) return { data: null, error };
    const fichas = config[FICHAS] ?? [];
    if (!Array.isArray(fichas)) return { data: null, error: { message: `config.${FICHAS} está em outro formato` } };

    const [combos, opcoes] = await Promise.all([
      nestaSessao(supabase.from("combos").select("nome, preco_total, item_principal_id").eq("ativo", true).eq("modo", "substituir")),
      nestaSessao(supabase.from("grupos_escolha").select("produto_id").not("produto_id", "is", null)),
    ]);
    if (combos.error || opcoes.error) return { data: null, error: combos.error ?? opcoes.error };

    const maximo = Number(config[CUSTO_MAXIMO]);
    return {
      data: {
        fichas,
        limite: maximo > 0 && maximo < 100 ? maximo : null,
        combosNoLugar: combos.data ?? [],
        comOpcoes: (opcoes.data ?? []).map((o) => o.produto_id),
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: { message: err?.message ?? "falha ao ler" } };
  }
}
