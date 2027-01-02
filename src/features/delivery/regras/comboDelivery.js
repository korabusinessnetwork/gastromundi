// ──────────────────────────────────────────────────────────────────
// Combo no cardápio online: os campos que só o delivery usa
// (combos.foto_url, combos.descricao e combos.disponivel_delivery,
// migration 20270204). Nome, preço e composição continuam sendo do
// Cadastro Produtos, aba Combos; daqui só sai o que muda como o combo aparece no site.
// ──────────────────────────────────────────────────────────────────

import { fotoParaGravar } from "./fotoDoDelivery";

/** Mesmo teto da descrição do produto no delivery (ModalProduto). */
export const DESCRICAO_MAX = 280;

/**
 * Limpa SÓ os campos que a tela mandou gravar. O que não veio fica de fora,
 * para o liga e desliga do card não devolver ao banco a foto e a descrição
 * de quando a tela abriu, e o que a tabela não conhece (nome, preço, ativo,
 * tenant) cai: este caminho não mexe no combo do PDV.
 *
 * @param {{foto_url?: string|null, descricao?: string|null, disponivel_delivery?: any}|null} campos
 * @returns {{foto_url?: string|null, descricao?: string|null, disponivel_delivery?: boolean}}
 */
export function camposComboDelivery(campos) {
  const c = campos ?? {};
  const saida = {};
  if ("foto_url" in c) {
    // Só a foto salva no bucket (http ou https) vai para o banco: o cardápio
    // online põe esse texto no src da imagem.
    saida.foto_url = fotoParaGravar(c.foto_url);
  }
  if ("descricao" in c) {
    saida.descricao = String(c.descricao ?? "").trim().slice(0, DESCRICAO_MAX) || null;
  }
  if ("disponivel_delivery" in c) {
    saida.disponivel_delivery = !!c.disponivel_delivery;
  }
  return saida;
}
