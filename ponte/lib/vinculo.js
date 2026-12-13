// Ponte KORA — lógica pura do vínculo com o estabelecimento (Leva 14).
//
// Por que existe:
// - A Ponte vai virar um único KoraPonte.exe copiado para o PC do caixa —
//   sem repositório, sem Node, sem npm, só o executável. Ninguém do
//   restaurante vai digitar um UUID de tenant numa tela.
// - Em vez disso, o app do caixa (que já sabe o tenant do usuário logado)
//   encontra a Ponte em http://localhost:8123 e manda POST /vincular com
//   {tenantId, nome}. A Ponte aceita, guarda e passa a se identificar como
//   "a Ponte do restaurante X" — sem nenhuma digitação manual.
// - Aqui só a regra (validar o pedido de vínculo, aplicar sobre o config,
//   resumir para exibição); quem persiste em disco é servidor.js.

// UUID de verdade, com os hífens nas posições certas. Era um regex frouxo
// ("só o alfabeto de um UUID"), que aceitava "-" e "aaaa" como código de
// estabelecimento. `public.tenants.id` é `uuid` no banco, então nada que
// não seja UUID pode chegar aqui de forma legítima — e o dia em que este
// id virar chave de roteamento ou de autorização, frouxidão vira brecha.
const TENANT_ID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const TENANT_ID_MAX = 64;
const NOME_MAX = 80;
const NOME_PADRAO = "Estabelecimento";

// Caracteres de controle (código 0 a 31, e 127 = DEL) — construído com
// String.fromCharCode para não depender de escape de unicode gravado no
// arquivo-fonte (mais seguro contra corrupção de encoding na gravação).
const CONTROLE_REGEX = new RegExp(
  "[" + String.fromCharCode(0) + "-" + String.fromCharCode(31) + String.fromCharCode(127) + "]",
  "g",
);

function textoLimpo(valor, max) {
  if (typeof valor !== "string") return "";
  // Controle fora (quebra de linha, etc.): o nome do estabelecimento vai
  // direto para a tela do painel, nunca deve carregar formatação escondida.
  return valor.replace(CONTROLE_REGEX, "").trim().slice(0, max);
}

/**
 * Valida o corpo de POST /vincular vindo do app do caixa.
 *
 * @param {{tenantId?: string, nome?: string}} dados
 * @param {{agora?: () => string}} [opts] - injeção de relógio para teste
 * @returns {{ok: true, vinculo: {tenantId: string, nome: string, vinculadoEm: string}} | {ok: false, erro: string}}
 */
export function validarVinculo(dados, { agora } = {}) {
  if (!dados || typeof dados !== "object" || Array.isArray(dados)) {
    return { ok: false, erro: "Não veio informação nenhuma do estabelecimento para vincular." };
  }

  const tenantId = typeof dados.tenantId === "string" ? dados.tenantId.trim() : "";
  if (!tenantId) {
    return { ok: false, erro: "Falta o código do estabelecimento. Abra o sistema KORA neste computador e tente de novo." };
  }
  if (tenantId.length > TENANT_ID_MAX) {
    return { ok: false, erro: "O código do estabelecimento veio grande demais. Algo não está certo, avise o suporte." };
  }
  if (!TENANT_ID_REGEX.test(tenantId)) {
    return { ok: false, erro: "O código do estabelecimento veio num formato que a Ponte não reconhece. Avise o suporte." };
  }

  const nome = textoLimpo(dados.nome, NOME_MAX) || NOME_PADRAO;
  const vinculadoEm = (agora ?? (() => new Date().toISOString()))();

  return { ok: true, vinculo: { tenantId, nome, vinculadoEm } };
}

/**
 * Devolve um NOVO config com o vínculo aplicado — nunca muta o original.
 *
 * Trocar de estabelecimento é permitido de propósito: o mesmo PC do caixa
 * pode mudar de dono/loja (venda do ponto, troca de rede, etc.), então um
 * vínculo novo sempre sobrescreve o antigo, com um `vinculadoEm` novo.
 *
 * @param {object} config - config atual da Ponte (pode não ter `estabelecimento`)
 * @param {{tenantId: string, nome: string, vinculadoEm: string}} vinculo - retorno de validarVinculo().vinculo
 * @returns {object} novo config, com `estabelecimento` sobrescrito
 */
