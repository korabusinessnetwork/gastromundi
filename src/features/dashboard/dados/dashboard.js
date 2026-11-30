// Dados do Dashboard. Os números de venda vêm da mesma função do Relatório
// (relatorio_vendas, agregada no banco, sem vendas canceladas); a meta do mês
// mora na tabela de configurações do estabelecimento. Devolvem `{ data, error }`.

import { supabase } from "@/lib/supabase";
import { buscarRelatorioVendas } from "@/features/relatorios/dados/relatorios";

export const CHAVE_META_MENSAL = "meta_faturamento_mensal";

export function buscarResumoVendas({ inicio, fim, limiteProdutos = 5 }) {
  return buscarRelatorioVendas({ inicio, fim, limiteProdutos });
}

export async function lerMetaMensal() {
  const { data, error } = await supabase.from("config").select("value").eq("key", CHAVE_META_MENSAL).maybeSingle();
  if (error) return { data: null, error };
  const valor = Number(data?.value);
  return { data: Number.isFinite(valor) && valor > 0 ? valor : null, error: null };
}

export function salvarMetaMensal(valor) {
  return supabase.from("config").upsert({ key: CHAVE_META_MENSAL, value: valor }, { onConflict: "tenant_id,key" });
}

export const CHAVE_CMV_MAXIMO = "cmv_maximo";

export async function lerCmvMaximo() {
  const { data, error } = await supabase.from("config").select("value").eq("key", CHAVE_CMV_MAXIMO).maybeSingle();
  if (error) return { data: null, error };
  const valor = Number(data?.value);
  return { data: Number.isFinite(valor) && valor > 0 && valor < 100 ? valor : null, error: null };
}

export function salvarCmvMaximo(valor) {
  return supabase.from("config").upsert({ key: CHAVE_CMV_MAXIMO, value: valor }, { onConflict: "tenant_id,key" });
}

export { buscarFichasTecnicas } from "@/features/relatorios/dados/relatorios";
