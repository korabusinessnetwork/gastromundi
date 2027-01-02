// O que o preço sugerido precisa saber (rodada 322): as fichas técnicas e o custo
// máximo, que moram em `config`, os combos vendidos no lugar de um produto e os
// produtos em que o cliente escolhe algo a mais, nas opções ou nos complementos do
// cardápio online. Só é lido em tela da gestão, e fica só na memória dela: custo
// não vai para a cópia guardada no aparelho.

import { supabase } from "@/lib/supabase";
import { lerConfigDaGerencia } from "@/features/admin/dados/configDaGerencia";
import { lerEmPaginas } from "@/lib/dados/paginacao";

const FICHAS = "fichas_tecnicas";
const CUSTO_MAXIMO = "cmv_maximo";

/**
 * Tudo com prova, ou erro. Sem sessão, ou para quem deixou de ser da gerência, o
 * banco responde vazio sem dar erro, e a tela diria que o produto não tem ficha
 * (rodadas 236 e 346). As outras listas vão com o
 * mesmo token da leitura já conferida, então o vazio delas também vale.
 *
 * @param {string|null|undefined} tenantId - o estabelecimento aberto na tela
 * @returns {Promise<{data: {fichas: object[], limite: number|null, combosNoLugar: object[], comOpcoes: (number|string)[],
 *   comComplementos: (number|string)[]}|null, error: any}>}
 *   `limite` nulo é o de quem nunca escolheu o custo máximo
 */
export async function lerBaseDoPreco(tenantId) {
  try {
    const { data: config, error, nestaSessao } = await lerConfigDaGerencia([FICHAS, CUSTO_MAXIMO], tenantId);
    if (error) return { data: null, error };
    const fichas = config[FICHAS] ?? [];
    if (!Array.isArray(fichas)) return { data: null, error: { message: `config.${FICHAS} está em outro formato` } };

    const [combos, opcoes, complementos] = await Promise.all([
      nestaSessao(supabase.from("combos").select("nome, preco_total, item_principal_id").eq("ativo", true).eq("modo", "substituir")),
      nestaSessao(supabase.from("grupos_escolha").select("produto_id").not("produto_id", "is", null)),
      lerEmPaginas((de, ate) => nestaSessao(supabase.from("produto_grupos").select("produto_id").order("id").range(de, ate))),
    ]);
    const erro = combos.error ?? opcoes.error ?? complementos.error;
    if (erro) return { data: null, error: erro };

    const maximo = Number(config[CUSTO_MAXIMO]);
    return {
      data: {
        fichas,
        limite: maximo > 0 && maximo < 100 ? maximo : null,
        combosNoLugar: combos.data ?? [],
        comOpcoes: (opcoes.data ?? []).map((o) => o.produto_id),
        comComplementos: (complementos.data ?? []).map((c) => c.produto_id),
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: { message: err?.message ?? "falha ao ler" } };
  }
}
