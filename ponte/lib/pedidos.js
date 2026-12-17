// Ponte KORA — lógica pura da fila de pedidos (Leva 13).
//
// O servidor (servidor.js) só faz I/O: recebe HTTP, lê/grava arquivo.
// Toda a regra — validar o pedido que chega do Palm, deduplicar por id,
// marcar como confirmado quando o caixa avisa que gravou/imprimiu,
// limpar confirmados antigos — vive aqui, sem I/O, para nascer com teste.

import { conferirEscolhas, gruposDoProduto, precoComEscolhas } from "./escolhas.js";
import { produtoVendavel } from "./vendavel.js";

// Mantém confirmados por 24h no arquivo (auditoria rápida) e depois poda.
export const RETENCAO_CONFIRMADO_MS = 24 * 60 * 60 * 1000;

// Limites defensivos — a ponte roda aberta na rede local (com token),
// então nenhum payload pode crescer sem teto.
export const MAX_ITENS = 100;
export const MAX_TEXTO = 200;

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

function textoLimpo(valor, max = MAX_TEXTO) {
  if (typeof valor !== "string" && typeof valor !== "number") return "";
  return String(valor).replace(/[<>]/g, "").trim().slice(0, max);
}

/**
 * Valida e normaliza um pedido vindo do Palm (POST /pedido).
 * Nunca confia no total do cliente: recalcula de qty × price.
 *
 * Rodada 0.5 da revisão (P-03): com `catalogo` (os produtos do snapshot que
 * o caixa mandou), o preço e o nome de cada item vêm do cardápio pelo id, e
 * item que não está no cardápio é recusado. `catalogo: null` quer dizer que
 * o caixa ainda não mandou o cardápio, e aí nenhum pedido entra. Sem a opção,
 * vale o comportamento antigo (só os testes antigos chamam assim).
 *
 * Rodada 200 (TD031): com `grupos` (os grupos de escolha por produto, que o
 * caixa manda no mesmo catálogo), o produto que tem grupo só entra com as
 * escolhas conferidas por eles, e o preço é o do cardápio mais as escolhas,
 * pela regra de cada grupo, em centavos (ver escolhas.js). As escolhas vão no item em
 * `combo.escolhas`, como no PDV do computador. `grupos` que não é um objeto
 * quer dizer cardápio antigo, que não diz quais produtos pedem escolha, e aí
 * nenhum pedido entra: o garçom lança pelo app até o caixa mandar o novo.
 *
 * @param {object} corpo - JSON recebido
 * @param {{catalogo?: Array<{id: unknown, name?: string, price?: number, active?: boolean, category?: string}>|null, grupos?: Record<string, object[]>|null}} [opcoes]
 * @returns {{ok: true, pedido: object} | {ok: false, erro: string}}
 */
export function validarPedido(corpo, opcoes = {}) {
  const conferirCardapio = "catalogo" in opcoes;
  if (conferirCardapio && !Array.isArray(opcoes.catalogo)) {
    return { ok: false, erro: "O cardápio ainda não chegou do caixa. Abra o sistema no caixa com internet e tente de novo." };
  }
  const conferirGrupos = "grupos" in opcoes;
  const grupos = opcoes.grupos;
  if (conferirGrupos && !(grupos && typeof grupos === "object" && !Array.isArray(grupos))) {
    return {
      ok: false,
      erro: "O cardápio do caixa ainda não diz quais produtos pedem escolha. Lance pelo app, ou abra o sistema no caixa com internet e tente de novo.",
    };
  }
  // Só entra o que o sistema vende (TD033): ligado e de cardápio, sem insumo
  // nem item de produção. As opções das escolhas continuam vindo do cardápio
  // inteiro, como no PDV.
  const porId = new Map((conferirCardapio ? opcoes.catalogo : [])
    .filter((p) => p && p.id != null && produtoVendavel(p))
    .map((p) => [String(p.id), p]));
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) {
    return { ok: false, erro: "Pedido inválido." };
  }
  const comanda = textoLimpo(corpo.comanda, 40);
  if (!comanda) return { ok: false, erro: "Informe o número ou nome da comanda." };

  const itensBrutos = Array.isArray(corpo.items) ? corpo.items : [];
  if (itensBrutos.length === 0) return { ok: false, erro: "O pedido está sem itens." };
  if (itensBrutos.length > MAX_ITENS) return { ok: false, erro: `Máximo de ${MAX_ITENS} itens por pedido.` };

  const items = [];
  for (const bruto of itensBrutos) {
    const nome = textoLimpo(bruto?.name, 120);
    const qty = Number(bruto?.qty);
    const price = Number(bruto?.price);
    if (!nome) return { ok: false, erro: "Item sem nome no pedido." };
    if (!Number.isFinite(qty) || qty <= 0 || qty > 999) return { ok: false, erro: `Quantidade inválida em "${nome}".` };
    if (!Number.isFinite(price) || price < 0) return { ok: false, erro: `Preço inválido em "${nome}".` };
    const doCardapio = conferirCardapio ? porId.get(String(bruto?.id ?? "")) : null;
    if (conferirCardapio && !doCardapio) {
      return { ok: false, erro: `O item "${nome}" não está no cardápio. Atualize a lista e tente de novo.` };
    }
    const precoDoCardapio = Number(doCardapio?.price);
    if (doCardapio && !(Number.isFinite(precoDoCardapio) && precoDoCardapio >= 0)) {
      return { ok: false, erro: `O item "${nome}" está sem preço no cardápio.` };
    }
    const nomeFinal = doCardapio ? textoLimpo(doCardapio.name, 120) || nome : nome;
    let precoFinal = doCardapio ? precoDoCardapio : price;
    let escolhas = null;
    if (conferirGrupos) {
      const gruposDoItem = gruposDoProduto(grupos, bruto?.id);
      const mandouEscolha = Array.isArray(bruto?.escolhas) && bruto.escolhas.length > 0;
      if (gruposDoItem.length > 0) {
        const r = conferirEscolhas({
          nomeProduto: nomeFinal, grupos: gruposDoItem, escolhas: bruto?.escolhas,
          products: conferirCardapio ? opcoes.catalogo : [],
        });
        if (!r.ok) return r;
        escolhas = r.escolhas.map((e) => ({ ...e, nome: textoLimpo(e.nome, 120) }));
        precoFinal = precoComEscolhas(precoFinal, escolhas);
      } else if (mandouEscolha) {
        return { ok: false, erro: `As escolhas de "${nomeFinal}" mudaram no caixa. Atualize a lista e tente de novo.` };
      }
    }
    items.push({
      // id do produto no catálogo (quando veio do snapshot); pode faltar.
      id: bruto?.id ?? null,
      name: nomeFinal,
      qty: Math.round(qty),
      price: round2(precoFinal),
      // Com o cardápio da casa, categoria e "vai para a cozinha" vêm dele, como
      // o nome e o preço (P-03): o celular não decide se o prato sai na
      // impressora da cozinha. Sem cardápio (Ponte antiga), vale o que veio.
      emoji: textoLimpo(doCardapio ? doCardapio.emoji : bruto?.emoji, 8),
      category: textoLimpo(doCardapio ? (doCardapio.category ?? bruto?.category) : bruto?.category, 60),
      obs: textoLimpo(bruto?.obs, MAX_TEXTO),
      produzivel: (doCardapio ? doCardapio.produzivel : bruto?.produzivel) === false ? false : true,
      ...(escolhas ? { combo: { escolhas } } : {}),
    });
  }

  return {
    ok: true,
    pedido: {
      id: typeof corpo.id === "string" && corpo.id.length >= 8 ? corpo.id.slice(0, 64) : null,
      comanda,
      mesa: textoLimpo(corpo.mesa, 40),
      apelido: textoLimpo(corpo.apelido, 60),
      garcom: textoLimpo(corpo.garcom, 60),
      note: textoLimpo(corpo.note, MAX_TEXTO),
      items,
      total: round2(items.reduce((s, i) => s + i.price * i.qty, 0)),
    },
  };
}

