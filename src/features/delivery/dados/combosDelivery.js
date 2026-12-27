// ──────────────────────────────────────────────────────────────────
// Combo no cardápio online, acesso a dados do PAINEL DO DONO.
//
// O combo não tem camada própria de delivery como o produto
// (produto_delivery): os três campos do site moram em `combos`
// (migration 20270204), e a RLS de combos já é a regra certa para eles,
// cada estabelecimento só o seu, e só gerente e administrador gravam.
// Nome, preço e composição continuam sendo de Cadastro Produtos, aba Combos.
// ──────────────────────────────────────────────────────────────────
import { supabase } from "@/lib/supabase";
import { camposComboDelivery } from "../regras/comboDelivery";

// A composição (rodada 291, g9) vem para o card dizer por que o combo está
// fora do site: produto desativado ou fora do delivery, subproduto desativado
// ou excluído (as condições de combo_indisponivel, 20270307). As escolhas
// (rodada 331, TD087) dizem quando o combo de montar ficou sem opção
// (20270510).
const SEL_COMBO_DELIVERY =
  "id, nome, preco_total, ativo, foto_url, descricao, disponivel_delivery, item_principal_id, "
  + "combo_produtos(produto_id), combo_subprodutos(subproduto_id, subprodutos(id, nome, ativo)), "
  + "grupos_escolha(minimo, origem, categoria, grupo_escolha_itens(produto_id, ativo))";

/** Combos do estabelecimento com o que o painel do delivery mostra, pelo nome. */
export async function listarCombosDelivery() {
  const { data, error } = await supabase
    .from("combos")
    .select(SEL_COMBO_DELIVERY)
    .order("nome", { ascending: true });
  return { data: error ? [] : (data ?? []), error };
}

/**
 * Grava no combo só os campos do site que vieram (foto, descrição, a chave
 * do site). Confere que a linha mudou: UPDATE barrado pela RLS não dá erro,
 * só não muda nada, e a tela diria "salvo" sem ter salvo.
 *
 * @param {string} comboId
 * @param {{foto_url?: string|null, descricao?: string|null, disponivel_delivery?: boolean}} campos
 * @returns {Promise<{error: object|null}>}
 */
export async function atualizarComboDelivery(comboId, campos) {
  if (!comboId) return { error: new Error("Combo não identificado.") };
  const patch = camposComboDelivery(campos);
  if (Object.keys(patch).length === 0) return { error: null };

  const { data, error } = await supabase
    .from("combos")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", comboId)
    .select("id");
  if (error) return { error };
  if (!Array.isArray(data) || data.length === 0) {
    return { error: new Error("Seu usuário não pode alterar combos. Peça a um gerente ou ao administrador.") };
  }
  return { error: null };
}
