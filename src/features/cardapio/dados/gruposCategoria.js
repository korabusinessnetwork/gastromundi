// Grupos de categoria (comida, bebida, café) do Radar de Oportunidades
// (ADR-015, tarefas 1.5 e 2.5). Devolvem o `{ data, error }` do Supabase.

import { supabase } from "@/lib/supabase";

export function listarGruposCategoria() {
  return supabase.from("grupos_categoria").select("id,nome").order("id");
}

export function listarCategoriaGrupos() {
  return supabase.from("categoria_grupo").select("category,grupo_id");
}

// Devolve as linhas apagadas: a regra que recusa um DELETE só esconde a linha, e
// o banco volta zero linhas, sem erro. Quem chama confere (integração das rodadas
// 330 a 336, resíduo 1 da rodada 332). A tabela não tem `id`: a chave é a loja e
// a categoria.
export function removerGrupoDaCategoria(categoria) {
  return supabase.from("categoria_grupo").delete().eq("category", categoria).select("category");
}

export function definirGrupoDaCategoria(categoria, grupoId) {
  return supabase
    .from("categoria_grupo")
    .upsert({ category: categoria, grupo_id: grupoId, updated_at: new Date().toISOString() }, { onConflict: "tenant_id,category" });
}
