// Comandas em aberto, tabela `pending` (ADR-015, tarefas 1.5 e 2.6 do plano
// de refatoração). Devolvem o `{ data, error }` do Supabase sem interpretar: o
// contexto decide o que é falha de rede (vai para a fila offline), coluna
// ausente (migration não aplicada) ou recusa.

import { supabase } from "@/lib/supabase";
import { assinarMudancas } from "@/lib/dados/tempoReal";
import { ehComandaDeDelivery } from "@/features/delivery/regras/espelhoDoDelivery";

export function listarComandas(colunas) {
  return supabase.from("pending").select(colunas).order("created_at", { ascending: false });
}

export function inserirComanda(linha) {
  return supabase.from("pending").insert(linha);
}

/**
 * Reenvio da fila offline: por id, para reenviar não duplicar. Comanda que já
 * chegou ao banco fica como está (rodada 0.4, D-05): regravar por cima apagaria
 * o que outro aparelho lançou nela depois.
 */
export function regravarComanda(linha) {
  return supabase.from("pending").upsert(linha, { onConflict: "id", ignoreDuplicates: true });
}

export function atualizarComanda(id, campos) {
  return supabase.from("pending").update(campos).eq("id", id);
}

/** Código do erro da exclusão que não tirou nenhuma linha do banco. */
export const COMANDA_NAO_APAGADA = "comanda_nao_apagada";

/**
 * Apaga a comanda e confere se alguma linha saiu (rodada 220, E-3 do raio-x do
 * Jarvas). É a exceção do "sem interpretar" deste arquivo: o DELETE de um id
 * que o banco não tem (a comanda do quadrado vazio, que só existe na tela; a
 * que outro aparelho já tirou; a barrada pela regra da mensalidade) volta sem
 * erro e sem linha, e quem chamava registrava um cancelamento que não
 * aconteceu. Zero linhas volta com `error.code === COMANDA_NAO_APAGADA`; a
 * recusa do banco e a falha de rede passam como vieram.
 */
export async function excluirComanda(id) {
  const { data, error } = await supabase.from("pending").delete().eq("id", id).select("id");
  if (error) return { data, error };
  if (!Array.isArray(data) || data.length === 0) {
    return {
      data: [],
      error: { code: COMANDA_NAO_APAGADA, message: "A comanda não saiu do banco: ela já não estava aberta, ou o banco não deixou apagar." },
    };
  }
  return { data, error: null };
}

/**
 * TD013, gravação atômica dos itens: o Postgres lê, mescla e grava numa
 * transação só, com a linha travada (migration 20261202). `baseUids` são os
 * uids do snapshot de onde a tela derivou `items`.
 */
export function gravarItensComanda({ id, items, baseUids, total }) {
  return supabase.rpc("gravar_itens_comanda", {
    p_id: id,
    p_items: items,
    p_base_uids: baseUids,
    p_total: total,
  });
}

/**
 * TD036 (rodada 207): cancela a comanda inteira com a senha de gerente ou admin
 * conferida no banco, no mesmo passo (migration 20270209). O banco marca os
 * itens, guarda quem autorizou, arquiva e tira a comanda das abertas.
 */
export function cancelarComandaNoBanco(id, { motivo, senha }) {
  return supabase.rpc("cancelar_comanda", {
    p_comanda_id: id,
    p_motivo: motivo,
    p_senha: senha,
  });
}

/**
 * TD036 (rodada 207): cancela itens já lançados com a senha conferida no banco,
 * no mesmo passo. `itens` é a lista de `{ uid, qty }` (ou `{ indice, name,
 * price, qty }` para linha antiga sem uid). Devolve a lista e o total gravados.
 */
export function cancelarItensNoBanco(id, { itens, motivo, senha }) {
  return supabase.rpc("cancelar_itens_comanda", {
    p_comanda_id: id,
    p_itens: itens,
    p_motivo: motivo,
    p_senha: senha,
  });
}

/**
 * As comandas inteiras canceladas desde `desdeIso`, para o Saldo do dia. Vem do
 * arquivo das comandas, que todo login do estabelecimento lê (só o próprio,
 * pela RLS), e não do registro de atividades, que o caixa não lê. Só os itens,
 * que já guardam motivo, quem cancelou e quem autorizou.
 */
export function listarComandasCanceladasDesde(desdeIso) {
  return supabase.from("comandas_arquivadas")
    .select("id,comanda,arquivada_em,itens:dados->items")
    .eq("dados->>status", "cancelada")
    .gte("arquivada_em", desdeIso);
}

/** Os itens como estão no banco agora, para mesclar com a edição local. */
export function lerItensDaComanda(id) {
  return supabase.from("pending").select("items").eq("id", id).maybeSingle();
}

// ── Trava de edição (uma pessoa por vez numa comanda) ─────────────────

/**
 * Pega a trava se ela está livre, já é de `usuario`, ou venceu antes de
 * `limiteExpiradaIso`. Sem linha de volta quer dizer que outra pessoa segura.
 */
export function adquirirTravaDaComanda(id, { usuario, nome, agoraIso, limiteExpiradaIso }) {
  return supabase.from("pending")
    .update({ editando_por: usuario, editando_nome: nome, editando_desde: agoraIso })
    .eq("id", id)
    .or(`editando_por.is.null,editando_por.eq.${usuario},editando_desde.lt.${limiteExpiradaIso}`)
    .select("id,editando_por,editando_nome,editando_desde")
    .maybeSingle();
}

export function lerDonoDaTrava(id) {
  return supabase.from("pending").select("editando_nome,editando_por,editando_desde").eq("id", id).maybeSingle();
}

/** Só solta a trava que é de `usuario`. */
export function liberarTravaDaComanda(id, usuario) {
  return supabase.from("pending")
    .update({ editando_por: null, editando_nome: null, editando_desde: null })
    .eq("id", id)
    .eq("editando_por", usuario);
}

/**
 * Tempo real das comandas entre o garçom e o caixa. `aoMudar` recebe o payload
 * do postgres_changes. Devolve a função que cancela a assinatura.
 */
export function assinarComandas(aoMudar) {
  return assinarMudancas("pending-realtime", { table: "pending" }, aoMudar);
}

const COLUNAS_COMANDA = "id,comanda,items,status,note,total,garcom,created_by,created_at,updated_at,mesa,apelido,cliente_id,cliente_nome";

/**
 * A comanda aberta com este número, se existir (rodada 1.3 da revisão, D-09).
 * O PDV confere antes de gravar a comanda que acabou de abrir: outro aparelho
 * pode ter aberto o mesmo número no meio tempo.
 *
 * O espelho do pedido do delivery (`ehComandaDeDelivery`) não conta: ele se
 * chama "Delivery <n>" ou "Retirada <n>", e a comanda digitada no salão com
 * esse nome mandava os itens para ele, que o banco não deixa mudar (20270513).
 * Por isso a leitura traz as abertas com o número e pula o espelho aqui, em vez
 * de pedir uma só (integração das rodadas 330 a 336, resíduo 6 da rodada 335).
 *
 * @returns {Promise<{ data: object|null, error: object|null }>}
 */
export async function buscarComandaAbertaPorNumero(numero) {
  const { data, error } = await supabase.from("pending").select(COLUNAS_COMANDA)
    .eq("comanda", String(numero)).neq("status", "closed");
  if (error) return { data: null, error };
  return { data: (Array.isArray(data) ? data : []).find((c) => !ehComandaDeDelivery(c)) ?? null, error: null };
}
