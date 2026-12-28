// ──────────────────────────────────────────────────────────────────
// deliveryAlertas — aviso de PEDIDO NOVO pro merchant (Fase 5, Nível 1).
//
// Spec: docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md §"Notificação de pedido novo".
// Nível 1 (MVP) = app aberto/segundo plano: Realtime (já existe) + SOM +
// Notification API. Zero infra nova, ZERO custo (regra de bootstrap):
//   • Som via Web Audio API (oscilador) — sem arquivo de áudio no bundle/git.
//   • Aviso via Notification API do próprio navegador — sem serviço pago.
// Nível 2 (navegador fechado, Web Push/VAPID/Edge Function) fica p/ a fase
// seguinte.
//
// As funções de navegador são TODAS guardadas: se a API não existir (SSR,
// ambiente de teste, navegador antigo) elas viram no-op e retornam false,
// NUNCA lançam — um aviso é acessório e jamais pode quebrar o painel.
//
// As puras (detectar/montar texto) nascem com teste — deliveryAlertas.test.js.
// ──────────────────────────────────────────────────────────────────
import { hojeLocalISO } from "@/utils/datas";
import { formatarReais } from "../dados/deliveryPedidos";
import { STATUS_AGENDADO, diaEHoraDoPedido, situacaoDoAgendado, textoDoHorario } from "./agendamento";

// ── Puras ───────────────────────────────────────────────────────────

/**
 * Status em que um pedido pode ter ACABADO DE CHEGAR.
 *
 * `recebido` é o caso de sempre. `em_preparo` entrou por causa do ACEITE
 * AUTOMÁTICO: com a chave ligada, o pedido nasce já aceito e nunca passa
 * por 'recebido' — filtrar só por 'recebido' faria a cozinha parar de
 * ouvir o aviso justamente de quem ligou o aceite automático para não
 * precisar ficar olhando a tela.
 *
 * Os outros status ficam de fora: pedido já em rota ou entregue não é
 * novidade, e alertar por eles faria a primeira carga de uma tela aberta
 * no meio do dia disparar o som do dia inteiro. O 'agendado' também fica: ele
 * avisa quando chega a hora de começar, e não quando chega.
 */
const STATUS_DE_CHEGADA = new Set(["recebido", "em_preparo"]);

/**
 * Dado o conjunto de ids já vistos e a lista atual, devolve só os pedidos
 * REALMENTE novos a alertar: id inédito E status de chegada. Um pedido que
 * o operador já viu como 'recebido' e alguém moveu para 'em_preparo' não
 * alerta de novo — o id já é conhecido. Safe com entradas nulas/estranhas.
 *
 * @param {Set<string>|Array} idsConhecidos
 * @param {Array} pedidos
 * @returns {Array}
 */
export function detectarNovosPedidos(idsConhecidos, pedidos) {
  const lista = Array.isArray(pedidos) ? pedidos : [];
  const vistos =
    idsConhecidos instanceof Set
      ? idsConhecidos
      : new Set(Array.isArray(idsConhecidos) ? idsConhecidos.map(String) : []);
  return lista.filter(
    (p) => p && STATUS_DE_CHEGADA.has(p.status ?? "recebido") && !vistos.has(String(p.id)),
  );
}

const ehAgendado = (p) => p?.status === STATUS_AGENDADO;

/** "para amanhã, 11:30", o que mais importa no aviso do agendado. */
const paraQuando = (p) => `para ${textoDoHorario(diaEHoraDoPedido(p), hojeLocalISO())}`;

/** O título do aviso de um pedido agendado só. */
const tituloDoAgendado = (p) =>
  situacaoDoAgendado(p).etapa === "atrasado" ? "Pedido agendado atrasado" : "Hora de começar um pedido agendado";

/** O título do aviso dos pedidos agendados cuja hora de começar chegou. */
export function tituloDosAgendados(pedidos) {
  return pedidos.length === 1 ? tituloDoAgendado(pedidos[0]) : `${pedidos.length} pedidos agendados para começar`;
}

/**
 * Título de um aviso com vários pedidos: os que chegaram, os agendados cuja hora
 * de começar chegou, ou os dois juntos.
 */
function tituloDeVarios(lista) {
  const agendados = lista.filter(ehAgendado).length;
  if (agendados === 0) return `${lista.length} novos pedidos de delivery`;
  if (agendados === lista.length) return tituloDosAgendados(lista);
  return `${lista.length} pedidos de delivery esperando você`;
}

