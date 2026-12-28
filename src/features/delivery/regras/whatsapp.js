// ──────────────────────────────────────────────────────────────────
// WhatsApp do delivery: os links wa.me, sem servidor e sem custo.
//
// Até a rodada 250 o WhatsApp só ia da loja para o cliente (o botão no
// cartão do pedido e a confirmação ao aceitar). Agora o cliente também chama
// a loja: o botão "Falar com a loja no WhatsApp", no cardápio online e em cada
// pedido de Meus pedidos, abre a conversa com a mensagem já escrita. O número
// é o "WhatsApp da loja" da aba Entrega (config_delivery.whatsapp_loja), e a
// vitrine o lê pela delivery_contato_da_loja (migration 20270308).
//
// Puro: nada de I/O aqui. Testes em whatsapp.test.js.
// ──────────────────────────────────────────────────────────────────
import { apenasDigitosTelefone, telefoneValido } from "@/lib/telefone";

/**
 * Link do WhatsApp (wa.me). Assume DDI 55 (Brasil) quando o número vem só com
 * DDD e número. Retorna null se não houver telefone utilizável: o front
 * esconde o botão nesse caso.
 *
 * Morava em dados/deliveryPedidos.js, que continua reexportando a mesma
 * função para o painel.
 */
export function linkWhatsApp(tel, texto) {
  const d = apenasDigitosTelefone(tel);
  if (d.length < 10) return null;
  const comDdi = d.length <= 11 ? `55${d}` : d;
  const base = `https://wa.me/${comDdi}`;
  return texto ? `${base}?text=${encodeURIComponent(texto)}` : base;
}

/** O que o cliente manda quando chama a loja pelo cardápio. */
export const MENSAGEM_DUVIDA_DO_CARDAPIO = "Olá! Vim pelo cardápio online e tenho uma dúvida.";

/**
 * A mensagem já escrita da conversa com a loja. Com o número do pedido (Meus
 * pedidos), a loja sabe de qual pedido se trata sem precisar perguntar.
 * @param {string|number|null|undefined} [numeroDoPedido]
 * @returns {string}
 */
export function mensagemParaALoja(numeroDoPedido) {
  const numero = String(numeroDoPedido ?? "").trim();
  if (!numero) return MENSAGEM_DUVIDA_DO_CARDAPIO;
  return `Olá! Quero falar sobre o meu pedido ${numero}.`;
}

/**
 * O link do botão "Falar com a loja no WhatsApp". Só sai link para um número
 * que existe (a mesma régua do telefone do cliente no checkout); sem número,
 * ou com um que não existe, devolve null e o botão não aparece.
 * @param {string|null|undefined} whatsappDaLoja - DDD e número, só dígitos
 * @param {string|number|null} [numeroDoPedido]
 * @returns {string|null}
 */
export function linkFalarComALoja(whatsappDaLoja, numeroDoPedido) {
  if (!telefoneValido(whatsappDaLoja)) return null;
  return linkWhatsApp(apenasDigitosTelefone(whatsappDaLoja), mensagemParaALoja(numeroDoPedido));
}
