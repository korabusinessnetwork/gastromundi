// ──────────────────────────────────────────────────────────────────
// deliveryPedidos — OPERAÇÃO do delivery (Fase 4).
//
// O pedido que o cliente enviou pela vitrine (Fase 3) já foi gravado
// pelo backend (RPC criar_pedido_delivery, migration 20260804) em
// `delivery_pedidos` (histórico próprio do delivery) e espelhado em
// `pending` (Realtime) para a Cozinha/caixa consumirem. Aqui o
// dono/operador ACOMPANHA e TOCA esse pedido até a entrega.
//
// IMPORTANTE (dinheiro): esta camada só mexe no CICLO DE VIDA do
// pedido (`delivery_pedidos.status`). Ela NUNCA cria uma venda:
//   • Addon (tem PDV): a venda é fechada na frente de caixa (a comanda
//     "Delivery NNN" nasce em `pending`). Relatórios leem `sales` — a
//     `delivery_pedidos` é só rastreio, não entra na receita → sem
//     contagem dupla.
//   • Standalone (só delivery): não há caixa; a própria `delivery_pedidos`
//     é o registro do pedido.
//
// Puras (dinheiro/status/formatos) nascem com teste — deliveryPedidos.test.js.
// Nunca faz select * em tabela sensível (CLAUDE.md): campos explícitos.
// ──────────────────────────────────────────────────────────────────
import { supabase } from "@/lib/supabase";
import { logAction } from "@/features/auditoria/dados/logger";
import { formatarReais } from "@/lib/dinheiro";
import { hojeLocalISO } from "@/utils/datas";
import { lerComSessaoConferida } from "@/lib/dados/leituraConferida";
import { CARGOS_QUE_COMECAM, STATUS_AGENDADO, diaEHoraDoPedido, ordenarPorHorario, textoDoHorario } from "../regras/agendamento";

export { formatarReais };

// Fluxo de status do delivery. A coluna `status` é text livre (sem CHECK
// no banco), então o fluxo é definido AQUI, na única fonte de verdade do
// front. Ordem = avanço natural do pedido. O 'agendado' (20270420) vem antes e
// fica de fora: só sai dele por comecarPedidoAgendado, que cria a comanda.
export const STATUS_FLUXO = ["recebido", "em_preparo", "saiu_entrega", "entregue"];

// 'cancelado' fica fora do fluxo (terminal, desvio) — some do avanço normal.
export const STATUS_CANCELADO = "cancelado";

const ROTULOS = {
  agendado:     "Agendado",
  recebido:     "Novo pedido",
  em_preparo:   "Em preparo",
  saiu_entrega: "Saiu para entrega",
  entregue:     "Entregue",
  cancelado:    "Cancelado",
};

// Rótulo do BOTÃO que leva o pedido ao próximo estado (linguagem do dia a
// dia, não jargão — Princípio nº 1). null quando não há próximo passo.
const ACOES = {
  recebido:     "Aceitar e preparar",
  em_preparo:   "Saiu para entrega",
  saiu_entrega: "Confirmar entrega",
};

// Pedido de retirada (rodada 291, QA de 24/12/2026, g7): o status no banco é
// o mesmo da entrega (o trigger de transição não muda), mas quem vem buscar é
// o cliente. "Saiu para entrega" vira "Pronto para retirar", e o último passo
// é confirmar a retirada.
const ROTULOS_RETIRADA = {
  saiu_entrega: "Pronto para retirar",
  entregue:     "Retirado",
};

const ACOES_RETIRADA = {
  em_preparo:   "Pronto para retirar",
  saiu_entrega: "Confirmar retirada",
};

/** O cliente vem buscar o pedido na loja? */
export function ehRetirada(pedidoOuTipo) {
  const tipo = typeof pedidoOuTipo === "string" ? pedidoOuTipo : pedidoOuTipo?.tipo_entrega;
  return tipo === "retirada";
}

/**
 * Rótulo humano de um status (fallback: o próprio código). Com o tipo do
 * pedido, a retirada ganha os nomes dela.
 */
export function statusLabel(status, tipoEntrega) {
  if (ehRetirada(tipoEntrega) && ROTULOS_RETIRADA[status]) return ROTULOS_RETIRADA[status];
  return ROTULOS[status] || String(status ?? "—");
}

/** Chave de cor (do design system C.*) por status — quem chama resolve a cor. */
export function statusCor(status) {
  switch (status) {
    case "recebido":     return "blue";
    case "em_preparo":   return "amber";
    case "saiu_entrega": return "accent";
    case "entregue":     return "green";
    case "cancelado":    return "red";
    default:             return "muted";
  }
}

/** Status é terminal (não avança mais)? entregue e cancelado são. */
export function ehTerminal(status) {
  return status === "entregue" || status === STATUS_CANCELADO;
}

/** Próximo status no fluxo, ou null se terminal / desconhecido. */
export function proximoStatus(status) {
  const i = STATUS_FLUXO.indexOf(status);
  if (i < 0 || i >= STATUS_FLUXO.length - 1) return null;
  return STATUS_FLUXO[i + 1];
}

/**
 * Rótulo do botão de avançar, ou null quando não há avanço possível. Com o
 * tipo do pedido, a retirada ganha os botões dela.
 */
export function rotuloAcao(status, tipoEntrega) {
  if (ehRetirada(tipoEntrega) && ACOES_RETIRADA[status]) return ACOES_RETIRADA[status];
  return ACOES[status] || null;
}

/** Só dá pra cancelar enquanto não chegou ao fim (nem já cancelado). */
export function podeCancelar(status) {
  return !ehTerminal(status);
}

/**
 * Uma transição de status é válida? Fonte de verdade única do fluxo,
 * espelhada pelo trigger BEFORE UPDATE em delivery_pedidos (migration
 * 20260815 — guarda de segurança no banco). Aqui serve à PREVENÇÃO DE
 * ERRO no front (Princípio nº 1): barrar antes do round-trip.
 *
 *   • de terminal (entregue/cancelado) → nada avança (não ressuscita);
 *   • cancelar é permitido de qualquer não-terminal;
 *   • avançar só um passo no STATUS_FLUXO (sem pular etapa);
 *   • mesmo → mesmo é no-op válido (edição de outros campos).
 *
 * @param {string} de status atual
 * @param {string} para status desejado
 * @returns {boolean}
 */
export function transicaoValida(de, para) {
  if (!de || !para) return false;
  if (de === para) return true;
  if (ehTerminal(de)) return false;
  if (para === STATUS_CANCELADO) return true;
  return proximoStatus(de) === para;
}

