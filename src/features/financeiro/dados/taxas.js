// As taxas da maquininha por forma de pagamento (migration 20270310, rodada 250).
// Gravar é só pela função do banco, que confere quem é e guarda quem mudou.

import { lerComSessaoConferida } from "@/features/admin/dados/leituraConferida";
import { supabase } from "@/lib/supabase";

// Os cargos que leem `taxas_pagamento` no banco (`taxas_pagamento_select_gerencia`).
const CARGOS = ["gerente", "admin"];
const TABELA_AINDA_NAO_EXISTE = ["42P01", "PGRST205"];

/**
 * @typedef {import("@/features/financeiro/regras/taxas").LinhaDeTaxa & { quem_nome: string, quando: string }} Taxa
 * @typedef {"pronto"|"erro"|"sem_acesso"|"ainda_nao"} EstadoDasTaxas
 *   `sem_acesso`: o cargo deste login não lê as taxas; `ainda_nao`: o banco ainda
 *   não tem a tabela, e tudo segue como antes dela
 */

/**
 * As mudanças de taxa do estabelecimento, da mais nova para a mais antiga (a API
 * devolve no máximo mil, e são poucas por ano). O banco esconde sem dar erro o que
 * o login não pode ler, então o vazio só vale conferido: sem isso o Financeiro
 * mostraria o lucro cheio como se não houvesse taxa.
 *
 * @param {string|null|undefined} tenantId o estabelecimento aberto na tela
 * @returns {Promise<{ estado: EstadoDasTaxas, linhas: Taxa[], estabelecimento: string|null }>}
 */
export async function lerTaxas(tenantId) {
  const { data, error, estabelecimento = null } = await lerComSessaoConferida(
    () => supabase.from("taxas_pagamento").select("id,metodo,taxa,dias,vale_desde,quem_nome,quando").order("id", { ascending: false }),
    tenantId, { cargos: CARGOS },
  );
  if (!error) return { estado: "pronto", linhas: data, estabelecimento };
  const estado = error.code === "leitura_sem_cargo" ? "sem_acesso" : TABELA_AINDA_NAO_EXISTE.includes(error.code) ? "ainda_nao" : "erro";
  if (estado === "erro") console.error("[financeiro] erro ao ler as taxas das maquininhas:", error);
  return { estado, linhas: [], estabelecimento };
}

/**
 * Salva a taxa e o prazo de uma forma de pagamento. `estabelecimento` é o da tela:
 * o banco recusa se o login deste navegador for de outro. `desde` vazio é a partir
 * de hoje, e `anteriores` faz valer também para as vendas de antes.
 *
 * @param {{ estabelecimento: string|null, metodo: string, taxa: number, dias: number, desde: string|null, anteriores: boolean }} p
 */
export function salvarTaxa({ estabelecimento, metodo, taxa, dias, desde, anteriores }) {
  return supabase.rpc("salvar_taxa_pagamento", {
    p_estabelecimento: estabelecimento, p_metodo: metodo, p_taxa: taxa, p_dias: dias, p_vale_desde: desde, p_anteriores: anteriores,
  });
}
