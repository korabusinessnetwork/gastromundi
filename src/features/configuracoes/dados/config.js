// Configurações do estabelecimento na tabela `config`, uma linha por chave
// (ADR-015, tarefas 1.5 e 2.4 do plano de refatoração). Devolvem o
// `{ data, error }` do Supabase sem interpretar.

import { supabase } from "@/lib/supabase";

/**
 * Chaves que o app carrega na abertura: caixa, pagamento, ponte e alertas.
 * Chave gravada que não estiver aqui volta ao padrão ao reabrir o sistema
 * (`config.test.js` cobra que toda chave gravada esteja na lista).
 */
export const CHAVES_CONFIG_DA_ABERTURA = [
  "fundo_atual", "caixa_aberto", "sessao_aberta_em", "meios_pagamento", "taxa_servico",
  "taxa_servico_percentual", "modo_pdv",
  "metodos_custom", "metodos_tef", "dias_alerta_validade", "ponte_endereco",
  "ponte_local_ativa", "limite_sangria", "primeiros_passos_equipe_pulada",
  // Quem usa o Jarvas neste estabelecimento (20270227).
  "jarvas_para",
];

export function lerConfigDaAbertura() {
  return supabase.from("config").select("key,value").in("key", CHAVES_CONFIG_DA_ABERTURA);
}

export function gravarChaveConfig(chave, valor) {
  return supabase.from("config").upsert({ key: chave, value: valor }, { onConflict: "tenant_id,key" });
}
