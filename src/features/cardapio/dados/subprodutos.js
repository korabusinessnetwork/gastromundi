// Camada de dados dos subprodutos (ADR-015, tarefa 1.4 do plano de
// refatoração). Devolve o `{ data, error }` do Supabase sem interpretar.

import { supabase } from "@/lib/supabase";
import { conferirGravacao } from "./gravacaoConferida";
import { isErroDeRede } from "@/lib/offline/rede";
import { reportarFalha } from "@/lib/observabilidade";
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
 * Sem internet ao gravar (ajuste da revisão de segurança da rodada 214, A-1).
 * O pedido pode ter chegado ao banco antes de a conexão cair: o subproduto
 * novo já pode estar na lista, e criar de novo duplicaria.
 */
export const SUBPRODUTO_SEM_INTERNET =
  "Sem internet. Confira a rede e tente de novo; se já tinha enviado, confira a lista antes de criar de novo.";
const NAO_SALVOU = "Não deu para salvar o subproduto. Nada foi gravado, tente de novo.";
/** Os códigos das recusas que o cadastro escreve (salvar_subproduto). */
const CODIGOS_DO_CADASTRO = new Set(["P0001", "P0002"]);
// Texto técnico do Postgres que nunca vai para a tela.
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value/i;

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
  // A chamada que lança (o fetch quebrado no meio) vira recusa, para a tela
  // mostrar a frase do cadastro e não o texto do navegador.
  const gravar = async (qtd) => {
    try {
      return await supabase.rpc("salvar_subproduto", {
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
    } catch (err) {
      return { data: null, error: { message: err?.message ?? String(err), name: err?.name } };
    }
  };
  let { data, error } = await gravar(quantidade ?? null);
  if (error && controlaEstoque && quantidade == null && error.code === "P0001" && error.message === QUANTIDADE_VAZIA_RECUSADA) {
    ({ data, error } = await gravar(Number(quantidadeDeAntes ?? 0)));
  }
  if (error) {
    const mensagem = mensagemDeRecusaSubproduto(error);
    // Ajuste da revisão do ajuste da rodada 214 (ponto 2): o recado genérico
    // é a falha que ninguém previu, e só ela é relatada (a rede e as recusas
    // conhecidas são fluxo esperado), como a recusa desconhecida da
    // liberação. O contexto leva só a ação e a tabela, nada do que foi digitado.
    if (mensagem === NAO_SALVOU) reportarFalha(error, { acao: "salvarSubproduto", tabela: "subprodutos" });
    const recusa = new Error(mensagem);
    recusa.code = error.code ?? null;
    // O pedido pode ter chegado ao banco antes de a conexão cair: a tela
    // recarrega a lista ao fechar a janela (ponto 1 do mesmo ajuste).
    recusa.semInternet = mensagem === SUBPRODUTO_SEM_INTERNET;
    throw recusa;
  }
  return data;
}

/**
 * A recusa como a janela mostra. A da regra chega em inglês técnico; as das
 * funções (o cadastro e o ajuste do saldo) já vêm escritas, e as do estoque
 * (liberação vencida, mensalidade, permissão Estoque) são as da tela de Estoque.
 * Sem internet, a frase do cadastro (a do estoque fala de entrada de
 * mercadoria). O recado genérico nunca repassa o texto do navegador nem o do
 * banco: só as frases que o cadastro escreve aparecem como vieram.
 */
export function mensagemDeRecusaSubproduto(error) {
  if (error?.code === CODIGO_LIBERACAO_VENCIDA_NO_BANCO) return LIBERACAO_VENCIDA;
  if (isErroDeRede(error)) return SUBPRODUTO_SEM_INTERNET;
  const doEstoque = recusaDoEstoque(error);
  if (doEstoque) return doEstoque.message;
  if (error?.code === "42501") return "Seu usuário não pode alterar subprodutos. Peça a um gerente ou ao administrador.";
  const mensagem = String(error?.message ?? "");
  if (CODIGOS_DO_CADASTRO.has(error?.code) && mensagem && !TECNICO.test(mensagem)) return mensagem;
  return NAO_SALVOU;
}

export function alterarSituacaoSubproduto(id, ativo) {
  return conferirGravacao(supabase.from("subprodutos").update({ ativo, updated_at: new Date().toISOString() }).eq("id", id));
}

/** O saldo some em cascata (FK ON DELETE CASCADE). */
export function excluirSubproduto(id) {
  return conferirGravacao(supabase.from("subprodutos").delete().eq("id", id));
}
