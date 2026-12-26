// Produtos do cardápio (ADR-015, tarefas 1.5 e 2.5 do plano de refatoração).
// Devolvem o `{ data, error }` do Supabase sem interpretar. Update e delete
// devolvem as linhas afetadas: zero linhas é a RLS recusando em silêncio.

import { supabase } from "@/lib/supabase";
import { conferirGravacao } from "./gravacaoConferida";
import { CHAVE_DO_CADASTRO, colunaDaChaveFalta } from "@/features/cardapio/regras/cadastroSemResposta";

/**
 * Todos os produtos, desabilitados inclusive: o desabilitado precisa continuar
 * chegando ao cadastro, senão some dele e não há como reativá-lo. Quem decide
 * o que não oferecer para venda são as telas de venda, filtrando
 * `active !== false`.
 */
export function listarProdutos() {
  return supabase.from("products").select("*").order("id");
}

// Rodada 336: o banco desta aba ainda não tem a coluna da chave da tentativa (a
// migration 20270514 não foi aplicada quando a aba tentou). Fica lembrado até a aba
// recarregar: daí em diante, o cadastro vai sem a chave, numa gravação só.
let bancoSemAChave = false;

/**
 * Se a chave da tentativa vai ao banco junto com o cadastro. Falso depois de o banco
 * recusar a coluna (rodada 336): quem guarda a tentativa sem resposta a guarda sem a
 * chave, e a procura recua para o nome.
 */
export function chaveDoCadastroVaiAoBanco() {
  return !bancoSemAChave;
}

function inserirProduto(campos) {
  return supabase.from("products").insert(campos).select().single();
}

/**
 * Cadastra o produto. Com a chave da tentativa (`chave_do_cadastro`, rodada 336), o
 * banco recusa a mesma tentativa gravada de novo (23505), e o erro volta como veio.
 * Sem a coluna no banco (PGRST204 ou 42703: nada foi gravado), o mesmo cadastro vai de
 * novo sem a chave, e a aba passa a cadastrar sem ela. Nenhuma outra falha manda de
 * novo: a falta de resposta pode ter gravado.
 */
export async function criarProduto(campos) {
  const comChave = campos?.[CHAVE_DO_CADASTRO] != null;
  if (!comChave) return inserirProduto(campos);
  const { [CHAVE_DO_CADASTRO]: _chave, ...semAChave } = campos;
  if (bancoSemAChave) return inserirProduto(semAChave);
  const resposta = await inserirProduto(campos);
  if (!colunaDaChaveFalta(resposta?.error)) return resposta;
  bancoSemAChave = true;
  return inserirProduto(semAChave);
}

export function atualizarProduto(id, campos) {
  return supabase.from("products").update(campos).eq("id", id).select("id");
}

/**
 * Grava SÓ o preço, e só se ele ainda for `de`, o que a pessoa viu na tela. O
 * banco confere e grava no mesmo comando: o preço que outro aparelho acabou de
 * mudar não é trocado, e nenhum outro campo do produto vai junto. Sem linha
 * gravada, volta o erro de `conferirGravacao`.
 */
export function mudarPrecoDoProduto(id, { de, para }) {
  return conferirGravacao(supabase.from("products").update({ price: para }).eq("id", id).eq("price", de));
}

/** O preço que está no banco agora, para dizer por que a mudança não entrou. */
export function lerPrecoDoProduto(id) {
  return supabase.from("products").select("id, price").eq("id", id).maybeSingle();
}

export function excluirProduto(id) {
  return supabase.from("products").delete().eq("id", id).select("id");
}
