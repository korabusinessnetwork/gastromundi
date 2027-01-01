// Comandas em aberto, tabela `pending` (ADR-015, tarefas 1.5 e 2.6 do plano
// de refatoração). Devolvem o `{ data, error }` do Supabase sem interpretar: o
// contexto decide o que é falha de rede (vai para a fila offline), coluna
// ausente (migration não aplicada) ou recusa.

import { supabase } from "@/lib/supabase";
import { assinarMudancas } from "@/lib/dados/tempoReal";
import { totalItensAtivos } from "@/features/comandas/regras/comandaItens";
import { CODIGO_SO_O_CAIXA_TIRA } from "@/features/comandas/regras/transferirItens";
import { MOTIVO_ESPERA_O_CAIXA, clienteEsperaAConta, esperaOCaixa, faltaRefazer, semAMarcaDaConta, vezesQueEsperou } from "@/features/comandas/regras/comandasDaFila";
import { comASoltaJaFeita, refazerGravacaoQueEsperou } from "@/features/comandas/regras/gravacaoQueEsperou";
import { COMANDA_FECHADA } from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { COLUNAS_COMANDA } from "@/features/comandas/dados/comandaPorNumero";
import { esperaOPassoAnterior } from "@/features/comandas/regras/transferenciaNaFila";
import { destinoRecusou, esperar, semAComanda } from "@/features/comandas/dados/comandaQueSaiu";
import { recusaPelaMensalidade } from "@/features/caixa/regras/esperaDaFila";
import { assinaturaAtivaNoBanco } from "@/features/assinatura/dados/assinatura";
import { separarCampos, COLUNAS_REPLAY_PENDING } from "@/lib/camposPermitidos";
import { filaOffline } from "@/lib/offline/filaApp";
import { isErroDeRede } from "@/lib/offline/rede";

export { MOTIVO_ESPERA_O_CAIXA };
export { buscarComandaAbertaPorNumero } from "@/features/comandas/dados/comandaPorNumero";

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
 * @returns {object[]} as soltas agora, para a tela, que mostrava as comandas sem elas
 */
