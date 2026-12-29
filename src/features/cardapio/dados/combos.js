// Camada de dados dos combos (ADR-015, tarefa 1.1 do plano de refatoração).
// Única porta da tela de combos para gravar no banco.

import { supabase } from "@/lib/supabase";
import { gruposParaGravar, salvarGrupos } from "./gruposEscolha";
import { recusaDoCombo as recusaDosArgumentos } from "../regras/composicaoDoCombo";
import { conferirGravacao } from "./gravacaoConferida";
import { valorGuardado } from "@/lib/dinheiroDigitado";

// A frase de quando um "preço para este combo" não dá para entender (rodada
// 330). É só da tela: o banco nunca recebe esse texto.
export const FRASE_PRECO_DE_ITEM_ILEGIVEL = "Confira os preços dos itens: um deles não está escrito como valor.";

/**
 * O preço próprio do item neste combo, como vai gravado: `null` quando o item
 * usa o preço de catálogo (o "Custom" desligado, ou o campo vazio), o número
 * quando a pessoa digitou um, e NaN quando o que está no campo não dá para
 * entender (o combo não salva). Rodada 330 (TD089): o zero digitado é o item a
 * R$ 0 neste combo, como a regra do combo e o banco aceitam; antes ia como sem
 * preço próprio, e o total calculado contava R$ 0.
 *
 * @param {{ usarCustom: boolean, precoCustom: number|string|null }} item - o
 *   precoCustom é o do campo de dinheiro (número, vazio ou NaN) ou o texto que
 *   o banco devolveu ("8.50")
 * @returns {number|null}
 */
export function precoCustomizado(item) {
  if (!item.usarCustom) return null;
  return valorGuardado(item.precoCustom);
}

/**
 * O preço de uma unidade do item no total calculado do combo: o próprio, se
 * houver, ou o de catálogo. A mesma leitura do que vai gravado (TD089). O que
 * não dá para entender conta 0 na tela, e o combo não salva.
 *
 * @param {{ usarCustom: boolean, precoCustom: number|string|null }} item
 * @param {number|string} precoDeCatalogo
 * @returns {number}
 */
export function precoDoItemNoCombo(item, precoDeCatalogo) {
  const proprio = precoCustomizado(item);
  if (proprio === null) return Number(precoDeCatalogo ?? 0) || 0;
  return Number.isFinite(proprio) ? proprio : 0;
}

/**
 * Monta os argumentos da RPC `salvar_combo` a partir do estado do modal.
 * Função pura: é o contrato entre a tela e a migration 20270413 (que
 * acrescentou `p_grupos` à 20261123).
 */
export function argumentosSalvarCombo({ comboId, nome, principal, modo, precoTotal, itens, itensProd, grupos }) {
  return {
    p_combo_id: comboId ?? null,
    p_nome: nome.trim(),
    // Combo flexível (só grupos de escolha) não tem principal: vai nulo.
    p_item_principal_id: principal ? Number(principal.id) : null,
    p_modo: modo,
    p_preco_total: precoTotal,
    p_subprodutos: itens.map((it) => ({
      subproduto_id: it.subproduto.id,
      quantidade: it.quantidade,
      preco_customizado: precoCustomizado(it),
    })),
    p_produtos: itensProd.map((it) => ({
      produto_id: Number(it.produto.id),
      quantidade: it.quantidade,
      preco_customizado: precoCustomizado(it),
    })),
    // Os grupos de escolha vão na mesma chamada (rodada 296): o combo, a
    // composição e as escolhas gravam juntos, ou nada grava.
    p_grupos: gruposParaGravar(grupos ?? []),
  };
}

/**
 * Por que o combo não pode ser salvo, com a mesma frase que o banco levanta,
 * ou null. A tela pergunta antes de chamar o banco.
 */
export function recusaDoCombo(dadosDoModal) {
  const itens = [...(dadosDoModal.itens ?? []), ...(dadosDoModal.itensProd ?? [])];
  if (itens.some((it) => Number.isNaN(precoCustomizado(it)))) return FRASE_PRECO_DE_ITEM_ILEGIVEL;
  return recusaDosArgumentos(argumentosSalvarCombo(dadosDoModal));
}

// O PostgREST responde PGRST202 e o Postgres 42883 para função que o banco
// não tem com estes parâmetros: aqui, o banco ainda sem a migration 20270413.
function bancoSemAFuncao(error) {
  return error?.code === "PGRST202" || error?.code === "42883";
}

/**
 * Grava o combo, a composição e as escolhas numa transação só: ou tudo, ou
 * nada. Lança erro com a mensagem do banco quando a gravação é recusada.
 *
 * Banco ainda sem a migration 20270413 (o app sobe antes dela): o caminho de
 * antes, o combo sem `p_grupos` e as escolhas depois. Se as escolhas falharem
 * ali, o combo já está gravado: `escolhasSalvas` volta falso, com o id, para
 * salvar de novo atualizar o mesmo combo em vez de criar outro.
 *
 * @returns {Promise<{comboId: string, escolhasSalvas: boolean}>}
 */
