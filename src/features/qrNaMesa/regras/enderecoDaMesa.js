import { urlDeAcessoDoTenant } from "@/lib/tenantSlug";
import { normalizarTexto } from "@/features/importacao/regras/planilha";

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

/** "5", "05", "Mesa 5" e "mesa nº 5" são a mesma mesa: a conta da `mesa_normalizada` do banco. */
export function mesaNormalizada(mesa) {
  const nome = normalizarTexto(mesa);
  const semMesa = nome.replace(/^mesa\s*(n[ºo°.]{0,2}\s*(?=[0-9]))?[#:.-]*\s*/, "") || nome;
  return /^[0-9]+$/.test(semMesa) ? semMesa.replace(/^0+(?=[0-9])/, "") : semMesa;
}

/** As duas escritas são da mesma mesa? Comanda sem mesa não é a mesma de nenhuma. */
export function mesmaMesa(uma, outra) {
  const nome = mesaNormalizada(uma);
  return nome !== "" && nome === mesaNormalizada(outra);
}