export function soltarOQueEsperaOCaixa(tenant) {
  if (!tenant) return [];
  const soltas = filaOffline.listar().filter((op) => esperaOCaixa(op) && op.__tenant === tenant);
  for (const solta of soltas) {
    filaOffline.atualizarPorUid(solta.uid, { retida: null });
    // Ela sobe antes do que foi lançado na comanda enquanto esperava, e isso partiu da lista sem ela.
    const ops = filaOffline.listar();
    const depois = ops.slice(ops.findIndex(({ uid }) => uid === solta.uid) + 1).filter((op) => op.tipo === "update_itens" && op.id === solta.id);
    filaOffline.atualizarVarios(new Map(depois.map((op) => [op.uid, comASoltaJaFeita(op, solta) ?? {}])));
  }
  return soltas.map((op) => ({ ...op, retida: null }));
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

/**
 * A mudança numa comanda que já saiu das abertas volta sem erro e sem mudar nada (rodada 348): `count` diz quantas
 * linhas mudaram, e zero é ela.
 */
export function atualizarComanda(id, campos) {
  return supabase.from("pending").update(campos, { count: "exact" }).eq("id", id);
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
 * E quando o banco não aceita deste login o que a tela já mostrava feito: a comanda está como veio (rodada 348).
 *
 * @param {(aviso: { comanda: object, tenant: string|null, parada?: string }) => void} fn `tenant`: o da operação na fila.
 *   `parada`: o uid da que vai esperar o caixa, e que não vale para a tela
 * @returns {() => void} para de avisar
 */
export function aoSobrarComanda(fn) {
  querSaberDaSobra.add(fn);
  return () => { querSaberDaSobra.delete(fn); };
}

/** A operação que o banco não aceitou deste login vai esperar o caixa: a tela volta a mostrar a comanda como o banco a tem. */
const comoEstaNoBanco = async ({ uid, id, __tenant = null }, resposta) => {
  if (resposta.error?.motivoGuardada !== MOTIVO_ESPERA_O_CAIXA) return resposta;
  const { data: comanda } = await supabase.from("pending").select(COLUNAS_COMANDA).eq("id", id).maybeSingle();
  if (comanda) for (const fn of querSaberDaSobra) fn({ comanda, tenant: __tenant, parada: uid });
  return resposta;
};

/**
 * A exclusão que esperou na fila sem internet, no reenvio (`useDrenoFilaOffline`). Ela pode ter esperado horas: a
 * que o caixa deixou num aparelho em que um garçom entrou só sobe quando um caixa entrar de novo ali (GMC09). O que
 * foi lançado na comanda nesse meio tempo não pode sair com a conta paga: vão as linhas que o aparelho conhecia,
 * guardadas na própria operação. A guardada por uma versão antiga do app não as tem, e apaga como antes.
 *
 * Recebe a operação, e não o id: a mesma comanda pode ter duas exclusões na fila (cobrada, ela voltou para a tela
 * com o que entrou depois, e foi cobrada de novo), e cada uma sobe com as linhas e a chave dela.
 *
 * @param {{ uid: string, id: string, linhas?: object[], __tenant?: string|null }} op
 */
export async function excluirComanda(op) {
  const naFila = () => filaOffline.listar();
  // Sem a trava entre abas do navegador, outra aba pode ter mandado esta operação e tirado da fila no meio desta
  // passada. Não há mais o que apagar: a comanda que está lá agora é a do cliente seguinte (ajuste 3 da revisão).
  // Nem a que esvaziaria a origem de uma transferência que não aconteceu (rodada 348). E a conta cobrada depois de uma
  // transferência, da comanda que perde os itens ou da que os recebe, sai depois dela, e do que foi lançado nesse meio tempo: na
  // frente, o que já foi pago voltaria para a comanda.
  if (!naFila().some(({ uid }) => uid === op.uid)) return { data: [], error: null };
  if (esperaOPassoAnterior(op, naFila())) return esperar(ESPERA_O_PASSO);
  if (!Array.isArray(op.linhas)) return comoEstaNoBanco(op, await apagarComanda(op.id));
  const resposta = await excluirComandaConferida(op.id, { linhas: op.linhas, chave: op.uid });
  // Antes de avisar: do que sobrou, a tela não tira a conta outra vez.
  if (!resposta.error) filaOffline.atualizarPorUid(op.uid, { subiu: true });
  if (resposta.sobrou) {
    // Com outra exclusão da mesma comanda atrás desta, o que sobrou já foi cobrado também.
    const agora = naFila();
    const cobradaDeNovo = agora.slice(agora.findIndex(({ uid }) => uid === op.uid) + 1).some((o) => o.tipo === "delete" && o.id === op.id);
    if (!cobradaDeNovo) for (const fn of querSaberDaSobra) fn({ comanda: resposta.sobrou, tenant: op.__tenant ?? null });
  }
  return comoEstaNoBanco(op, resposta);
}

/**
 * TD013, gravação atômica dos itens: o Postgres lê, mescla e grava numa
 * transação só, com a linha travada (migration 20261202). `baseUids` são os
 * uids do snapshot de onde a tela derivou `items`.
 *
 * `data` nulo, sem erro, não é gravado: o banco não achou a comanda, que já saiu das abertas (rodada 348). Quem chama
 * confere o que houve (`dados/comandaQueSaiu.js`).
 */
export async function gravarItensComanda({ id, items, baseUids, total }) {
  const vao = semAMarcaDaConta(items, filaOffline.listar(), id);
  const mudou = Array.isArray(vao) && vao.some((i, n) => i !== items[n]);
  return esperaQuemPode(await supabase.rpc("gravar_itens_comanda", {
    p_id: id,
    p_items: vao,
    p_base_uids: baseUids,
    p_total: mudou && total != null ? totalItensAtivos(vao) : total,
  }));
}

/** A recusa que tira a operação da fila: não é a rede, nem a mensalidade, nem algo que espera uma pessoa. */
const recusadaDeVez = (error) => Boolean(error) && !isErroDeRede(error) && !error.manterNaFila && !error.guardarNaFila
  && !error.pararNaMensalidade && !recusaPelaMensalidade(error);
const ESPERA_O_PASSO = "uma gravação de antes desta comanda ainda não teve resposta";

/**
 * A operação que o banco aceitou fica anotada nela mesma (`subiu`). Ela só sai da fila no fim da passada, e até lá não vai de
 * novo, não segura as de trás e não conta mais na tela: o que outro aparelho mudar depois dela é o que vale.
 */
const anotarSeSubiu = ({ uid }, resposta) => {
  if (!resposta.error) filaOffline.atualizarPorUid(uid, { subiu: true });
  return resposta;
};

const querSaberDoQueGravou = new Set();
/**
 * Avisa o que o banco gravou quando uma operação de itens da fila sobe. Nem sempre é o que ela pedia: ele mescla o que outro
 * aparelho fez, e a tela ficava com o pedido até outra coisa mexer na comanda (rodada 348).
 *
 * @param {(aviso: { id: string, items: object[], total: number|null, tenant: string|null }) => void} fn
 * @returns {() => void} para de avisar
 */
export function aoGravarDaFila(fn) {
  querSaberDoQueGravou.add(fn);
  return () => { querSaberDoQueGravou.delete(fn); };
}

/**
 * O reenvio dos itens. A operação é lida da fila na hora, e não da lista do começo da passada: uma transferência que não
 * aconteceu pode ter mudado esta, ou tirado ela dali (rodada 348, ajuste 3 da revisão). As de uma comanda sobem na ordem, e
 * os passos de uma transferência também (`esperaOPassoAnterior`).
 *
 * @param {object} daPassada a operação `update_itens` da fila
 */
export async function reenviarItensComanda(daPassada) {
  const ops = filaOffline.listar();
  const naFila = ops.find(({ uid }) => uid === daPassada.uid);
  const { transferencia } = daPassada;
  if (naFila?.subiu || (transferencia && !naFila)) return { error: null };
  if (naFila && esperaOPassoAnterior(naFila, ops)) return esperar(ESPERA_O_PASSO);
  const op = naFila ?? daPassada;
  const { gravado, ...resposta } = await enviarItensDaFila(op);
  if (transferencia?.papel === "destino" && recusadaDeVez(resposta.error)) return destinoRecusou(op, resposta);
  anotarSeSubiu(op, resposta);
  if (gravado) for (const fn of querSaberDoQueGravou) fn({ id: op.id, ...gravado, tenant: op.__tenant ?? null });
  return comoEstaNoBanco(op, resposta);
}

/**
 * Itens lançados sem internet, no reenvio da fila (rodada 0.4, D-05): sobem pela mesma função que mescla no banco, com
 * os itens que a tela conhecia como base. Assim o que outro aparelho lançou nesse meio tempo fica na conta.
 *
 * A que esperou o caixa (rodada 342, ajuste 3) guardou a lista de horas atrás, e as que vinham atrás dela já subiram:
 * é refeita sobre a comanda de agora, para tirar só o que ela tirou. A refeita fica na fila antes de ir ao banco, e
 * uma vez só por espera: se a resposta se perde, a mesma lista vai de novo, e nada sai duas vezes.
 *
 * A comanda que outro aparelho já fechou não recebe nada, e o pedido não sai da fila calado (rodada 348): `semAComanda`.
 *
 * @param {object} op a operação `update_itens` da fila
 * @returns {Promise<{ error: object|null, gravado?: { items: object[], total: number|null } }>} `gravado`: a comanda como ficou
 */
async function enviarItensDaFila(op) {
  let gravacao = op;
  if (faltaRefazer(op)) {
    const { data, error } = await lerItensDaComanda(op.id);
    if (error) return { error };
    const refeita = refazerGravacaoQueEsperou(op, data?.items);
    if (refeita) {
      gravacao = { ...op, ...refeita };
      filaOffline.atualizarPorUid(op.uid, { ...refeita, refeitaNaEspera: vezesQueEsperou(op) });
    }
  }
  const { items, baseUids = [], total = null } = gravacao;
  const res = await gravarItensComanda({ id: op.id, items, baseUids, total });
  let error = res?.error ?? null;
  let achou = res?.data != null;
  // Banco sem a função (migration 20261202 não aplicada): grava como antes.
  if (error?.code === "PGRST202" || error?.code === "42883") {
    let count;
    ({ error, count } = await atualizarComanda(op.id, { items, ...(total == null ? {} : { total }) }));
    achou = count !== 0;
  }
  if (error) return { error };
  if (!achou) return semAComanda(gravacao);
  const { items: ficaram, total: ficou = null } = res?.data ?? {};
  const gravado = Array.isArray(ficaram) ? { items: ficaram, total: ficou } : null;
  const { campos } = separarCampos(op.resto ?? {}, COLUNAS_REPLAY_PENDING);
  if (Object.keys(campos).length === 0) return { error: null, gravado };
  const { error: naoMudou = null } = await atualizarComanda(op.id, { ...campos, updated_at: new Date().toISOString() });
  return { error: naoMudou, gravado };
}

/**
 * A mudança de mesa, de nome ou de cliente feita sem internet, no reenvio da fila. A das versões antigas do app levava
 * também a lista inteira de itens, e na comanda que já fechou ela não pode sair calada (rodada 348). A fila mora no
 * navegador, que deixa qualquer um editá-la: os campos são filtrados outra vez na saída. O cliente vinculado depois de uma
 * conta paga aqui espera por ela (`clienteEsperaAConta`).
 *
 * @param {object} op a operação `update` da fila
 */
export async function reenviarMudancaDaComanda(op) {
  if (op.subiu) return { error: null };
  const ops = filaOffline.listar();
  const antes = ops.slice(0, Math.max(0, ops.findIndex(({ uid }) => uid === op.uid)));
  if (clienteEsperaAConta(op.changes, antes, op.id, op.__tenant)) return esperar(ESPERA_O_PASSO);
  const { campos } = separarCampos(op.changes, COLUNAS_REPLAY_PENDING);
  const { error, count } = await atualizarComanda(op.id, campos);
  return anotarSeSubiu(op, error || count !== 0 ? { error: error ?? null } : await semAComanda(op));
}

/**
 * Manda agora, na ordem, o que este aparelho fez numa comanda e ainda está na fila (`porSubirDaComanda`), sem esperar
 * a passada de cada minuto (rodada 342, ajuste 3). Cada uma sai da fila quando o banco responde. A que falhar, por
 * qualquer motivo, fica com as seguintes para o reenvio de sempre, que é quem decide o destino da recusa. Antes da
 * primeira, a mesma pergunta que ele faz: com a mensalidade em atraso, o banco devolve a gravação sem erro e sem gravar.
 * A da comanda que já fechou fica guardada para o aviso, e não segura as outras (rodada 348).
 *
 * @param {object[]} ops
 * @param {{ continuar?: () => boolean }} [quem] `continuar`: quem começou ainda está aqui, com o login dele
 * @returns {Promise<boolean>} nenhuma ficou por mandar
 */
export async function enviarOpsDaComanda(ops, { continuar = () => true } = {}) {
  const { data: emDia, error: semResposta } = await assinaturaAtivaNoBanco();
  if (emDia === false || isErroDeRede(semResposta)) return false;
  for (const op of ops) {
    if (!continuar()) return false;
    // Como está na fila agora: a mesa pode ter mudado com o envio em curso (rodada 347).
    const { error } = await reenviarOpDaComanda(filaOffline.listar().find((atual) => atual.uid === op.uid) ?? op);
    if (error?.motivoGuardada === COMANDA_FECHADA) continue;
    if (error) return false;
    filaOffline.removerPorUid(new Set([op.uid]));
  }
  return true;
}

const reenviarOpDaComanda = (op) => {
  if (op.tipo === "insert") return regravarComanda(op.payload);
  if (op.tipo === "update_itens") return reenviarItensComanda(op);
  return reenviarMudancaDaComanda(op);
};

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
