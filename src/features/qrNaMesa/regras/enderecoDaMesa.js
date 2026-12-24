import { urlDeAcessoDoTenant } from "@/lib/tenantSlug";

/**
 * O endereço que vai no QR Code: o do próprio estabelecimento, com o código da
 * mesa. A página se identifica só pelo código, e por isso ele não leva o número da
 * mesa nem o nome da loja.
 *
 * @param {string|null|undefined} slug - o do estabelecimento logado
 * @param {string} codigo - o da mesa, vindo do banco
 * @param {{origem?: string, rootDomain?: string}} [opcoes] - para teste
 * @returns {string|null} null quando não há endereço que abra: melhor não imprimir
 */
export function enderecoDaMesa(slug, codigo, opcoes) {
  const base = urlDeAcessoDoTenant(slug, opcoes);
  return base && codigo ? `${base}/mesa/${codigo}` : null;
}

/** "Mesa 5". A mesa cadastrada já como "Mesa 5" não vira "Mesa Mesa 5". */
export function rotuloDaMesa(numero) {
  const nome = String(numero ?? "").trim();
  return /^mesa\b/i.test(nome) ? nome : `Mesa ${nome}`;
}

/**
 * O endereço aberto é o da página da mesa? Para o `main.jsx`, que decide antes de as
 * rotas existirem: o cliente não instala o app inteiro no celular para ver o cardápio.
 */
export function ehPaginaDaMesa(caminho) {
  return /^\/mesa\/[^/]+\/?$/i.test(String(caminho ?? ""));
}