/**
 * Acrescenta um pedido validado à fila. Deduplica por id — se o Palm
 * reenviar (resposta perdida no Wi-Fi), o pedido não entra duas vezes.
 *
 * @param {Array} fila - lista atual (imutável — retorna nova lista)
 * @param {object} pedido - retorno de validarPedido().pedido
 * @param {{agora?: string, gerarId?: () => string}} [opts]
 * @returns {{fila: Array, registro: object, duplicado: boolean}}
 */
export function adicionarPedido(fila, pedido, { agora, gerarId } = {}) {
  const lista = Array.isArray(fila) ? fila : [];
  if (pedido.id) {
    const existente = lista.find((r) => r.id === pedido.id);
    if (existente) return { fila: lista, registro: existente, duplicado: true };
  }
  const registro = {
    id: pedido.id ?? (gerarId ? gerarId() : `pedido-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`),
    recebidoEm: agora ?? new Date().toISOString(),
    confirmado: false,
    confirmadoEm: null,
    pedido: { ...pedido },
  };
  registro.pedido.id = registro.id;
  return { fila: [...lista, registro], registro, duplicado: false };
}

/**
 * Pedidos que o caixa ainda não confirmou (o que o polling entrega).
 */
export function pedidosPendentes(fila) {
  return (Array.isArray(fila) ? fila : []).filter((r) => !r.confirmado);
}

/**
 * Quando chegou o pedido do celular mais antigo que o caixa ainda não puxou
 * (P-05). O Kora Printer avisa quando ele passa de um minuto: quem puxa e
 * imprime é o sistema aberto no navegador do caixa.
 *
 * @returns {string|null} ISO de chegada, ou null sem pedido parado
 */
export function pedidoMaisAntigoEm(fila) {
  const datas = pedidosPendentes(fila).map((r) => r.recebidoEm).filter(Boolean).sort();
  return datas[0] ?? null;
}

/**
 * Marca pedidos como confirmados (caixa gravou e imprimiu). Ids
 * desconhecidos são ignorados em silêncio — confirmação é idempotente.
 *
 * @returns {{fila: Array, confirmados: number}}
 */
export function confirmarPedidos(fila, ids, { agora } = {}) {
  const alvo = new Set(Array.isArray(ids) ? ids : []);
  let confirmados = 0;
  const nova = (Array.isArray(fila) ? fila : []).map((r) => {
    if (!alvo.has(r.id) || r.confirmado) return r;
    confirmados += 1;
    return { ...r, confirmado: true, confirmadoEm: agora ?? new Date().toISOString() };
  });
  return { fila: nova, confirmados };
}

/**
 * Remove confirmados mais velhos que a retenção — o arquivo da fila
 * não cresce para sempre. Pendentes nunca são podados.
 */
export function podarConfirmados(fila, { agoraMs = Date.now(), retencaoMs = RETENCAO_CONFIRMADO_MS } = {}) {
  return (Array.isArray(fila) ? fila : []).filter((r) => {
    if (!r.confirmado) return true;
    const em = Date.parse(r.confirmadoEm ?? r.recebidoEm ?? "");
    if (!Number.isFinite(em)) return false;
    return agoraMs - em < retencaoMs;
  });
}
