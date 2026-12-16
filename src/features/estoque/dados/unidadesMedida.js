// Camada de dados das unidades de medida (ADR-015, tarefas 1.3 e 1.4 do plano
// de refatoração). Usada pela aba do computador e pela seção do celular.

import { supabase } from "@/lib/supabase";

const COLUNAS = "id, abreviacao, nome, tipo, ordem";

export function listarUnidadesMedida() {
  return supabase.from("unidades_medida").select(COLUNAS).order("ordem").order("nome");
}

export function adicionarUnidadeMedida({ abreviacao, nome, tipo }) {
  return supabase
    .from("unidades_medida")
    .insert({ abreviacao, nome, tipo, ordem: 99 })
    .select(COLUNAS)
    .single();
}

// Campo do produto que cada tipo de unidade ocupa. Excluir a unidade limpa só
// esse campo (TD022), então a contagem também só olha para ele.
const USA_UNIDADE_DO_TIPO = {
  estoque: (p, abreviacao) => p.unidade_estoque === abreviacao,
  consumo: (p, abreviacao) => p.unidade_consumo === abreviacao,
  compra: (p, abreviacao) => Array.isArray(p.unidades_compra) && p.unidades_compra.some((c) => c.unidade === abreviacao),
};

/**
 * Quantos produtos perdem a unidade se ela for excluída: os que usam a
 * abreviação no campo do tipo dela. "un" de compra não conta o produto que usa
 * "un" no estoque. Função pura, usada pelas duas telas.
 */
export function contarProdutosComUnidade(produtos, abreviacao, tipo) {
  const usa = USA_UNIDADE_DO_TIPO[tipo];
  if (!usa) return 0;
  return (produtos || []).filter((p) => usa(p, abreviacao)).length;
}

/**
 * Conta, no banco, os produtos que perdem a unidade se ela for excluída.
 * Devolve `{ data: número, error }`.
 */
export async function contarUsoDaUnidade(abreviacao, tipo) {
  const { data, error } = await supabase
    .from("products")
    .select("id, unidade_estoque, unidade_consumo, unidades_compra");
  if (error) return { data: null, error };
  return { data: contarProdutosComUnidade(data, abreviacao, tipo), error: null };
}

/**
 * Desvincula a unidade dos produtos (só no campo do tipo dela) e a exclui, numa transação só:
 * ou tudo, ou nada. As recusas da função já chegam escritas para o operador
 * (unidade que não existe mais, usuário sem permissão).
 */
export async function excluirUnidadeMedida(unidadeId) {
  const { error } = await supabase.rpc("excluir_unidade_medida", { p_unidade_id: unidadeId });
  if (error) {
    throw new Error(error.message || "Não deu para excluir a unidade. Nada foi alterado, tente de novo.");
  }
}