export async function salvarCombo(dadosDoModal) {
  const argumentos = argumentosSalvarCombo(dadosDoModal);
  const { data, error } = await supabase.rpc("salvar_combo", argumentos);
  if (!error) return { comboId: data, escolhasSalvas: true };
  if (!bancoSemAFuncao(error)) throw recusaComCodigo(error);

  const { p_grupos: _grupos, ...semGrupos } = argumentos;
  const antigo = await supabase.rpc("salvar_combo", semGrupos);
  if (antigo.error) throw recusaComCodigo(antigo.error);
  const comboId = antigo.data ?? dadosDoModal.comboId;
  const { error: errG } = await salvarGrupos({ comboId, grupos: dadosDoModal.grupos ?? [] });
  return { comboId, escolhasSalvas: !errG };
}

/**
 * A recusa com a frase da tela e o código do banco: a tela decide pelo código se
 * pede a releitura do cadastro (rodada 300), como no subproduto.
 */
function recusaComCodigo(error) {
  return Object.assign(new Error(mensagemDeRecusa(error)), { code: error?.code ?? null });
}

/**
 * Frase para a tela. Só as recusas escritas para o operador passam como
 * vieram: as da função e dos gatilhos do combo (P0001, P0002, e o gatilho de
 * mesma loja). O resto chega em inglês técnico, com nome de tabela, e vira uma
 * frase que diz o que fazer (ajuste da rodada 296: com as escolhas na mesma
 * chamada, o erro de uma opção excluída chegava cru na tela).
 */
export function mensagemDeRecusa(error) {
  const code = error?.code;
  if ((code === "P0001" || code === "P0002") && error?.message) return error.message;
  if (code === "42501") return "Seu usuário não pode alterar combos. Peça a um gerente ou ao administrador.";
  if (bancoSemAFuncao(error)) return "Não deu para salvar o combo agora. Tente de novo em alguns minutos.";
  // Chave estrangeira: o produto (ou subproduto) foi excluído do cadastro com o combo aberto.
  if (code === "23503") return "Um produto deste combo foi excluído do cadastro. Tire ele do combo e salve de novo.";
  // Estouro de valor: o preço acima do que a coluna guarda, ou a quantidade acima do inteiro.
  if (code === "22003") return "Um valor deste combo (preço ou quantidade) passou do limite. Confira os valores e salve de novo.";
  return "Não deu para salvar o combo. Tente de novo.";
}

// ── Leituras e escritas simples da tela de combos (tarefa 1.4) ─────────
// Devolvem o `{ data, error }` do Supabase sem interpretar: a frase de erro
// continua sendo decisão da tela.

/** Combos com a composição resumida e as escolhas contadas, mais recentes primeiro. */
export function listarCombos() {
  return supabase
    .from("combos")
    .select("*, combo_subprodutos(quantidade, subprodutos(nome, preco)), combo_produtos(quantidade, products(name)), grupos_escolha(id)")
    .order("created_at", { ascending: false });
}

/** Subprodutos que estão à venda, para montar a composição. */
export function listarSubprodutosAtivos() {
  return supabase.from("subprodutos").select("*").eq("ativo", true).order("nome");
}

export function carregarSubprodutosDoCombo(comboId) {
  return supabase.from("combo_subprodutos").select("*, subprodutos(*)").eq("combo_id", comboId);
}

export function carregarProdutosDoCombo(comboId) {
  return supabase.from("combo_produtos").select("*, products(id, name, price, category)").eq("combo_id", comboId);
}

export function alterarSituacaoCombo(comboId, ativo) {
  return conferirGravacao(supabase.from("combos").update({ ativo, updated_at: new Date().toISOString() }).eq("id", comboId));
}

/** A composição some em cascata (FK ON DELETE CASCADE); o catálogo não é tocado. */
export function excluirCombo(comboId) {
  return conferirGravacao(supabase.from("combos").delete().eq("id", comboId));
}

/** Combos à venda, com o que o PDV precisa para montar o item e baixar estoque. */
export function listarCombosParaVenda() {
  return supabase
    .from("combos")
    .select("id, nome, item_principal_id, modo, preco_total, combo_subprodutos(quantidade, subprodutos(id, nome, controla_estoque)), combo_produtos(quantidade, products(id, name))")
    .eq("ativo", true);
}

/**
 * Os ids dos produtos que já vêm num combo, para a cozinha dizer qual deles
 * acabou quando o pedido veio do delivery: lá o item da comanda só tem o id do
 * combo (rodada 231).
 */
export function buscarComposicaoDoCombo(comboId) {
  return supabase.from("combos").select("item_principal_id, combo_produtos(produto_id)").eq("id", comboId).maybeSingle();
}