/**
 * Texto do aviso pronto pra Notification: título curto + corpo com cliente e
 * total (e bairro quando houver). Linguagem do dia a dia (Princípio nº 1).
 * @returns {{ titulo: string, corpo: string }}
 */
export function montarTextoNotificacao(pedido) {
  if (!pedido) return { titulo: "Novo pedido de delivery", corpo: "" };
  const agendado = ehAgendado(pedido);
  const numero = agendado
    ? `Hora de começar • ${pedido.numero}`
    : pedido.numero ? `Novo pedido • ${pedido.numero}` : "Novo pedido de delivery";
  const partes = [];
  if (pedido.cliente_nome) partes.push(String(pedido.cliente_nome).trim());
  if (agendado) partes.push(paraQuando(pedido));
  partes.push(formatarReais(pedido.total));
  if (pedido.bairro) partes.push(String(pedido.bairro).trim());
  return { titulo: numero, corpo: partes.filter(Boolean).join(" · ") };
}

/**
 * Dos pedidos já avisados na tela, os que continuam pedindo atenção: ainda
 * estão na lista e no mesmo status em que chegaram. Quando alguém aceita,
 * cancela ou manda para entrega (neste aparelho ou em outro), o pedido sai do
 * aviso sozinho, sem ninguém precisar fechar. Devolve os dados atualizados.
 *
 * @param {Array<{id: string|number, status?: string}>} avisados
 * @param {Array} pedidos lista atual
 * @returns {Array}
 */
export function avisosQueSeguem(avisados, pedidos) {
  const lista = Array.isArray(pedidos) ? pedidos : [];
  const porId = new Map(lista.filter(Boolean).map((p) => [String(p.id), p]));
  return (Array.isArray(avisados) ? avisados : [])
    .filter(Boolean)
    .map((a) => {
      const atual = porId.get(String(a.id));
      if (!atual) return null;
      if ((atual.status ?? "recebido") !== (a.status ?? "recebido")) return null;
      return { ...a, ...atual };
    })
    .filter(Boolean);
}

/**
 * Texto do aviso que aparece por cima de qualquer tela quando chega pedido.
 * Um pedido: quem pediu e quanto. Vários: quantos, sem lista (quem quer ver
 * toca e vai ao quadro de pedidos).
 * @returns {{ titulo: string, detalhe: string, acao: string }}
 */
export function textoDoAvisoNaTela(avisados) {
  const lista = Array.isArray(avisados) ? avisados.filter(Boolean) : [];
  if (lista.length > 1) {
    return {
      titulo: tituloDeVarios(lista),
      detalhe: lista.some(ehAgendado) ? "Toque para ver e começar o preparo." : "Toque para ver os pedidos que acabaram de chegar.",
      acao: "Ver pedidos",
    };
  }
  const p = lista[0] ?? {};
  const partes = [];
  if (p.numero) partes.push(`Pedido ${p.numero}`);
  const cliente = String(p.cliente_nome ?? "").trim();
  if (cliente) partes.push(cliente);
  if (ehAgendado(p)) {
    partes.push(paraQuando(p));
    return {
      titulo: tituloDoAgendado(p),
      detalhe: partes.join(", "),
      acao: "Ver pedido",
    };
  }
  if (p.total != null && Number.isFinite(Number(p.total))) partes.push(formatarReais(p.total));
  return {
    titulo: p.tipo_entrega === "retirada" ? "Novo pedido para retirada" : "Novo pedido de delivery",
    detalhe: partes.join(", "),
    acao: "Ver pedido",
  };
}

// ── Navegador (guardadas) ────────────────────────────────────────────

/** Notification API disponível neste ambiente? */
export function notificacoesSuportadas() {
  return typeof window !== "undefined" && typeof window.Notification !== "undefined";
}

/** Estado da permissão de notificação (ou 'indisponivel' se não houver API). */
export function permissaoNotificacao() {
  if (!notificacoesSuportadas()) return "indisponivel";
  return window.Notification.permission; // 'granted' | 'denied' | 'default'
}

/**
 * Pede permissão de notificação (deve partir de um gesto do usuário — o
 * clique no sino). Resolve com o estado final; nunca lança.
 */
export async function pedirPermissaoNotificacao() {
  if (!notificacoesSuportadas()) return "indisponivel";
  try {
    const r = await window.Notification.requestPermission();
    return r || window.Notification.permission;
  } catch {
    return window.Notification.permission || "default";
  }
}

