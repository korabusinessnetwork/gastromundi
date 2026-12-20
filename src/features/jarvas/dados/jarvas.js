import { supabase } from "@/lib/supabase";
import { reportarFalha } from "@/lib/observabilidade";
import { isErroDeRede } from "@/lib/offline/rede";

/**
 * Jarvas — camada transversal de IA (fase 1: infraestrutura).
 * Spec: docs/03_REGRAS_DE_NEGOCIO/JARVAS.md (decisão 010).
 *
 * Princípios (obrigatórios):
 * - Módulos EMITEM eventos; o Jarvas OBSERVA e devolve insight | alerta | sugestao.
 * - Toda saída é acionável e rastreável aos eventos-fonte (campo `origem`).
 * - Jarvas nunca executa ações sozinho — apenas sugere.
 * - Falha do Jarvas nunca bloqueia a operação (emissão é fire-and-forget).
 *
 * Requer a migração supabase/migrations/20260703_jarvas.sql aplicada.
 */

/**
 * Emite um evento para o Jarvas. Fire-and-forget — nunca awaitar,
 * nunca bloqueia nem quebra a ação principal (mesmo padrão de logger.js).
 *
 * @param {string} tipo       - verbo com namespace: "venda.finalizada", "caixa.fechado", "estoque.baixa"…
 * @param {string} modulo     - "pdv" | "caixa" | "pedidos" | "cozinha" | "estoque" | "financeiro" | "clientes"
 * @param {object} [payload]  - dados do evento (jsonb)
 * @param {string} [operatorId] - username de quem originou a ação
 */
export function emitirEvento(tipo, modulo, payload, operatorId) {
  void (async () => {
    try {
      const resultado = await supabase.from("jarvas_eventos").insert({
        tipo: String(tipo),
        modulo: String(modulo),
        payload: payload ?? {},
        operator_id: operatorId ? String(operatorId) : null,
      });
      relatarRecusaDoEvento(String(tipo), resultado?.error);
    } catch {
      // intencionalmente silencioso — Jarvas nunca bloqueia a operação
    }
  })();
}

// E-6 do raio-x: o supabase-js não lança quando o banco recusa o evento (RLS,
// coluna, mensalidade), ele devolve `{ error }`, e a recusa sumia sem rastro.
// Agora ela vai para o relato de falhas UMA vez por sessão para cada tipo de
// evento e código de recusa, só com o código e a mensagem: nada do payload,
// que pode ter valor de venda, e nada do `details`, onde o Postgres repete a
// linha recusada. Falha de rede é o fluxo esperado sem internet e não é bug.
const recusasJaRelatadas = new Set();

function relatarRecusaDoEvento(tipo, error) {
  if (!error || isErroDeRede(error)) return;
  const marca = `${tipo}|${error.code ?? error.message ?? "?"}`;
  if (recusasJaRelatadas.has(marca)) return;
  recusasJaRelatadas.add(marca);
  reportarFalha({ code: error.code, message: error.message }, { acao: "emitirEvento", tipo });
}

/**
 * Registra uma saída do Jarvas (usado pelo motor de análise).
 * Sugestão sem ação clara não deve ser registrada (spec).
 *
 * @param {object} insight
 * @param {"insight"|"alerta"|"sugestao"} insight.tipo
 * @param {"info"|"warning"|"danger"} [insight.severidade]
 * @param {"operacional"|"estrategico"} [insight.visibilidade]
 * @param {string} insight.modulo
 * @param {string} insight.titulo
 * @param {string} insight.descricao
 * @param {{label: string, tipo: string, params?: object}} [insight.acao]
 * @param {{evento_ids?: number[], dados?: object}} [insight.origem] - rastreabilidade (obrigatória na prática)
 * @returns {Promise<{data: object|null, error: object|null}>}
 */
export async function registrarInsight(insight) {
  const { data, error } = await supabase
    .from("jarvas_insights")
    .insert({
      tipo: insight.tipo,
      severidade: insight.severidade ?? "info",
      visibilidade: insight.visibilidade ?? "operacional",
      modulo: insight.modulo,
      titulo: insight.titulo,
      descricao: insight.descricao,
      acao: insight.acao ?? null,
      origem: insight.origem ?? {},
    })
    .select("id, tipo, severidade, titulo, status, created_at")
    .single();
  return { data, error };
}

/**
 * Busca insights para exibição (mais recentes primeiro).
 * RLS já filtra visibilidade estratégica por role.
 *
 * @param {object} [opts]
 * @param {string|string[]} [opts.status] - default: ["novo", "lido"]
 * @param {string} [opts.modulo]
 * @param {number} [opts.limite] - default 50
 * @returns {Promise<{data: object[]|null, error: object|null}>}
 */
