// Comandas em aberto, tabela `pending` (ADR-015, tarefas 1.5 e 2.6 do plano
// de refatoração). Devolvem o `{ data, error }` do Supabase sem interpretar: o
// contexto decide o que é falha de rede (vai para a fila offline), coluna
// ausente (migration não aplicada) ou recusa.

import { supabase } from "@/lib/supabase";
import { assinarMudancas } from "@/lib/dados/tempoReal";
import { ehComandaDeDelivery } from "@/features/delivery/regras/espelhoDoDelivery";
import { CODIGO_SO_O_CAIXA_TIRA } from "@/features/comandas/regras/transferirItens";
import { filaOffline } from "@/lib/offline/filaApp";

const COLUNAS_COMANDA = "id,comanda,items,status,note,total,garcom,created_by,created_at,updated_at,mesa,apelido,cliente_id,cliente_nome";

/** Por que a operação está parada na fila: o banco só a aceita de quem é do caixa. */
export const MOTIVO_ESPERA_O_CAIXA = "espera_o_caixa";

/**
 * O banco não deixa o garçom apagar comanda nem tirar item já lançado (rodada 342, migration 20270521), e
 * nenhuma tela dele faz isso. A recusa só aparece no reenvio da fila sem internet, quando o caixa cobrou ou
 * transferiu, saiu, e um garçom entrou no mesmo aparelho. `guardarNaFila` é o destino que o reenvio já conhece
 * para o que só uma pessoa resolve: a operação fica na fila, parada, em vez de ser descartada com a venda por
 * entrar. Parada, ela não vai ao banco a cada passada, e não conta como "ainda vai subir": as comandas
 * continuam sendo relidas ao voltar para o app (ajuste 2 da revisão). Quem a solta é `soltarOQueEsperaOCaixa`.
 */
const esperaQuemPode = (resposta) => {
  const { error } = resposta ?? {};
  if (error?.code !== CODIGO_SO_O_CAIXA_TIRA) return resposta;
  const { code, message, details = null, hint = null } = error;
  return { ...resposta, error: { code, message, details, hint, guardarNaFila: true, motivoGuardada: MOTIVO_ESPERA_O_CAIXA } };
};

/**
 * Entrou no aparelho quem pode: o que esperava por ele volta a subir na próxima passada da fila.
 *
 * @param {string|null|undefined} tenant o estabelecimento de quem entrou: a operação de outro continua parada
 */
export function soltarOQueEsperaOCaixa(tenant) {
  if (!tenant) return;
  for (const op of filaOffline.listar()) {
    if (op.retida?.motivo === MOTIVO_ESPERA_O_CAIXA && op.__tenant === tenant) filaOffline.atualizarPorUid(op.uid, { retida: null });
  }
}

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
export async function apagarComanda(id) {
  const { data, error } = esperaQuemPode(await supabase.from("pending").delete().eq("id", id).select("id"));
  if (error) return { data, error };
  return Array.isArray(data) && data.length > 0 ? { data, error: null } : naoSaiu();
}

const naoSaiu = () => ({
  data: [],
  error: { code: COMANDA_NAO_APAGADA, message: "A comanda não saiu do banco: ela já não estava aberta, ou o banco não deixou apagar." },
});

/**
 * Apaga a comanda levando só o que quem apaga conhecia dela (rodada 342, ajuste 1 da revisão; função
 * excluir_comanda_conferida, migration 20270521). `linhas` vem de `linhasConhecidas`; `chave`, uma por
 * exclusão, faz a resposta que se perdeu não tirar mais nada na segunda vez. Se entrou item depois, a
 * comanda continua aberta só com ele, e volta em `sobrou`.
 */
export async function excluirComandaConferida(id, { linhas, chave }) {
  const { data, error } = esperaQuemPode(await supabase.rpc("excluir_comanda_conferida", { p_id: id, p_linhas: linhas, p_chave: chave }));
  // O app sobe antes da migration.
  if (error?.code === "PGRST202" || error?.code === "42883") return apagarComanda(id);
  if (error) return { data: null, error };
  if (data?.saiu === true) return { data: [{ id }], error: null };
  return data?.comanda?.id ? { data: [], error: null, sobrou: data.comanda } : naoSaiu();
}

const querSaberDaSobra = new Set();
/**
 * Avisa quando uma exclusão que esperou na fila deixou a comanda aberta, com o que entrou nela depois.
 * Quem fez a exclusão já a tinha tirado da tela, e o tempo real não põe de volta comanda que a tela não tem.
 *
 * @param {(aviso: { comanda: object, tenant: string|null }) => void} fn `tenant`: o da operação na fila
 * @returns {() => void} para de avisar
 */
export function aoSobrarComanda(fn) {
  querSaberDaSobra.add(fn);
  return () => { querSaberDaSobra.delete(fn); };
}

