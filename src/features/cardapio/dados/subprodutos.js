// Camada de dados dos subprodutos (ADR-015, tarefa 1.4 do plano de
// refatoração). Devolve o `{ data, error }` do Supabase sem interpretar.

import { supabase } from "@/lib/supabase";
import { isErroDeRede } from "@/lib/offline/rede";
import {
  recusaDoEstoque, CODIGO_LIBERACAO_VENCIDA_NO_BANCO, LIBERACAO_VENCIDA,
} from "@/features/estoque/regras/liberacaoEstoque";

/** Subprodutos com o saldo de estoque, em ordem alfabética. */
export function listarSubprodutos() {
  return supabase.from("subprodutos").select("*, estoque_subprodutos(quantidade, minimo)").order("nome");
}

/** Uma linha por uso de subproduto em combo, para travar a exclusão. */
export function listarUsosEmCombos() {
  return supabase.from("combo_subprodutos").select("subproduto_id");
}

/** A recusa da salvar_subproduto de antes da 20270216 para a quantidade vazia. */
const QUANTIDADE_VAZIA_RECUSADA = "Quantidade em estoque inválida.";

/**
 * Grava o subproduto e, se ele controla estoque, o mínimo e o saldo, numa
 * transação só: ou tudo, ou nada (tarefa 1.6 do plano). Antes eram duas
 * chamadas, e uma falha na segunda deixava o subproduto criado: o "tentar de
 * novo" duplicava.
 *
 * Rodada 214 (TD048 item 1, migration 20270216): `quantidade` null quer dizer
 * "não mexe no saldo"; mudar o saldo pede a liberação da senha de um gerente
 * ou admin (a mesma da tela de Estoque), e sem ela o banco recusa com GME01 e
 * não grava nada. A recusa sobe com o `code` do banco.
 *
 * Banco ainda sem a 20270216 (o app é publicado antes): a função de antes
 * recusa a quantidade vazia, e a gravação volta com `quantidadeDeAntes`, o
 * número que a janela abriu, como era.
 *
 * @returns {Promise<string>} id do subproduto
 */
export async function salvarSubproduto({ id, nome, categoria, preco, unidadeMedida, controlaEstoque, ativo, quantidade, quantidadeDeAntes, minimo }) {
  const gravar = (qtd) => supabase.rpc("salvar_subproduto", {
    p_id: id ?? null,
    p_nome: nome,
    p_categoria: categoria,
    p_preco: preco,
    p_unidade_medida: unidadeMedida,
    p_controla_estoque: controlaEstoque,
    p_ativo: ativo,
    p_quantidade: controlaEstoque ? qtd : null,
    p_minimo: controlaEstoque ? minimo : null,
  });
  let { data, error } = await gravar(quantidade ?? null);
  if (error && controlaEstoque && quantidade == null && error.code === "P0001" && error.message === QUANTIDADE_VAZIA_RECUSADA) {
    ({ data, error } = await gravar(Number(quantidadeDeAntes ?? 0)));
  }
  if (error) {
    const recusa = new Error(mensagemDeRecusaSubproduto(error));
    recusa.code = error.code ?? null;
    throw recusa;
  }
  return data;
}

/**
 * A recusa como a janela mostra. A da regra chega em inglês técnico; as das
 * funções (o cadastro e o ajuste do saldo) já vêm escritas, e as do estoque
 * (liberação vencida, mensalidade, permissão Estoque) são as da tela de Estoque.
 */
export function mensagemDeRecusaSubproduto(error) {
  if (error?.code === CODIGO_LIBERACAO_VENCIDA_NO_BANCO) return LIBERACAO_VENCIDA;
  const doEstoque = isErroDeRede(error) ? null : recusaDoEstoque(error);
  if (doEstoque) return doEstoque.message;
  if (error?.code === "42501") return "Seu usuário não pode alterar subprodutos. Peça a um gerente ou ao administrador.";
  return error?.message || "Não deu para salvar o subproduto. Nada foi gravado, tente de novo.";
}

export function alterarSituacaoSubproduto(id, ativo) {
  return supabase.from("subprodutos").update({ ativo, updated_at: new Date().toISOString() }).eq("id", id);
}

/** O saldo some em cascata (FK ON DELETE CASCADE). */
export function excluirSubproduto(id) {
  return supabase.from("subprodutos").delete().eq("id", id);
}
