// Vendas fechadas (ADR-015, tarefas 1.5 e 2.7 do plano de refatoração).
// Devolvem o `{ data, error }` do Supabase sem interpretar.

import { supabase } from "@/lib/supabase";
import { assinarMudancas } from "@/lib/dados/tempoReal";
import { lerEmPaginas, lerEmLotes } from "@/lib/dados/paginacao";
import { montarVendaLegada, persistirVendaNormalizada } from "@/features/caixa/regras/vendas";

const COLUNAS_ITEM_SEM_COMPOSICAO = "venda_id,product_id,nome,preco,qtd,cancelado,motivo_cancelamento,cancelado_por";
// TD038 (rodada 206): a composição do item (o combo que a conta do estoque usa)
// volta junto, para o cancelamento da venda relida devolver todos os produtos.
const COLUNAS_ITEM_COM_COMPOSICAO = `${COLUNAS_ITEM_SEM_COMPOSICAO},composicao`;
// TD041 (rodada 215): quem autorizou o item cancelado (migration 20270217).
const COLUNAS_ITEM = `${COLUNAS_ITEM_COM_COMPOSICAO},cancelamento_autorizado_por`;

/**
 * Banco sem a migration de uma coluna nova (a 20270217 ou a 20270206). O
 * Postgres recusa a coluna desconhecida com 42703, e o PostgREST, quando a
 * recusa vem do cache dele, com PGRST204.
 */
function semAColunaNoBanco(error) {
  return error?.code === "42703" || error?.code === "PGRST204";
}

/**
 * Lê os itens com todas as colunas e, no banco sem uma migration, de novo com
 * as colunas de antes dela, para a tela não quebrar: sem a 20270217, a venda
 * volta sem quem autorizou; sem a 20270206 também, sem a composição (no
 * cancelamento, só o principal).
 */
async function lerItens(ler) {
  let resposta = await ler(COLUNAS_ITEM);
  for (const colunas of [COLUNAS_ITEM_COM_COMPOSICAO, COLUNAS_ITEM_SEM_COMPOSICAO]) {
    if (!semAColunaNoBanco(resposta.error)) return resposta;
    resposta = await ler(colunas);
  }
  return resposta;
}

const COLUNAS_PAGAMENTO = "venda_id,metodo,valor";
/** Cabeçalho completo da venda, o mesmo da carga inicial. */
export const COLUNAS_VENDA =
  "id,comanda,mesa,subtotal,taxa_servico,valor_taxa,valor_ajuste,total,cashier,at,origem,cancelada,motivo_cancelamento,cancelada_por,cancelada_em";

// Rodada 0.3 da revisão (D-10): as três leituras vêm inteiras, em páginas e
// lotes, em vez de depender do teto de linhas do banco e de uma URL com todos
// os ids.

/** Cabeçalho das vendas desde `desdeIso`, mais recentes primeiro. */
export function listarVendasDesde(colunas, desdeIso) {
  return lerEmPaginas((de, ate) =>
    supabase.from("vendas").select(colunas).gte("at", desdeIso)
      .order("at", { ascending: false }).order("id", { ascending: true }).range(de, ate));
}

/**
 * O estabelecimento já vendeu alguma vez? Pergunta leve (uma linha, só o id) e
 * sem recorte de data: o app só carrega os últimos 90 dias. Venda cancelada e
 * venda do delivery também contam. `data` é true, false, ou null quando não deu
 * para saber: leitura que falhou não vira "nunca vendeu" (rodada 234).
 */
export async function existeAlgumaVenda() {
  const { data, error } = await supabase.from("vendas").select("id").limit(1);
  if (error || !Array.isArray(data)) return { data: null, error: error ?? null };
  return { data: data.length > 0, error: null };
}

// O id da venda é texto livre no banco, e vai no endereço do pedido (rodada 291). O app
// e o delivery geram 36 letras, e desde a 20270411 o banco só aceita id novo neste formato.
const ID_NO_FORMATO = /^[A-Za-z0-9_-]{1,64}$/;
// O mais que um id fora do formato ocupa no endereço, com as aspas: o mesmo que um de 64
// letras. Com cem por pedido, o endereço fica abaixo de 8 mil letras.
const MAIOR_NO_ENDERECO = 70;

/** O texto entre aspas, como o PostgREST lê um valor de lista. O `.in` do cliente não escapa a aspa de dentro. */
const entreAspas = (texto) => `"${String(texto).replace(/["\\]/g, "\\$&")}"`;
const cabeNoEndereco = (valor) => new URLSearchParams([["", valor]]).toString().length - 1 <= MAIOR_NO_ENDERECO;

/**
 * As linhas de `tabela` das vendas pedidas. A venda antiga com id fora do formato vai num
 * pedido à parte, com o id escapado: no meio das outras, um id com aspa e parêntese
 * encerrava a lista antes da hora, e elas voltavam sem item e sem pagamento, sem erro. A de
 * id que não cabe no endereço fica sem as linhas dela, em vez de o servidor recusar tudo.
 */
async function lerLinhasDasVendas(tabela, colunas, vendaIds) {
  const ler = (ids, filtrar) => lerEmLotes(ids, (lote) => lerEmPaginas((de, ate) =>
    filtrar(supabase.from(tabela).select(colunas), lote).order("id", { ascending: true }).range(de, ate)));

  const noFormato = await ler(vendaIds.filter((id) => ID_NO_FORMATO.test(id)), (busca, lote) => busca.in("venda_id", lote));
  const outros = vendaIds.filter((id) => !ID_NO_FORMATO.test(id)).map(entreAspas).filter(cabeNoEndereco);
  if (noFormato.error || outros.length === 0) return noFormato;
  const foraDoFormato = await ler(outros, (busca, lote) => busca.filter("venda_id", "in", `(${lote.join(",")})`));
  return foraDoFormato.error ? foraDoFormato : { data: [...noFormato.data, ...foraDoFormato.data], error: null };
}