/**
 * Agrupa a lista de pedidos por status, na ordem do fluxo + cancelado no
 * fim. Retorna [{ chave, status, label, pedidos }] — só colunas com pedido,
 * para a tela não virar um mar de vazios.
 *
 * Os agendados vêm antes, do horário mais próximo para o mais distante (rodada
 * 300 da main). A retirada pronta tem coluna própria, "Pronto para retirar", logo
 * depois de "Saiu para entrega" (rodada 291): o pedido que espera o cliente no
 * balcão não está na rua. `chave` é única por coluna; `status` é o do banco.
 */
export function agruparPorStatus(pedidos) {
  const lista = Array.isArray(pedidos) ? pedidos : [];
  const statusDe = (p) => p?.status ?? "recebido";
  const colunas = [];
  for (const status of [STATUS_AGENDADO, ...STATUS_FLUXO, STATUS_CANCELADO]) {
    if (status === STATUS_AGENDADO) {
      colunas.push({
        chave: status,
        status,
        label: "Agendados",
        pedidos: ordenarPorHorario(lista.filter((p) => statusDe(p) === status)),
      });
      continue;
    }
    if (status === "saiu_entrega") {
      colunas.push({
        chave: status,
        status,
        label: statusLabel(status),
        pedidos: lista.filter((p) => statusDe(p) === status && !ehRetirada(p)),
      });
      colunas.push({
        chave: "pronto_para_retirar",
        status,
        label: statusLabel(status, "retirada"),
        pedidos: lista.filter((p) => statusDe(p) === status && ehRetirada(p)),
      });
      continue;
    }
    colunas.push({
      chave: status,
      status,
      label: statusLabel(status),
      pedidos: lista.filter((p) => statusDe(p) === status),
    });
  }
  return colunas.filter((col) => col.pedidos.length > 0);
}

/** Monta o resumo de endereço em uma linha, pulando pedaços vazios. */
export function resumoEndereco(pedido) {
  if (!pedido) return "";
  const partes = [
    pedido.endereco,
    pedido.complemento_endereco,
    pedido.bairro,
    // A cidade fecha a linha porque bairro de nome comum não diz de qual
    // cidade é — "Centro" sozinho manda o entregador adivinhar. Pedido
    // antigo não tem o campo e a linha sai como sempre saiu.
    pedido.cidade,
  ]
    .map((p) => (typeof p === "string" ? p.trim() : ""))
    .filter(Boolean);
  return partes.join(" · ");
}

// Máscara e dígitos de telefone moram em src/lib/telefone.js — regra única,
// a mesma que o cadastro de cliente usa para validar. Reexportadas aqui para
// quem já importava deste módulo.
export { apenasDigitosTelefone, formatarTelefone } from "@/lib/telefone";

// O link do WhatsApp (wa.me) é puro e mora em regras/whatsapp.js desde a
// rodada 250, junto com o do botão "Falar com a loja". Reexportado aqui para
// quem já importava deste módulo.
import { linkWhatsApp } from "../regras/whatsapp";
export { linkWhatsApp };

/**
 * Rótulo humano da forma de pagamento. Com `cartaoTipo` ('credito' ou
 * 'debito', gravado desde a 20270204), o cartão diz qual é; pedido antigo e
 * os totais por forma dos relatórios continuam com "Cartão na entrega".
 * Com `tipoEntrega` 'retirada', o cartão é pago "na retirada", no balcão.
 */
export function formatarFormaPagamento(forma, cartaoTipo, tipoEntrega) {
  const onde = tipoEntrega === "retirada" ? "na retirada" : "na entrega";
  switch (forma) {
    case "dinheiro": return "Dinheiro";
    case "pix":      return "Pix";
    case "cartao":
      if (cartaoTipo === "credito") return `Cartão de crédito ${onde}`;
      if (cartaoTipo === "debito") return `Cartão de débito ${onde}`;
      return `Cartão ${onde}`;
    default:         return "—";
  }
}

/**
 * A forma de pagamento no meio de uma frase de mensagem ao cliente: "em
 * dinheiro", "no Pix", "no cartão de crédito". Vazio quando a forma é
 * desconhecida, para a frase sair sem ela em vez de sair com um traço.
 */
export function pagamentoNaFrase(forma, cartaoTipo) {
  switch (forma) {
    case "dinheiro": return "em dinheiro";
    case "pix":      return "no Pix";
    case "cartao":
      if (cartaoTipo === "credito") return "no cartão de crédito";
      if (cartaoTipo === "debito") return "no cartão de débito";
      return "no cartão";
    default:         return "";
  }
}

/**
 * Resumo de pagamento pronto pra tela: forma + troco (só dinheiro) +
 * lembrete de maquininha (só cartão). Ex.: "Dinheiro · troco p/ R$ 50,00".
 */
export function resumoPagamento(pedido) {
  if (!pedido) return "—";
  const partes = [formatarFormaPagamento(pedido.forma_pagamento, pedido.cartao_tipo, pedido.tipo_entrega)];
  if (pedido.forma_pagamento === "dinheiro" && Number(pedido.troco_para) > 0) {
    partes.push(`troco p/ ${formatarReais(pedido.troco_para)}`);
  }
  if (pedido.forma_pagamento === "cartao" && pedido.levar_maquininha) {
    partes.push("levar maquininha");
  }
  return partes.join(" · ");
}


/**
 * "há X" desde created_at, em linguagem curta (agora / 5 min / 2 h / 1 d).
 * `agora` injetável para teste determinístico.
 */
export function tempoDecorrido(createdAt, agora = new Date()) {
  if (!createdAt) return "";
  const t = new Date(createdAt).getTime();
  if (Number.isNaN(t)) return "";
  const diffMs = agora.getTime() - t;
  if (diffMs < 0) return "agora";
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  return `${d} d`;
}

// ── I/O (Supabase) — admin lê/escreve direto; RLS RESTRICTIVE isola o tenant ──

// Campos explícitos (nunca select * em tabela sensível — CLAUDE.md).
const CAMPOS_PEDIDO =
  "id,numero,cliente_nome,cliente_telefone,cep,bairro,endereco,complemento_endereco," +
  "subtotal,taxa_entrega,total,forma_pagamento,cartao_tipo,troco_para,levar_maquininha,status,pending_id," +
  "entregador_id,valor_entregador,entregador_pago_em,tipo_entrega,created_at,updated_at," +
  "agendado_para,comecar_em";

// O que o aviso de quem começa o agendado sem abrir o Delivery mostra: quem é,
// para quando é, e o telefone, para combinar quando algo acabou. Sem o endereço.
const CAMPOS_AGENDADO = "id,numero,cliente_nome,cliente_telefone,total,tipo_entrega,status,created_at,agendado_para,comecar_em";

const CAMPOS_ITEM = "id,produto_id,combo_id,nome,qtd,preco_unit,complementos,obs,escolhas_texto";