/**
 * As exclusões da fila que o banco já respondeu. O reenvio só tira da fila no fim da passada, e até lá a que
 * subiu continua na lista, na frente da segunda exclusão da mesma comanda.
 */
const respondidas = new Set();

/**
 * A exclusão que esperou na fila sem internet, no reenvio (`useDrenoFilaOffline`, que passa só o id). Ela
 * pode ter esperado horas: a que o caixa deixou num aparelho em que um garçom entrou só sobe quando um caixa
 * entrar de novo ali (GMC09). O que foi lançado na comanda nesse meio tempo não pode sair com a conta paga.
 * As linhas que o aparelho conhecia ficam na própria operação, que continua na fila até o reenvio terminar.
 * A operação guardada por uma versão antiga do app não as tem, e apaga como antes.
 *
 * A mesma comanda pode ter duas exclusões na fila: cobrada, ela voltou para a tela com o que entrou depois, e
 * foi cobrada de novo. O reenvio vai na ordem, então a da vez é a primeira que o banco ainda não respondeu
 * (ajuste 2 da revisão).
 */
export async function excluirComanda(id) {
  const daComanda = filaOffline.listar().filter((op) => op.tipo === "delete" && op.id === id && !op.retida);
  const faltam = daComanda.filter((op) => !respondidas.has(op.uid));
  const guardada = faltam[0] ?? daComanda[0];
  if (!Array.isArray(guardada?.linhas)) return apagarComanda(id);
  const resposta = await excluirComandaConferida(id, { linhas: guardada.linhas, chave: guardada.uid });
  if (!resposta.error) respondidas.add(guardada.uid);
  // Com outra exclusão da mesma comanda por subir, o que sobrou desta já foi cobrado também.
  if (resposta.sobrou && faltam.length <= 1) {
    for (const fn of querSaberDaSobra) fn({ comanda: resposta.sobrou, tenant: guardada.__tenant ?? null });
  }
  return resposta;
}

/**
 * TD013, gravação atômica dos itens: o Postgres lê, mescla e grava numa
 * transação só, com a linha travada (migration 20261202). `baseUids` são os
 * uids do snapshot de onde a tela derivou `items`.
 */
export async function gravarItensComanda({ id, items, baseUids, total }) {
  return esperaQuemPode(await supabase.rpc("gravar_itens_comanda", {
    p_id: id,
    p_items: items,
    p_base_uids: baseUids,
    p_total: total,
  }));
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
 * Rodada 342 (TD116): transfere itens lançados de uma comanda para outra num passo só, no banco (migration
 * 20270521). `destino` é `{ id }`, uma comanda aberta, ou `{ nome }`, uma nova. O garçom precisa da `senha`
 * de um gerente ou administrador, que o banco confere. `chave` é uma por folha aberta: se a resposta se
 * perde no caminho, a mesma chave devolve o que já aconteceu, sem transferir de novo.
 */
export function transferirItensNoBanco(origemId, { itens, destino, senha, aparelho, chave }) {
  return supabase.rpc("transferir_itens_comanda", {
    p_origem_id: origemId,
    p_itens: itens,
    p_destino_id: destino?.id ?? null,
    p_destino_nome: destino?.id ? null : destino?.nome ?? null,
    p_senha: senha ?? null,
    p_aparelho: aparelho,
    p_transferencia: chave,
  });
}

/**
 * Se o banco já tem a transferência. O app sobe antes da migration, e a folha não oferece um botão que
 * ainda não funciona. A coluna nasceu junto com a função, e ler uma coluna não faz nada.
 *
 * @returns {Promise<boolean|null>} null quando não deu para saber (sem internet)
 */
export async function bancoTransfereItens() {
  const { error } = await supabase.from("pending").select("itens_transferidos").limit(1);
  if (!error) return true;
  return error.code === "42703" ? false : null;
}

/**
 * As comandas como estão no banco, depois de uma resposta que se perdeu: as de `ids`, e as que guardam a
 * chave desta tentativa, que são a origem e o destino (a comanda nova, que a tela ainda não conhece).
 *
 * @returns {Promise<{ data: { comandas: object[], marcadas: object[] }|null, error: object|null }>}
 */
export async function relerDepoisDaTransferencia(ids, chave) {
  const ler = () => supabase.from("pending").select(COLUNAS_COMANDA);
  const [comandas, marcadas] = await Promise.all([
    ler().in("id", ids),
    ler().contains("itens_transferidos", JSON.stringify([{ chave }])),
  ]);
  const error = comandas.error ?? marcadas.error;
  if (error) return { data: null, error };
  return { data: { comandas: comandas.data ?? [], marcadas: marcadas.data ?? [] }, error: null };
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
