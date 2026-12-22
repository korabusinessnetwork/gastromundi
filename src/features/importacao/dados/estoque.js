// ──────────────────────────────────────────────────────────────────
// Migração de dados — ESTOQUE INICIAL (Fase 2): aplicação do plano no
// Supabase (client autenticado do app — RLS).
//
// O planejamento (puro) vive em plano.js — compartilhado com a Edge
// Function importar-dados. O saldo vai absoluto por produto_id (PK da
// tabela): rodar o mesmo arquivo duas vezes não duplica nem soma nada.
//
// Desde a rodada 209 (TD036, terceira parte, migration 20270211) a gravação
// passa pela função importar_estoque, só da admin e com a trilha de quem
// importou: o banco recusa ao usuário comum gravar o saldo direto na tabela.
// ──────────────────────────────────────────────────────────────────

import { supabase } from "@/lib/supabase";
import { isRpcAusente } from "@/features/estoque/regras/estoque";
import { TAMANHO_LOTE, MINIMO_PADRAO, planejarImportacaoEstoque, paraLinhasExportEstoque } from "../regras/plano";
import { SESSAO_MUDOU } from "../regras/sessaoMudou";

export { MINIMO_PADRAO, planejarImportacaoEstoque, paraLinhasExportEstoque };

/** Um lote pela importar_estoque: saldo e mínimo de cada produto, com a trilha. */
function importarLoteNoBanco(lote) {
  return supabase.rpc("importar_estoque", { p_itens: lote });
}

/** O caminho de antes da 20270211 (upsert direto), só enquanto o banco não tem a função. */
function gravarLoteSemAFuncao(lote) {
  const agora = new Date().toISOString();
  return supabase.from("estoque").upsert(
    lote.map((item) => ({ ...item, updated_at: agora })),
    { onConflict: "produto_id" },
  );
}

/**
 * Aplica o plano no banco em lotes, reportando progresso. Para no primeiro
 * erro do Supabase.
 * @param {ReturnType<typeof planejarImportacaoEstoque>} plano
 * @param {(feitos:number, total:number) => void} [onProgresso]
 * @param {() => boolean} [continuar] - conferido antes de cada gravação: falso
 *   quando a pessoa saiu e o resto iria com o login de quem entrou depois
 * @returns {Promise<{definidos:number, error:object|null}>}
 */
export async function aplicarImportacaoEstoque(plano, onProgresso, continuar = () => true) {
  const total = plano.definir.length;
  let definidos = 0;
  let semAFuncao = false;

  for (let i = 0; i < plano.definir.length; i += TAMANHO_LOTE) {
    const lote = plano.definir.slice(i, i + TAMANHO_LOTE).map(({ produto_id, quantidade, minimo }) => ({
      produto_id,
      quantidade,
      minimo,
    }));
    let error = null;
    if (!continuar()) return { definidos, error: SESSAO_MUDOU };
    if (!semAFuncao) {
      ({ error } = await importarLoteNoBanco(lote));
      if (error && isRpcAusente(error)) semAFuncao = true;
      if (semAFuncao && !continuar()) return { definidos, error: SESSAO_MUDOU };
    }
    if (semAFuncao) ({ error } = await gravarLoteSemAFuncao(lote));
    if (error) return { definidos, error };
    definidos += lote.length;
    onProgresso?.(definidos, total);
  }

  return { definidos, error: null };
}

/**
 * Busca o estoque do tenant com o nome do produto (pro export e pro
 * plano) — campos nomeados, join pela FK produto_id → products.
 */
export async function buscarEstoqueParaMigracao() {
  return supabase
    .from("estoque")
    .select("produto_id, quantidade, minimo, products(name)")
    .order("produto_id");
}