// ── Som ──────────────────────────────────────────────────────────────
//
// O navegador só deixa tocar som depois que alguém tocou na página (clique,
// tecla ou toque). Antes, cada aviso criava um AudioContext novo, que nasce
// mudo quando ninguém clicou desde que a página carregou, e ninguém ficava
// sabendo: a recarga sozinha por versão nova deixava o balcão em silêncio.
//
// Agora há um contexto só, criado uma vez. O primeiro gesto em qualquer lugar
// da página o libera (resume), e quem mostra o aviso fica sabendo se o som
// está liberado ou bloqueado para pedir o clique com todas as letras.

let audio = null;
const ouvintesDoSom = new Set();
let gestosInstalados = false;

function avisarEstadoDoSom() {
  const estado = estadoDoSom();
  for (const fn of ouvintesDoSom) {
    try { fn(estado); } catch { /* ouvinte com defeito não derruba os outros */ }
  }
}

/** O AudioContext único do aviso (criado na primeira vez). null sem a API. */
function contextoDeAudio() {
  if (audio) return audio;
  if (typeof window === "undefined") return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    audio = new AudioCtx();
    if (typeof audio.addEventListener === "function") {
      audio.addEventListener("statechange", avisarEstadoDoSom);
    } else {
      audio.onstatechange = avisarEstadoDoSom;
    }
    return audio;
  } catch {
    return null;
  }
}

/**
 * Estado do som do aviso: 'liberado' (toca), 'bloqueado' (o navegador espera
 * um toque na página) ou 'indisponivel' (sem a API de áudio). Nunca lança.
 * @returns {"liberado"|"bloqueado"|"indisponivel"}
 */
export function estadoDoSom() {
  const ctx = contextoDeAudio();
  if (!ctx) return "indisponivel";
  return ctx.state === "running" ? "liberado" : "bloqueado";
}

/**
 * Tenta liberar o som. Precisa ser chamada de dentro de um gesto (clique,
 * tecla, toque), que é quando o navegador aceita. Resolve com o estado final.
 */
export async function liberarSom() {
  const ctx = contextoDeAudio();
  if (!ctx) return "indisponivel";
  if (ctx.state !== "running" && typeof ctx.resume === "function") {
    try { await ctx.resume(); } catch { /* segue bloqueado */ }
  }
  const estado = estadoDoSom();
  avisarEstadoDoSom();
  return estado;
}

function instalarLiberacaoNoPrimeiroGesto() {
  if (gestosInstalados || typeof window === "undefined" || typeof window.addEventListener !== "function") return;
  gestosInstalados = true;
  // Fica instalado: se o sistema suspender o áudio de novo (celular que
  // bloqueou a tela), o próximo toque libera outra vez. A chamada é síncrona
  // dentro do gesto, que é a única hora em que o navegador aceita.
  const liberar = () => {
    if (audio && audio.state === "running") return;
    liberarSom();
  };
  for (const evento of ["pointerdown", "keydown", "touchend"]) {
    window.addEventListener(evento, liberar, { capture: true, passive: true });
  }
}

/**
 * Acompanha o estado do som. Chama `fn` agora com o estado atual e de novo a
 * cada mudança. Instala também a liberação no primeiro gesto da página.
 * @param {(estado: string) => void} fn
 * @returns {() => void} desliga o acompanhamento
 */
export function assinarEstadoDoSom(fn) {
  if (typeof fn !== "function") return () => {};
  ouvintesDoSom.add(fn);
  instalarLiberacaoNoPrimeiroGesto();
  fn(estadoDoSom());
  return () => { ouvintesDoSom.delete(fn); };
}

/** Só para teste: esquece o contexto de áudio e os ouvintes, como numa página nova. */
export function esquecerSomParaTeste() {
  audio = null;
  ouvintesDoSom.clear();
  gestosInstalados = false;
}

/**
 * Toca 2 bipes curtos via Web Audio (sem arquivo). Retorna true se tocou.
 * Com o som bloqueado não agenda nada (o bipe sairia atrasado no primeiro
 * clique, fora de hora) e devolve false: quem chamou mostra o pedido de
 * clique. Sem AudioContext (teste/SSR) vira no-op silencioso.
 */