export function listarItensDasVendas(vendaIds) {
  return lerItens((colunas) => lerLinhasDasVendas("venda_itens", colunas, vendaIds));
}

export function listarPagamentosDasVendas(vendaIds) {
  return lerLinhasDasVendas("venda_pagamentos", COLUNAS_PAGAMENTO, vendaIds);
}

/**
 * Uma venda inteira, no formato que a tela usa. É o que o tempo real busca
 * quando outro aparelho grava ou cancela uma venda.
 * @returns {Promise<{data: object|null, error: any}>}
 */
export async function buscarVendaCompleta(vendaId) {
  const [cab, itens, pags] = await Promise.all([
    supabase.from("vendas").select(COLUNAS_VENDA).eq("id", vendaId).maybeSingle(),
    lerItens((colunas) => supabase.from("venda_itens").select(colunas).eq("venda_id", vendaId)),
    supabase.from("venda_pagamentos").select(COLUNAS_PAGAMENTO).eq("venda_id", vendaId),
  ]);
  const error = cab.error ?? itens.error ?? pags.error ?? null;
  if (error || !cab.data) return { data: null, error };
  return { data: montarVendaLegada({ venda: cab.data, itens: itens.data ?? [], pagamentos: pags.data ?? [] }), error: null };
}

/** Grava venda, itens e pagamentos nas tabelas normalizadas (ver `src/features/caixa/regras/vendas.js`). */
export function gravarVendaNormalizada(venda, opcoes) {
  return persistirVendaNormalizada(supabase, venda, opcoes);
}

/**
 * TD036, quarta parte (rodada 210): registra no banco a autorização do
 * desconto da venda `vendaId`, que ainda não foi gravada. A função confere
 * cargo, cadastro, mensalidade, os parâmetros como o validarAjuste e a senha
 * de gerente ou admin por último (com o limite de tentativas). Em `data`:
 * `{ autorizado: true, autorizado_por }`, ou, com a senha errada ou vazia,
 * `{ autorizado: false, recusa, mensagem }` (sem erro, para a tentativa contada
 * não ser desfeita). As outras recusas vêm em `error`. A venda com desconto só
 * é aceita pelo banco com esta autorização (migration 20270213).
 */
export async function autorizarDescontoNoBanco(vendaId, { modo, valor, base, senha }) {
  try {
    return await supabase.rpc("autorizar_desconto", {
      p_venda_id: vendaId,
      p_modo: modo,
      p_valor: valor,
      p_base: base,
      p_senha: senha,
    });
  } catch (error) {
    // O supabase-js resolve o erro em vez de rejeitar; se rejeitar, é recusa.
    return { data: null, error };
  }
}

/** Devolve as linhas marcadas: zero linhas é a RLS recusando em silêncio. */
export function marcarVendaCancelada(vendaId, { motivo, canceladaPor, canceladaEm }) {
  return supabase
    .from("vendas")
    .update({ cancelada: true, motivo_cancelamento: motivo, cancelada_por: canceladaPor, cancelada_em: canceladaEm })
    .eq("id", vendaId)
    .select("id");
}

/**
 * TD035 (rodada 205): cancela a venda inteira no banco, num passo só. A função
 * confere cargo, estabelecimento, mensalidade, motivo e a senha de gerente ou
 * admin (com o limite de tentativas da verificar_senha_admin), marca a venda e
 * cancela os lançamentos dela. Em `data`: `{ cancelada: true,
 * lancamentos_cancelados }`, ou, com a senha errada, `{ cancelada: false,
 * recusa: "senha_incorreta" }` (sem erro, para a tentativa contada não ser
 * desfeita). As outras recusas vêm em `error`.
 */
export function cancelarVendaNoBanco(vendaId, { motivo, senha }) {
  return supabase.rpc("cancelar_venda_fechada", { p_venda_id: vendaId, p_motivo: motivo, p_senha: senha });
}

/**
 * Rodada 295 (migration 20270412): cancela a venda como a cancelarVendaNoBanco
 * e, na mesma transação, devolve ao estoque só o que as baixas da própria venda
 * de fato tiraram do saldo, uma vez só. A resposta é a da cancelar_venda_fechada
 * mais `estoque`: `{ baixas_da_venda, devolvido, nao_saiu, a_conferir,
 * ja_devolvido, sem_baixa }`, ou `{ falhou: true }` quando a devolução falhou e
 * a venda ficou cancelada assim mesmo. Banco sem a 20270412: PGRST202.
 */
export function cancelarVendaDevolvendoEstoqueNoBanco(vendaId, { motivo, senha }) {
  return supabase.rpc("cancelar_venda_devolvendo_estoque", { p_venda_id: vendaId, p_motivo: motivo, p_senha: senha });
}

/**
 * Tempo real das vendas entre caixas. Desde a rodada 0.3 escuta `vendas`, que
 * é onde a venda é gravada (`sales` não recebe mais escrita). O aviso traz só
 * o cabeçalho: quem ouve busca a venda inteira com `buscarVendaCompleta`.
 * Devolve a função que cancela a assinatura.
 */
export function assinarVendas(aoMudar) {
  return assinarMudancas("vendas-realtime", { table: "vendas" }, aoMudar);
}