// Colunas que nascem numa migration, da mais nova para a mais velha: a
// 20270420 (o pedido agendado) e a 20270204 (cartao_tipo e escolhas_texto). A
// Vercel publica o front a cada push na main, e a migration é aplicada no
// Supabase depois, à mão: nesse intervalo o PostgREST recusa a consulta inteira
// por causa de uma coluna que ainda não existe, e o painel ficaria sem pedido
// nenhum. Com a recusa 42703 (coluna inexistente), a leitura é refeita sem as
// colunas de cada migration, uma por vez, e o pedido aparece como aparecia antes
// dela.
const COLUNAS_POR_MIGRATION = [
  ["agendado_para", "comecar_em"],
  ["cartao_tipo", "escolhas_texto"],
];

export function semColunasNovas(campos, colunas) {
  return campos.split(",").filter((c) => !colunas.includes(c)).join(",");
}

export function ehColunaInexistente(error) {
  return error?.code === "42703";
}

async function lerComColunasNovas(consultar, campos) {
  let resposta = await consultar(campos);
  for (const colunas of COLUNAS_POR_MIGRATION) {
    if (!ehColunaInexistente(resposta?.error)) break;
    const menos = semColunasNovas(campos, colunas);
    if (menos === campos) continue;
    campos = menos;
    resposta = await consultar(campos);
  }
  return resposta;
}

/**
 * Lista os pedidos de delivery do tenant (recente → antigo). A RLS já
 * filtra por tenant. Nunca lança: erro vira { data: [], error }.
 *
 * Com `encerradosDesde` (a lista ao vivo do painel, que fica carregada em
 * qualquer tela do app), traz todo pedido em andamento, de qualquer data, e
 * os entregues e cancelados só a partir daquele instante (a janela mora em
 * regras/janelaDoQuadro.js): sem isso a lista crescia com todo o histórico e
 * era relida inteira a cada pedido novo. Sem o parâmetro (Fechamento,
 * relatório), traz todo o histórico, menos o agendado que ainda não começou:
 * ele não é pedido em andamento nem dinheiro até alguém começar o preparo.
 *
 * @param {{ encerradosDesde?: string|null }} [opcoes]
 */
export async function listarPedidosDelivery({ encerradosDesde = null } = {}) {
  try {
    const { data, error } = await lerComColunasNovas((campos) => {
      let consulta = supabase.from("delivery_pedidos").select(campos);
      if (encerradosDesde) {
        consulta = consulta.or(`status.not.in.(entregue,cancelado),created_at.gte."${encerradosDesde}"`);
      } else {
        consulta = consulta.neq("status", STATUS_AGENDADO);
      }
      return consulta.order("created_at", { ascending: false });
    }, CAMPOS_PEDIDO);
    if (error) return { data: [], error };
    return { data: data ?? [], error: null };
  } catch (error) {
    return { data: [], error };
  }
}

/**
 * Só os pedidos agendados que ninguém começou, para os dias em que a loja não
 * abre (useDiasFechados), que dizem quantos já estão marcados para o dia.
 * Nunca lança: erro vira { data: [], error }.
 *
 * A resposta só vale com a sessão do estabelecimento da tela, e a vazia, com
 * prova (rodada 236): sem sessão, com a de outra loja aberta em outra aba ou com a
 * mensalidade bloqueada, o banco responde sem erro, e a tela diria que não há
 * pedido marcado quando não conferiu.
 *
 * @param {string|null|undefined} tenantId o estabelecimento aberto na tela
 */
export async function listarPedidosAgendados(tenantId) {
  const { data, error } = await lerComSessaoConferida(
    () => supabase
      .from("delivery_pedidos")
      .select(CAMPOS_AGENDADO)
      .eq("status", STATUS_AGENDADO)
      .order("created_at", { ascending: false }),
    tenantId,
    { cargos: CARGOS_QUE_COMECAM },
  );
  // O banco de antes da 20270420 não tem as colunas, nem pedido agendado.
  if (ehColunaInexistente(error)) return { data: [], error: null };
  return { data: data ?? [], error };
}