export function tocarBipPedido() {
  const ctx = contextoDeAudio();
  if (!ctx || ctx.state !== "running") return false;
  try {
    const agora = ctx.currentTime;
    // Dois "blips" ascendentes, curtos e discretos (não assusta o operador).
    [0, 0.18].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = i === 0 ? 880 : 1175; // A5 → D6
      gain.gain.setValueAtTime(0.0001, agora + offset);
      gain.gain.exponentialRampToValueAtTime(0.25, agora + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, agora + offset + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(agora + offset);
      osc.stop(agora + offset + 0.15);
    });
    return true;
  } catch {
    return false;
  }
}

// ── Preferência de avisos (por aparelho) ─────────────────────────────
//
// Não é dado de negócio: é o gosto de quem usa aquele computador, por isso
// fica no localStorage e vale depois de recarregar. Vem LIGADA: o aviso
// desligado de fábrica deixava todo computador novo mudo até alguém achar o
// botão. Só o "0" gravado de propósito desliga.

const CHAVE_AVISOS = "kora.delivery.avisos";

/** Os avisos de pedido novo estão ligados neste aparelho? */
export function lerPreferenciaDeAvisos() {
  try {
    return globalThis.localStorage?.getItem(CHAVE_AVISOS) !== "0";
  } catch {
    return true;
  }
}

/** Grava a preferência de avisos deste aparelho. Nunca lança. */
export function gravarPreferenciaDeAvisos(ligados) {
  try {
    globalThis.localStorage?.setItem(CHAVE_AVISOS, ligados ? "1" : "0");
  } catch {
    /* navegador sem armazenamento: vale até recarregar */
  }
}

/** Liga o clique da notificação do sistema à tela: traz a janela e abre o pedido. */
function ligarClique(notificacao, aoClicar, pedido) {
  if (typeof aoClicar !== "function" || !notificacao) return;
  notificacao.onclick = () => {
    try { window.focus?.(); } catch { /* ok */ }
    try { aoClicar(pedido); } catch { /* ok */ }
    try { notificacao.close?.(); } catch { /* ok */ }
  };
}

/**
 * Dispara uma notificação do navegador para um pedido. Só quando a permissão
 * já foi concedida. Retorna true se disparou. Nunca lança. `aoClicar`
 * (opcional) recebe o pedido quando a pessoa clica na notificação.
 */
export function dispararNotificacaoPedido(pedido, aoClicar) {
  if (permissaoNotificacao() !== "granted") return false;
  try {
    const { titulo, corpo } = montarTextoNotificacao(pedido);
    // tag evita empilhar notificações duplicadas do mesmo pedido.
    const n = new window.Notification(titulo, {
      body: corpo,
      // O agendado tem a sua: o aviso da hora não some por causa de outro.
      tag: `delivery-${ehAgendado(pedido) ? "comecar-" : ""}${pedido?.id ?? "novo"}`,
      icon: "/icone-kora.svg",
    });
    ligarClique(n, aoClicar, pedido);
    return true;
  } catch {
    return false;
  }
}

/**
 * Alerta um LOTE de pedidos novos: 1 bipe (não N) + notificação. Se vier mais
 * de um de uma vez, notifica o primeiro e resume o resto. Nunca lança.
 * Devolve se o som tocou: false com o som bloqueado ou desligado.
 * @param {Array} novos
 * @param {{ som?: boolean, notificar?: boolean, aoClicar?: (pedido: object) => void }} [opcoes]
 * @returns {{ tocou: boolean }}
 */
export function alertarPedidosNovos(novos, { som = true, notificar = true, aoClicar } = {}) {
  const lista = Array.isArray(novos) ? novos.filter(Boolean) : [];
  if (lista.length === 0) return { tocou: false };
  const tocou = som ? tocarBipPedido() : false;
  if (!notificar) return { tocou };
  if (lista.length === 1) {
    dispararNotificacaoPedido(lista[0], aoClicar);
    return { tocou };
  }
  // Vários de uma vez: um aviso-resumo (menos ruído que N notificações).
  if (permissaoNotificacao() !== "granted") return { tocou };
  try {
    const n = new window.Notification(tituloDeVarios(lista), {
      body: textoDoAvisoNaTela(lista).detalhe,
      tag: "delivery-lote",
      icon: "/icone-kora.svg",
    });
    ligarClique(n, aoClicar, lista[0]);
  } catch {
    /* aviso é acessório, silencioso */
  }
  return { tocou };
}