export function aplicarVinculo(config, vinculo) {
  const base = config && typeof config === "object" && !Array.isArray(config) ? config : {};
  return { ...base, estabelecimento: { ...vinculo } };
}

/**
 * Resumo do vínculo para exibir no painel (GET /painel/estado).
 * Sem vínculo, devolve tudo `null`/`false` — o painel decide o que mostrar.
 *
 * @param {object} config
 * @returns {{vinculado: boolean, nome: string|null, tenantId: string|null, vinculadoEm: string|null}}
 */
export function resumoVinculo(config) {
  const v = config?.estabelecimento;
  if (!v || typeof v !== "object" || !v.tenantId) {
    return { vinculado: false, nome: null, tenantId: null, vinculadoEm: null };
  }
  return {
    vinculado: true,
    nome: v.nome ?? NOME_PADRAO,
    tenantId: v.tenantId,
    vinculadoEm: v.vinculadoEm ?? null,
  };
}

// ── Confirmação do primeiro vínculo (P-19 da revisão de 2026-12) ─────────
// O primeiro site que pedia o vínculo virava o dono da Ponte, e qualquer site
// aberto no navegador do caixa podia chegar antes. Agora o pedido fica
// esperando o dono liberar na janela do Kora Printer.

export const VALIDADE_PEDIDO_VINCULO_MS = 10 * 60 * 1000;

/** O pedido vem de um site, a Ponte ainda não tem endereço fixado e não é ela mesma. */
export function precisaConfirmarVinculo({ origem, host, fixada } = {}) {
  if (!origem || fixada) return false;
  const proprio = String(host ?? "").trim().toLowerCase();
  if (proprio && (origem === `http://${proprio}` || origem === `https://${proprio}`)) return false;
  return true;
}

export function pedidoDeVinculo({ origem, host, validacao, agora = Date.now() }) {
  return { origem, host, validacao, pedidoEm: agora };
}

export function pedidoAtivo(pedido, agora = Date.now()) {
  if (!pedido) return null;
  return agora - pedido.pedidoEm <= VALIDADE_PEDIDO_VINCULO_MS ? pedido : null;
}

/** O que a janela mostra: o endereço do site e o nome do estabelecimento. */
export function resumoPedidoDeVinculo(pedido) {
  if (!pedido) return null;
  return {
    origem: pedido.origem,
    nome: pedido.validacao?.vinculo?.nome ?? null,
    pedidoEm: new Date(pedido.pedidoEm).toISOString(),
  };
}

/**
 * O caixa repete o pedido a cada ciclo. O mesmo endereço e estabelecimento
 * mantêm o pedido que já está na janela; endereço recusado fica sem pedir até
 * o prazo da recusa. Devolve o estado novo e se o pedido é novo (para avisar).
 *
 * @param {{ pedido: object|null, recusas: Map<string, number> }} estado
 */
export function registrarPedidoDeVinculo(estado, { origem, host, validacao, agora = Date.now() }) {
  // Map e não objeto: o endereço vem do pedido e não pode virar nome de
  // propriedade (um "__proto__" mexeria no protótipo).
  const recusas = new Map([...recusasDe(estado)].filter(([, ate]) => ate > agora));
  if (recusas.has(origem)) return { pedido: pedidoAtivo(estado?.pedido, agora), recusas, novo: false, ignorado: true };
  const atual = pedidoAtivo(estado?.pedido, agora);
  const mesmo = atual && atual.origem === origem
    && atual.validacao?.vinculo?.tenantId === validacao?.vinculo?.tenantId;
  if (mesmo) return { pedido: atual, recusas, novo: false, ignorado: false };
  return { pedido: pedidoDeVinculo({ origem, host, validacao, agora }), recusas, novo: true, ignorado: false };
}

function recusasDe(estado) {
  return estado?.recusas instanceof Map ? estado.recusas : new Map();
}

/** Recusar na janela: o endereço fica 10 minutos sem poder pedir de novo. */
export function recusarPedidoDeVinculo(estado, agora = Date.now()) {
  const origem = estado?.pedido?.origem;
  const recusas = new Map(recusasDe(estado));
  if (origem) recusas.set(origem, agora + VALIDADE_PEDIDO_VINCULO_MS);
  return { pedido: null, recusas };
}
