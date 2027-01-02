/**
 * Os assuntos dos manuais, na ordem em que o índice os mostra. É o contrato
 * com as rodadas que escrevem o conteúdo (227 e 228): todo artigo de
 * `src/features/manuais/conteudo/*.js` usa um destes ids em `area`, e a
 * conferência (`conferencia.js`) recusa qualquer outro.
 *
 * Congelado para nenhuma tela reordenar ou renomear um assunto por engano.
 */
export const AREAS = Object.freeze([
  { id: "caixa", titulo: "Caixa" },
  { id: "vendas", titulo: "Vendas e comandas" },
  { id: "cardapio", titulo: "Cardápio e produtos" },
  { id: "estoque", titulo: "Estoque e compras" },
  { id: "cozinha", titulo: "Cozinha" },
  { id: "relatorios", titulo: "Relatórios e Painel" },
  { id: "financeiro", titulo: "Financeiro e clientes" },
  { id: "equipe", titulo: "Equipe e permissões" },
  { id: "configuracoes", titulo: "Configurações e assinatura" },
  { id: "fiscal", titulo: "Nota fiscal" },
  { id: "jarvas", titulo: "Jarvas" },
  { id: "delivery", titulo: "Delivery" },
  { id: "celular", titulo: "No celular" },
].map((area) => Object.freeze(area)));

/** Posição do assunto na ordem do índice; -1 quando o assunto não existe. */
export function posicaoDaArea(id) {
  return AREAS.findIndex((area) => area.id === id);
}

/** Título do assunto como aparece na tela; null quando o assunto não existe. */
export function tituloDaArea(id) {
  return AREAS.find((area) => area.id === id)?.titulo ?? null;
}