/** Um pedido inteiro, pelo id, ou null. Nunca lança. */
export async function carregarPedido(pedidoId) {
  try {
    const { data, error } = await lerComColunasNovas((campos) => supabase
      .from("delivery_pedidos")
      .select(campos)
      .eq("id", pedidoId)
      .maybeSingle(), CAMPOS_PEDIDO);
    return { data: data ?? null, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Leitura de segurança, leve: existe pedido criado DEPOIS de `desde`? Serve
 * para o pedido que chegou com o tempo real caído (Wi-Fi que piscou,
 * computador que hibernou) não ficar invisível: a cada minuto pergunta só
 * isto, um id, em vez de reler a lista inteira. Sem `desde`, pergunta se
 * existe algum (a lista ao vivo sempre manda um marco, o de
 * marcoDaLeituraDeSeguranca). Nunca lança.
 *
 * @param {string|null} desde a partir de quando perguntar (texto ISO)
 * @returns {Promise<{ novo: boolean, error: object|null }>}
 */
export async function haPedidoNovoDesde(desde) {
  try {
    let consulta = supabase.from("delivery_pedidos").select("id");
    if (desde) consulta = consulta.gt("created_at", desde);
    const { data, error } = await consulta.limit(1);
    if (error) return { novo: false, error };
    return { novo: Array.isArray(data) && data.length > 0, error: null };
  } catch (error) {
    return { novo: false, error };
  }
}

/** Quantos ids de pedido vão em cada leitura das vendas canceladas. */
export const LOTE_DE_PEDIDOS_DAS_VENDAS = 100;

/**
 * As vendas do delivery que foram canceladas no caixa (rodada 291, QA g3).
 * O Fechamento do delivery cruza cada pedido entregue com a venda dele
 * (`vendas.delivery_pedido_id`): a venda cancelada sai do vendido e aparece
 * à parte. O pedido continua entregue, porque a entrega aconteceu.
 *
 * Recortada pelos pedidos que o Fechamento leu (ajuste da rodada 291, ponto 4
 * da revisão): antes lia toda venda cancelada do delivery desde sempre, sem
 * ordem, e o teto de linhas do PostgREST (1000) cortava a lista em ordem
 * qualquer numa loja com histórico; a venda cancelada que ficasse de fora
 * voltava a contar como vendida. Agora pergunta só pelos ids pedidos, em
 * lotes de até 100 (a venda do pedido é única, UNIQUE em
 * `delivery_pedido_id`, então cada lote devolve no máximo 100 linhas), em
 * ordem. Sem id, não pergunta.
 *
 * A RLS de `vendas` deixa caixa, gerente e administrador. Campos explícitos
 * (CLAUDE.md). Nunca lança; na falha de qualquer lote, `data: []` com o erro,
 * e quem chama não pode tratar isso como "nada foi cancelado".
 *
 * @param {Array<string|number>} pedidoIds - os pedidos entregues lidos
 * @returns {Promise<{ data: Array<object>, error: object|null }>} as linhas com
 *   id, delivery_pedido_id, total, motivo_cancelamento e cancelada_em
 */
export async function listarVendasCanceladasDoDelivery(pedidoIds) {
  const ids = [...new Set((Array.isArray(pedidoIds) ? pedidoIds : []).filter((id) => id != null).map(String))];
  if (ids.length === 0) return { data: [], error: null };
  const lotes = [];
  for (let i = 0; i < ids.length; i += LOTE_DE_PEDIDOS_DAS_VENDAS) {
    lotes.push(ids.slice(i, i + LOTE_DE_PEDIDOS_DAS_VENDAS));
  }
  try {
    const respostas = await Promise.all(lotes.map((lote) => supabase
      .from("vendas")
      .select("id, delivery_pedido_id, total, motivo_cancelamento, cancelada_em")
      .eq("cancelada", true)
      .in("delivery_pedido_id", lote)
      .order("delivery_pedido_id", { ascending: true })));
    const falha = respostas.find((r) => r?.error);
    if (falha) return { data: [], error: falha.error };
    return { data: respostas.flatMap((r) => (Array.isArray(r?.data) ? r.data : [])), error: null };
  } catch (error) {
    return { data: [], error };
  }
}

/**
 * Itens de um pedido (carregados sob demanda quando o operador abre o
 * cartão — evita puxar item de todo pedido de uma vez). Campos explícitos.
 */
export async function carregarItensPedido(pedidoId) {
  if (!pedidoId) return { data: [], error: null };
  try {
    const { data, error } = await lerComColunasNovas((campos) => supabase
      .from("delivery_pedido_itens")
      .select(campos)
      .eq("pedido_id", pedidoId)
      .order("id", { ascending: true }), CAMPOS_ITEM);
    if (error) return { data: [], error };
    return { data: data ?? [], error: null };
  } catch (error) {
    return { data: [], error };
  }
}

/**
 * Quem está operando, para o registro: aceita o login em texto (como era) ou o
 * usuário da sessão ({ username, name, role }). Pura.
 *
 * @param {string|{username?: string, name?: string, role?: string}|null|undefined} operador
 * @returns {{ id: string|null, name: string|null, role: string|null }}
 */
export function quemOpera(operador) {
  if (operador && typeof operador === "object") {
    return {
      id: operador.username ?? null,
      name: operador.name ?? operador.username ?? null,
      role: operador.role ?? null,
    };
  }
  return { id: operador ?? null, name: operador ?? null, role: null };
}

/**
 * A frase do registro da troca de etapa, como aparece em Logs: "Pedido
 * 261224-011: Saiu para entrega para Entregue". Na retirada, com os nomes da
 * retirada. Pura.
 */
export function fraseDaTrocaDeEtapa({ numero, de, para, tipoEntrega }) {
  const quem = numero != null && String(numero).trim() ? `Pedido ${numero}` : "Pedido";
  const para_ = statusLabel(para, tipoEntrega);
  return de ? `${quem}: ${statusLabel(de, tipoEntrega)} para ${para_}` : `${quem}: ${para_}`;
}

const MSG_NAO_ENCONTRADO = "Não foi possível atualizar este pedido (não encontrado ou sem permissão).";
export const MSG_MUDOU_EM_OUTRO_APARELHO =
  "Este pedido mudou em outro aparelho. Atualize a lista e confira em que etapa ele está.";

/**
 * O que a tela diz quando a troca de etapa falha: o pedido que mudou em outro
 * aparelho diz isso; o resto, o texto de sempre da tela. Pura.
 */
export function mensagemFalhaNaTroca(error, padrao) {
  return error?.message === MSG_MUDOU_EM_OUTRO_APARELHO ? MSG_MUDOU_EM_OUTRO_APARELHO : padrao;
}

/**
 * Avança/muda o status de um pedido. Admin escreve direto (RLS RESTRICTIVE).
 * `updated_at` é tocado para o realtime/histórico. Nunca lança.
 *
 * `contexto` (opcional, retrocompatível): { de, operador, numero, tipoEntrega }.
 *
 * Com `de` (a etapa que a tela viu), a troca só vale se o pedido ainda está
 * nela (rodada 291, QA g24): com o mesmo pedido aberto em duas abas, a
 * segunda não regrava a troca. Se o pedido já está na etapa pedida, é sucesso
 * (`jaEstava: true`) e não há registro novo; se está noutra, o erro diz que
 * ele mudou em outro aparelho.
 *
 * O registro em operator_logs (fire-and-forget, nunca bloqueia; ver
 * DELIVERY.md §Auditoria) leva a frase legível, o nome e o cargo de quem
 * mudou, e só é escrito quando a etapa mudou de fato.
 */
export async function atualizarStatusPedido(pedidoId, novoStatus, contexto = {}) {
  if (!pedidoId || !novoStatus) {
    return { data: null, error: new Error("Pedido ou status ausente.") };
  }
  const de = contexto?.de;
  // Prevenção de erro (Princípio nº 1): se o chamador informa o status
  // atual (`contexto.de`), barra transição inválida antes do round-trip —
  // erro humano em vez de esperar a rejeição do trigger. Retrocompatível:
  // sem `de`, segue direto e o trigger (20260815) continua sendo a guarda.
  if (de && !transicaoValida(de, novoStatus)) {
    return {
      data: null,
      error: new Error("Essa mudança de status não é permitida para este pedido."),
    };
  }
  try {
    const agora = new Date().toISOString();
    const { data, error } = await lerComColunasNovas((campos) => {
      let q = supabase
        .from("delivery_pedidos")
        .update({ status: novoStatus, updated_at: agora })
        .eq("id", pedidoId);
      // Só troca se ainda está na etapa que a tela viu. No Postgres, o
      // segundo UPDATE simultâneo reavalia o filtro depois do primeiro e não
      // acha a linha.
      if (de) q = q.eq("status", de);
      return q.select(campos).maybeSingle();
    }, CAMPOS_PEDIDO);
    if (error) return { data: null, error };
    // DL2: supabase-js não lança quando o UPDATE não bate em nenhuma
    // linha (pedido de outro tenant sob a RLS RESTRICTIVE, ou id que já
    // não existe mais) — vem sem `error`, mas `data: null` (maybeSingle).
    // Sem essa checagem o operador via "atualizado" no toast enquanto o
    // status no banco não mudou nada — sucesso falso. Trata como erro
    // pro chamador não seguir como se a transição tivesse acontecido.
    if (!data) {
      if (!de) return { data: null, error: new Error(MSG_NAO_ENCONTRADO) };
      // Com `de`, a linha pode existir e só não estar mais naquela etapa:
      // relê para saber se outra aba já fez a mesma troca.
      const atual = await lerComColunasNovas((campos) => supabase
        .from("delivery_pedidos")
        .select(campos)
        .eq("id", pedidoId)
        .maybeSingle(), CAMPOS_PEDIDO);
      if (atual.error || !atual.data) return { data: null, error: new Error(MSG_NAO_ENCONTRADO) };
      if (atual.data.status === novoStatus) return { data: atual.data, error: null, jaEstava: true };
      return { data: null, error: new Error(MSG_MUDOU_EM_OUTRO_APARELHO) };
    }
    // Registro da troca (fire-and-forget, nunca bloqueia). Mesma etapa de
    // antes e de agora não é troca.
    if (de !== novoStatus) {
      const quem = quemOpera(contexto?.operador);
      const numero = contexto?.numero ?? data?.numero ?? null;
      const tipoEntrega = contexto?.tipoEntrega ?? data?.tipo_entrega;
      logAction(quem.id, "delivery:status", {
        msg: fraseDaTrocaDeEtapa({ numero, de, para: novoStatus, tipoEntrega }),
        name: quem.name,
        role: quem.role,
        pedido_id: pedidoId,
        numero,
        de: de ?? null,
        para: novoStatus,
      });
    }
    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fecha o pedido entregue como VENDA, com registro próprio de delivery
 * (`vendas.origem = 'delivery'`).
 *
 * Antes, quem registrava a venda do delivery era o PDV: o espelho em
 * `pending` aparecia na lista de comandas e o caixa o fechava como se
 * fosse uma mesa. Isso poluía a tela de quem atende no salão — ninguém
 * vai servir aquela comanda — e fazia a venda de delivery nascer
 * indistinguível de uma venda de balcão, sem como separar quanto o
 * delivery vendeu.
 *
 * Venda, itens e pagamento entram JUNTOS ou não entram: por isso é uma
 * RPC, e não três gravações daqui. A aba fechando no meio deixaria uma
 * venda sem itens no relatório — dinheiro registrado sem lastro.
 *
 * Idempotente no servidor: o mesmo pedido devolve sempre a mesma venda
 * (`ja_existia: true`), então clique duplo, eco do realtime e operador
 * voltando na tela não rendem venda dobrada.
 *
 * Desde a 20270205 a RPC também lança a receita no Financeiro, na mesma
 * transação. Desde a 20270306 ela baixa o estoque também, na mesma
 * transação, e responde `estoque_com_a_venda: true` com as `baixas` (saldo de
 * antes, de depois e mínimo) e as `falhas` quando a venda nasce nesta
 * chamada. Banco entre a 20270205 e a 20270306: em vez disso devolve em
 * `estoque` a lista do que sai do estoque (ver regras/estoqueDoDelivery.js),
 * que o aparelho baixa; com `ja_existia: true` a lista não vem, e é isso que
 * impede a segunda baixa.
 *
 * @param {string} pedidoId
 * @returns {Promise<{data: {venda_id: string, ja_existia: boolean, estoque_com_a_venda?: boolean, baixas?: Array<object>, falhas?: Array<object>, estoque?: Array<object>}|null, error: object|null}>}
 */
export async function registrarVendaDelivery(pedidoId) {
  if (!pedidoId) return { data: null, error: new Error("Pedido ausente.") };
  try {
    const { data, error } = await supabase.rpc("registrar_venda_delivery", {
      p_pedido_id: pedidoId,
    });
    if (error) return { data: null, error };
    if (!data?.ok) {
      return { data: null, error: new Error("Não foi possível registrar a venda deste pedido.") };
    }
    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * O que a tela diz quando a venda do pedido não pôde ser registrada na
 * entrega, pelo motivo que o servidor deu (20270205). O pedido continua na
 * etapa em que estava em todos os casos. Pura.
 *
 * @param {{ code?: string, message?: string }|null} error
 */
export function mensagemFalhaNaVenda(error) {
  const codigo = error?.code;
  if (codigo === "42501" && /mensalidade/i.test(String(error?.message ?? ""))) {
    return "A loja está bloqueada pela mensalidade, e a venda deste pedido não foi registrada. Regularize a assinatura e confirme a entrega de novo.";
  }
  if (codigo === "42501") {
    return "Seu usuário não pode confirmar a entrega. Peça para alguém do caixa ou da gerência confirmar.";
  }
  if (codigo === "55000") {
    return "Este pedido ainda não saiu para entrega. Atualize a tela e confira em que etapa ele está.";
  }
  return "Não foi possível registrar a venda deste pedido. Ele continua em rota, tente de novo.";
}

/**
 * O pedido de delivery é do delivery: ele não é uma comanda do salão.
 * O espelho em `pending` existe para a COZINHA ler e a impressora
 * imprimir — não para o garçom atender nem para o caixa fechar.
 *
 * O espelho é a linha que a RPC pública `criar_pedido_delivery` grava, e
 * só ela: o carimbo `created_by = 'delivery'`, nenhum garçom e o id
 * `'dlv_' || uuid` (todas as versões da RPC, desde a 20260804). O carimbo
 * sozinho não basta (integração da rodada 298, segurança S-1 da rodada
 * 299): a comanda do salão grava em `created_by` o LOGIN de quem abriu
 * (usePdv, useMobilePage), e o funcionário com o login "delivery" tinha as
 * comandas dele tomadas por espelho. O garçom também não basta: a comanda do
 * salão grava o nome de quem abriu, mas o banco aceita nome vazio no cadastro.
 * O id fecha: o app abre a comanda do salão com crypto.randomUUID, ninguém o
 * digita, e nenhuma gravação do app muda id, garcom ou created_by de uma
 * comanda aberta (COLUNAS_ESCRITA_PENDING). Desde a migration 20270513 (rodada
 * 335, TD092) o banco também confere, para quem grava pelo app (o login do
 * estabelecimento e o visitante), pela API ou não: recusa a comanda nova com
 * o id `dlv_`, o garçom, o autor ou o id trocados numa comanda `dlv_`, o id
 * `dlv_` dado a uma comanda do salão e qualquer mudança na lista de itens de
 * uma comanda `dlv_` (regravar a lista igual passa). Só as funções do servidor
 * criam o espelho. O autor `delivery` sozinho continua livre no banco (a comanda do salão de quem já tinha esse
 * login, que agora é reservado). O nome da comanda ("Delivery <n>",
 * "Retirada <n>") não entra: ele é digitado à mão no salão.
 * Pura, sem leitura extra.
 *
 * @param {object} comanda - linha de `pending`
 */
export function ehComandaDeDelivery(comanda) {
  return comanda?.created_by === "delivery"
    && !comanda.garcom
    && typeof comanda.id === "string"
    && comanda.id.startsWith("dlv_");
}

/** As comandas do salão — sem os espelhos do delivery. Pura. */
export function comandasDoSalao(pendentes) {
  return (pendentes ?? []).filter((c) => !ehComandaDeDelivery(c));
}

/**
 * A mensagem de confirmação que o estabelecimento manda ao ACEITAR o
 * pedido. Pura — é ela que os testes conferem, não o link.
 *
 * Por que no aceite e não no envio: o cliente já viu "Pedido enviado!" na
 * tela dele. O que ele ainda não sabe é se a loja VIU e vai fazer. É essa
 * a angústia dos primeiros minutos, e é isso que a mensagem responde.
 *
 * Curta de propósito: quem lê está no celular esperando comida, não
 * conferindo nota fiscal. Número do pedido (para ele responder citando),
 * o que vai chegar, quanto custa, e como recebe.
 *
 * @param {object} pedido - linha de delivery_pedidos
 * @param {{nome?: string, tempoPreparo?: number}} loja
 * @param {Array} itens - linhas de delivery_pedido_itens (opcional)
 * @returns {string}
 */
export function mensagemPedidoAceito(pedido, loja = {}, itens = []) {
  const nome = String(loja?.nome ?? "").trim();
  const cliente = String(pedido?.cliente_nome ?? "").trim();
  const retirada = pedido?.tipo_entrega === "retirada";
  const preparo = Math.round(Number(loja?.tempoPreparo) || 0);

  // Saudação com o primeiro nome quando há: é a diferença entre parecer um
  // robô e parecer o restaurante da esquina.
  const saudacao = cliente ? `Oi, ${cliente.split(" ")[0]}!` : "Oi!";
  // "Aqui é da equipe <loja>" serve a qualquer nome de loja: "Aqui é do"
  // errava o gênero de metade delas ("Aqui é do Pizzaria Bella").
  const linhas = [`${saudacao} ${nome ? `Aqui é da equipe ${nome}.` : "Tudo certo por aqui."}`];
  linhas.push("");
  // O pedido agendado promete a hora marcada, e não o tempo de preparo. Enquanto
  // ninguém começou, a mensagem também não diz que começou.
  const marcado = textoDoHorario(diaEHoraDoPedido(pedido), hojeLocalISO());
  linhas.push(
    pedido?.status === STATUS_AGENDADO
      ? `Seu pedido *${pedido?.numero ?? ""}* está agendado para ${marcado}.`
      : `Recebemos seu pedido *${pedido?.numero ?? ""}* e já começamos a preparar.`,
  );

  if (marcado) {
    if (pedido.status !== STATUS_AGENDADO) linhas.push(`Ele está marcado para ${marcado}.`);
  } else if (preparo > 0) {
    linhas.push(
      retirada
        ? `Fica pronto para retirar em cerca de ${preparo} min.`
        : `Deve chegar em cerca de ${preparo} min.`,
    );
  }

  // O que foi pedido, conferível. É aqui que o cliente pega o item trocado
  // ANTES de a comida sair — corrigir na cozinha custa um refazer; corrigir
  // na porta custa a entrega inteira e o cliente.
  const listados = listarItensParaMensagem(itens);
  if (listados.length > 0) {
    linhas.push("");
    linhas.push("*Seu pedido:*");
    for (const linha of listados) linhas.push(linha);
  }

  linhas.push("");
  const comoPaga = pagamentoNaFrase(pedido?.forma_pagamento, pedido?.cartao_tipo);
  linhas.push(
    comoPaga
      ? `Total: ${formatarReais(pedido?.total)}, a pagar ${comoPaga} ${retirada ? "na retirada" : "na entrega"}.`
      : `Total: ${formatarReais(pedido?.total)}.`,
  );
  if (pedido?.forma_pagamento === "dinheiro" && Number(pedido?.troco_para) > 0) {
    linhas.push(`Levamos troco para ${formatarReais(pedido.troco_para)}.`);
  }

  if (retirada) {
    linhas.push("");
    linhas.push("É retirada no local, avisamos assim que estiver pronto.");
  } else {
    // O endereço volta escrito para o cliente CONFERIR. Entrega errada
    // quase nunca é o entregador que se perdeu: é o número que saiu torto
    // no formulário, e ninguém mais olhou para ele.
    const onde = resumoEndereco(pedido);
    if (onde) {
      linhas.push("");
      linhas.push(`*Entrega em:* ${onde}`);
      linhas.push("Se algo estiver errado no endereço, é só responder aqui.");
    }
  }

  return linhas.join("\n").trim();
}

/**
 * Os itens do pedido em linhas de mensagem. Uma linha por item, com a
 * quantidade na frente e os complementos escolhidos logo abaixo — é como
 * a pessoa confere o que pediu sem abrir o site de novo.
 *
 * Preço por linha NÃO entra: o total já vai na mensagem, e repetir valor
 * item a item transforma a confirmação numa nota fiscal que ninguém lê.
 *
 * @param {Array<{nome?: string, qtd?: number, complementos?: Array, obs?: string}>} itens
 * @returns {string[]}
 */
export function listarItensParaMensagem(itens) {
  return (Array.isArray(itens) ? itens : [])
    .filter((i) => i && String(i.nome ?? "").trim())
    .map((i) => {
      const qtd = Math.max(1, Number(i.qtd) || 1);
      let linha = `• ${qtd}× ${String(i.nome).trim()}`;
      const escolhas = textoDasEscolhas(i);
      if (escolhas) linha += `\n   ${escolhas}`;
      const obs = String(i.obs ?? "").trim();
      if (obs) linha += `\n   _${obs}_`;
      return linha;
    });
}

/**
 * O que o cliente escolheu no item, pronto para ler ("2x Bacon, Cheddar,
 * Borda: Catupiry"). Vem de `escolhas_texto`, que o servidor escreve com os
 * nomes do cadastro quando o pedido nasce (20270204).
 *
 * Pedido anterior a isso não tem o texto, e a lista crua `complementos` não
 * serve: ela guarda o que a vitrine mandou (códigos, 'cat:<id>', {id, qtd}),
 * e já levou código interno para a mensagem do cliente. Também não dá para
 * confiar num `nome` dentro dela, que veio de quem fez o pedido. Por isso,
 * sem o texto do servidor, a parte simplesmente não aparece. Pura.
 *
 * @param {{ escolhas_texto?: string|null }} item
 * @returns {string}
 */
export function textoDasEscolhas(item) {
  return String(item?.escolhas_texto ?? "").trim();
}

/**
 * As observações do item na via de produção reimpressa: as escolhas e o
 * recado do cliente numa linha só, separados por " · ", igual à via que sai
 * sozinha quando o pedido chega (criar_pedido_delivery monta assim). Pura.
 *
 * @param {{ escolhas_texto?: string|null, obs?: string|null }} item
 * @returns {string[]}
 */
export function obsDaVia(item) {
  const texto = [textoDasEscolhas(item), String(item?.obs ?? "").trim()]
    .filter(Boolean)
    .join(" · ");
  return texto ? [texto] : [];
}

/**
 * Mensagem de "saiu para entrega". O momento em que o cliente começa a
 * olhar pela janela — e, sem aviso, o momento em que ele liga para a loja
 * perguntando se o pedido saiu. Uma linha aqui economiza essa ligação.
 *
 * Leva o endereço de destino de propósito: é a última chance de o cliente
 * dizer "não é esse número" enquanto o entregador ainda está perto.
 *
 * @param {object} pedido
 * @param {{nome?: string, entregador?: string}} loja
 * @returns {string}
 */
export function mensagemPedidoEmRota(pedido, loja = {}) {
  const nome = String(loja?.nome ?? "").trim();
  const cliente = String(pedido?.cliente_nome ?? "").trim();
  const entregador = String(loja?.entregador ?? "").trim();
  const saudacao = cliente ? `Oi, ${cliente.split(" ")[0]}!` : "Oi!";

  const linhas = [`${saudacao} ${nome ? `Aqui é da equipe ${nome}.` : ""}`.trim()];
  linhas.push("");
  linhas.push(
    entregador
      ? `Seu pedido *${pedido?.numero ?? ""}* saiu para entrega com ${entregador}.`
      : `Seu pedido *${pedido?.numero ?? ""}* saiu para entrega.`,
  );

  const onde = resumoEndereco(pedido);
  if (onde) {
    linhas.push("");
    linhas.push(`*Endereço:* ${onde}`);
  }

  // Quanto ele precisa ter em mãos. Cliente que não separou o dinheiro
  // segura o entregador na porta enquanto procura a carteira.
  if (pedido?.forma_pagamento) {
    linhas.push("");
    // "em cartão na entrega" repetia o "na entrega" da frase: o rótulo da
    // tela já traz a palavra. Aqui vai a forma curta, no meio da frase.
    const comoPaga = pagamentoNaFrase(pedido.forma_pagamento, pedido.cartao_tipo);
    linhas.push(`Pagamento na entrega: ${formatarReais(pedido?.total)}${comoPaga ? ` ${comoPaga}` : ""}.`);
    if (pedido.forma_pagamento === "dinheiro" && Number(pedido.troco_para) > 0) {
      linhas.push(`Levamos troco para ${formatarReais(pedido.troco_para)}.`);
    }
  }

  return linhas.join("\n").trim();
}

/**
 * Mensagem de "pronto para retirar" (rodada 291, g7). O pedido de retirada
 * não sai para lugar nenhum: é o cliente que vem. Diz que está pronto, onde
 * buscar (o endereço da loja, que o pedido de retirada leva no lugar do
 * endereço de entrega) e quanto pagar na retirada.
 *
 * @param {object} pedido
 * @param {{nome?: string}} loja
 * @returns {string}
 */
export function mensagemPedidoProntoParaRetirar(pedido, loja = {}) {
  const nome = String(loja?.nome ?? "").trim();
  const cliente = String(pedido?.cliente_nome ?? "").trim();
  const saudacao = cliente ? `Oi, ${cliente.split(" ")[0]}!` : "Oi!";

  const linhas = [`${saudacao} ${nome ? `Aqui é da equipe ${nome}.` : ""}`.trim()];
  linhas.push("");
  linhas.push(`Seu pedido *${pedido?.numero ?? ""}* está pronto para retirar.`);

  // Sem endereço da loja no cadastro, o pedido nasce com "Retirada no local"
  // (criar_pedido_delivery): repetir isso como endereço não ajuda ninguém.
  const onde = resumoEndereco(pedido);
  if (onde && onde !== "Retirada no local") {
    linhas.push("");
    linhas.push(`*Retire em:* ${onde}`);
  }

  if (pedido?.forma_pagamento) {
    linhas.push("");
    const comoPaga = pagamentoNaFrase(pedido.forma_pagamento, pedido.cartao_tipo);
    linhas.push(`Pagamento na retirada: ${formatarReais(pedido?.total)}${comoPaga ? ` ${comoPaga}` : ""}.`);
    if (pedido.forma_pagamento === "dinheiro" && Number(pedido.troco_para) > 0) {
      linhas.push(`Separamos troco para ${formatarReais(pedido.troco_para)}.`);
    }
  }

  return linhas.join("\n").trim();
}

/**
 * A mensagem certa para o momento em que o pedido está. É isso que deixa
 * UM botão no cartão servir o pedido inteiro: quem aperta não escolhe
 * qual texto mandar, o estado do pedido já escolheu.
 *
 * Status sem mensagem própria (cancelado, entregue) cai num texto neutro
 * — abrir a conversa continua sendo útil, só não há o que anunciar.
 *
 * @param {object} pedido
 * @param {{nome?: string, tempoPreparo?: number, entregador?: string}} loja
 * @param {Array} itens
 * @returns {string}
 */
export function mensagemDoStatus(pedido, loja = {}, itens = []) {
  switch (pedido?.status) {
    case STATUS_AGENDADO:
    case "recebido":
    case "em_preparo":
      return mensagemPedidoAceito(pedido, loja, itens);
    case "saiu_entrega":
      return ehRetirada(pedido)
        ? mensagemPedidoProntoParaRetirar(pedido, loja)
        : mensagemPedidoEmRota(pedido, loja);
    default: {
      // Pedido entregue ou cancelado: não há o que anunciar, mas a conversa
      // abre dizendo de onde vem, com o nome da loja quando há.
      const nome = String(loja?.nome ?? "").trim();
      const numero = String(pedido?.numero ?? "").trim();
      const sobre = numero ? `sobre o seu pedido ${numero}` : "sobre o seu pedido";
      return nome ? `Olá! Aqui é da equipe ${nome}, ${sobre}.` : `Olá! É ${sobre}.`;
    }
  }
}

/**
 * Link do WhatsApp já com a mensagem do momento do pedido. `null` quando
 * não há telefone utilizável — o botão some em vez de abrir aba morta.
 */
export function linkWhatsAppDoPedido(pedido, loja, itens) {
  return linkWhatsApp(pedido?.cliente_telefone, mensagemDoStatus(pedido, loja, itens));
}

/**
 * Link pronto para abrir a conversa do WhatsApp com a confirmação já
 * escrita. `null` quando o pedido não tem telefone utilizável — aí o
 * botão simplesmente não aparece, em vez de abrir uma aba morta.
 */
export function linkConfirmacaoWhatsApp(pedido, loja, itens) {
  return linkWhatsApp(pedido?.cliente_telefone, mensagemPedidoAceito(pedido, loja, itens));
}

// Avançar e cancelar pedido, usados pela aba de pedidos do computador e pelo
// módulo de delivery do celular (refatoração 4.3). A regra é uma só: qual é o
// próximo status, e que dados vão para a guarda de transição e para a auditoria
// (status de origem, operador e número). A mensagem para o operador fica com
// cada tela.

/**
 * Leva o pedido para o próximo status do fluxo. Pedido em status final não tem
 * próximo: volta `proximo: null` sem chamar o banco.
 *
 * Na entrega, `venda` é a resposta de registrar_venda_delivery, e volta
 * mesmo quando a troca de status falha depois: a venda já existe, e quem cuida
 * do estoque dela (useAvancarPedidoDelivery: o saldo e o rastro desde a
 * 20270306, a baixa no banco anterior) precisa saber disso.
 *
 * `operador`: o usuário da sessão ({ username, name, role }) ou o login em
 * texto; vai para o registro da troca (quemOpera).
 * @returns {Promise<{ data: object|null, error: Error|null, proximo: string|null, etapa?: "venda", venda?: object|null }>}
 */
export async function avancarPedido(pedido, operador) {
  const proximo = proximoStatus(pedido?.status);
  if (!proximo) return { data: null, error: null, proximo: null };
  // ENTREGUE é o fim do dinheiro: é aqui que o pedido vira venda, com
  // registro próprio (origem = 'delivery'). A venda vem ANTES do status: se
  // ela falhar, o pedido continua como estava e o operador tenta de novo.
  // Ao contrário, um pedido entregue com a venda faltando some do painel
  // levando o dinheiro junto.
  let venda = null;
  if (proximo === "entregue") {
    const { data: dadosVenda, error: erroVenda } = await registrarVendaDelivery(pedido.id);
    if (erroVenda) return { data: null, error: erroVenda, proximo, etapa: "venda" };
    venda = dadosVenda;
  }
  const { data, error } = await atualizarStatusPedido(pedido.id, proximo, {
    de: pedido.status,
    operador,
    numero: pedido.numero,
    tipoEntrega: pedido.tipo_entrega,
  });
  return venda ? { data, error, proximo, venda } : { data, error, proximo };
}

/**
 * Começa o preparo de um pedido agendado (comecar_pedido_agendado, 20270420):
 * o banco cria a comanda, que vai para a cozinha e para a impressora, e põe o
 * pedido em preparo, na mesma transação. Se algo do pedido acabou ou saiu do
 * cardápio desde que ele foi feito, o banco não começa e devolve os nomes; a
 * tela mostra, e a pessoa decide (`mesmoAssim`). Nunca lança.
 *
 * O registro em operator_logs tem a forma da troca de etapa de sempre
 * (atualizarStatusPedido): a frase "Pedido 261225-005: Agendado para Em
 * preparo", o nome e o cargo de quem tocou, e o pedido, de e para (reteste 3
 * pela tela da rodada 298: antes ia sem a frase, o nome e o cargo, e o
 * Histórico de ações mostrava o código cru).
 *
 * @param {{id: string, numero?: string, tipo_entrega?: string}} pedido
 * @param {{mesmoAssim?: boolean, operador?: string|{username?: string, name?: string, role?: string}}} [opcoes]
 *   `operador`: o usuário da sessão inteiro (ou o login em texto, como era); vai
 *   para o registro (quemOpera)
 * @returns {Promise<{emFalta: string[], jaComecou: boolean, error: object|null}>}
 *   começou quando não há erro nem nada em falta; `jaComecou` quando foi outro
 *   aparelho
 */
export async function comecarPedidoAgendado(pedido, { mesmoAssim = false, operador } = {}) {
  const falhou = (error) => ({ emFalta: [], jaComecou: false, error });
  if (!pedido?.id) return falhou(new Error("Pedido ausente."));
  try {
    const { data, error } = await supabase.rpc("comecar_pedido_agendado", {
      p_pedido_id: pedido.id,
      p_mesmo_assim: mesmoAssim,
    });
    if (error) return falhou(error);
    const emFalta = Array.isArray(data?.em_falta) ? data.em_falta : [];
    if (emFalta.length > 0) return { emFalta, jaComecou: false, error: null };
    if (!data?.ok) return falhou(new Error("Resposta inesperada do servidor."));
    // Auditoria da transição, como nas outras (fire-and-forget). O banco só
    // começa o que está agendado, então a troca é sempre de "agendado".
    if (!data.ja_comecou) {
      const quem = quemOpera(operador);
      const numero = pedido.numero ?? null;
      logAction(quem.id, "delivery:status", {
        msg: fraseDaTrocaDeEtapa({ numero, de: STATUS_AGENDADO, para: "em_preparo", tipoEntrega: pedido.tipo_entrega }),
        name: quem.name,
        role: quem.role,
        pedido_id: pedido.id,
        numero,
        de: STATUS_AGENDADO,
        para: "em_preparo",
      });
    }
    return { emFalta: [], jaComecou: Boolean(data.ja_comecou), error: null };
  } catch (error) {
    return falhou(error);
  }
}

/** O código da recusa de começar um pedido que já foi cancelado (20270420). */
export const PEDIDO_CANCELADO = "55000";

/**
 * A falha veio sem resposta do banco: a rede caiu, ou a resposta não chegou inteira.
 * O pedido pode ter começado ou não. O banco e a API sempre mandam um código. Pura.
 */
export function comecoSemResposta(error) {
  return Boolean(error) && !error.code;
}

/** O que a tela diz quando não deu para começar o pedido agendado. Pura. */
export function mensagemFalhaAoComecar(error) {
  if (comecoSemResposta(error)) {
    return "A conexão falhou e não deu para confirmar. Se o pedido continuar nesta lista, toque de novo em Começar o preparo.";
  }
  if (error?.code === "42501") {
    return /mensalidade/i.test(String(error.message ?? ""))
      ? "A loja está bloqueada pela mensalidade. Regularize a assinatura para começar este pedido."
      : "Seu usuário não pode começar um pedido agendado. Peça para alguém do caixa ou da gerência.";
  }
  if (error?.code === PEDIDO_CANCELADO) return "Este pedido foi cancelado.";
  return "Não foi possível começar este pedido. Ele continua agendado, tente de novo.";
}

/** Cancela o pedido. A guarda de transição barra cancelar o que já terminou. */
export function cancelarPedido(pedido, operador) {
  return atualizarStatusPedido(pedido?.id, STATUS_CANCELADO, {
    de: pedido?.status,
    operador,
    numero: pedido?.numero,
    tipoEntrega: pedido?.tipo_entrega,
  });
}