export async function buscarInsights({ status = ["novo", "lido"], modulo, limite = 50 } = {}) {
  // Sem `origem` (M-6 do raio-x): o painel não usa, e era ela que pesava (a
  // lista de produtos de cada aviso de estoque, até 12 KB por aviso).
  let query = supabase
    .from("jarvas_insights")
    .select(
      "id, tipo, severidade, visibilidade, modulo, titulo, descricao, acao, status, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(limite);

  query = Array.isArray(status) ? query.in("status", status) : query.eq("status", status);
  if (modulo) query = query.eq("modulo", modulo);

  const { data, error } = await query;
  return { data, error };
}

/** O aviso que ainda está no sino; os outros status já foram resolvidos. */
const STATUS_ABERTOS = ["novo", "lido"];

/**
 * Atualiza o status de um insight (lido | descartado | executado),
 * registrando quem e quando (auditoria da spec).
 *
 * Só mexe em aviso ainda aberto (ajuste 1 da revisão da rodada 219): o painel
 * pode estar mostrando um aviso que o Jarvas já encerrou ("resolvido" ou
 * "substituido"). Sem o filtro, "Marcar como lido" reabria o aviso, ou batia
 * no índice de um aberto por situação (23505); e "descartar" punha a espera
 * de 7 dias num aviso que já não existia. Com 0 linhas, devolve `data` nulo e
 * nenhum erro.
 *
 * @param {string} id
 * @param {"lido"|"descartado"|"executado"} status
 * @param {string} operatorId - username de quem agiu
 * @returns {Promise<{data: object|null, error: object|null}>}
 */
export async function atualizarStatusInsight(id, status, operatorId) {
  const { data, error } = await supabase
    .from("jarvas_insights")
    .update({
      status,
      status_por: operatorId ? String(operatorId) : null,
      status_em: new Date().toISOString(),
    })
    .eq("id", id)
    .in("status", STATUS_ABERTOS)
    .select("id, status")
    .maybeSingle();
  return { data, error };
}

// ── Um aviso por situação (rodada 219) ──────────────────────────────
// O motor decide em src/features/jarvas/regras/avisosJarvas.js se cada aviso
// entra, atualiza o que já está aberto ou fica quieto. Estas funções só leem e
// gravam.

/**
 * O que a decisão de repetição precisa saber dos avisos: os abertos, os
 * resolvidos desde `desdeIso` e o convite de começar a controlar o estoque
 * (que, recusado, não volta nunca). Só a chave, a lista de ids da situação e
 * o texto, para comparar: nada do detalhe de cada produto, que era o JSON que
 * o motor baixava inteiro a cada análise (M-6 do raio-x).
 *
 * Três leituras simples em paralelo, nos formatos de filtro que o app já usa
 * (status, data e chave do JSON com `eq`), juntadas pelo id. Qualquer uma que
 * falhe devolve o erro: sem a lista inteira, o motor não analisa.
 *
 * @param {{desdeIso: string, limite?: number}} opts
 * @returns {Promise<{data: object[]|null, error: object|null}>}
 */
export async function buscarAvisosParaRepeticao({ desdeIso, limite = 500 }) {
  const colunas = "id, status, status_em, created_at, titulo, descricao, severidade, chave:origem->>chave, itens:origem->itens";
  const base = () => supabase.from("jarvas_insights").select(colunas);
  const respostas = await Promise.all([
    base().in("status", STATUS_ABERTOS).order("created_at", { ascending: false }).limit(limite),
    base().gte("status_em", desdeIso).order("status_em", { ascending: false }).limit(limite),
    base().eq("origem->>chave", "estoque:convite").limit(20),
  ]);
  const falha = respostas.find((r) => r?.error);
  if (falha) return { data: null, error: falha.error };
  const porId = new Map();
  for (const r of respostas) for (const aviso of r?.data ?? []) porId.set(aviso.id, aviso);
  return { data: [...porId.values()], error: null };
}

/**
 * Atualiza um aviso ainda aberto. Se alguém resolveu entre a leitura e esta
 * gravação, o filtro de status não deixa reabrir o que a pessoa fechou.
 */
export async function atualizarAviso(id, campos) {
  const { data, error } = await supabase
    .from("jarvas_insights")
    .update(campos)
    .eq("id", id)
    .in("status", STATUS_ABERTOS)
    .select("id");
  return { data, error };
}

/**
 * Encerra avisos abertos cuja situação sumiu ("resolvido", pelo Jarvas). Não
 * é "executado" nem "descartado": ninguém agiu, então não segura a próxima vez.
 */
export async function encerrarAvisos(ids, status = "resolvido") {
  if (!Array.isArray(ids) || ids.length === 0) return { data: [], error: null };
  const { data, error } = await supabase
    .from("jarvas_insights")
    .update({ status, status_por: "Jarvas", status_em: new Date().toISOString() })
    .in("id", ids)
    .in("status", STATUS_ABERTOS)
    .select("id");
  return { data, error };
}

/**
 * Alerta imediato de estoque pela função do banco (M-3 do raio-x, migration
 * 20270219): aceita qualquer cargo do estabelecimento, só com os tipos
 * conhecidos, e o texto é montado no banco com o nome do produto e de quem
 * vendeu tirados do próprio banco. Devolve o que o banco fez ("gravado",
 * "ja_aberto", "segurado", "nao_controlado"...). Antes desta função, a regra do
 * banco recusava o alerta quando quem vendia era o caixa.
 *
 * @param {"oversell"|"minimo"|"baixa_falhou"|"baixa_sistemica"} tipo
 * @param {object} dados - ids e quantidades, nunca texto de tela
 */
export function registrarAlertaEstoqueNoBanco(tipo, dados) {
  return supabase.rpc("jarvas_registrar_alerta_estoque", { p_tipo: tipo, p_dados: dados ?? {} });
}

/**
 * Já existe aviso aberto com esta chave? Lê só o id. É a repetição do caminho
 * de antes da 20270219, no lugar dos 200 avisos com JSON que cada item vendido
 * baixava (M-6 do raio-x).
 */
export async function buscarAvisoAbertoPorChave(chave) {
  const { data, error } = await supabase
    .from("jarvas_insights")
    .select("id")
    .eq("origem->>chave", chave)
    .in("status", STATUS_ABERTOS)
    .limit(1);
  return { existe: !error && Array.isArray(data) && data.length > 0, error: error ?? null };
}
