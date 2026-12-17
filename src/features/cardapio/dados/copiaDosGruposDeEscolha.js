// Cópia local dos grupos de escolha (sabor, ponto, tamanho) para o celular do
// garçom continuar tirando pedido quando abre sem internet.
//
// Rodada 195, ajuste do C8: o celular passou a perguntar a escolha antes de
// lançar, e para isso precisa da carga dos grupos. Aberto sem internet, a carga
// falhava e o cardápio inteiro travava, até o produto sem escolha, e o garçom
// perdia o lançamento que vai para a fila offline (src/lib/offline/snapshot.js).
// Esta cópia guarda a última carga boa e é usada quando a carga falha.
//
// Mesmo isolamento da cópia do bootstrap: carimbada com o estabelecimento do
// token da sessão, e lida só pelo mesmo estabelecimento. Sem estabelecimento
// conhecido, não guarda nem lê. O logout apaga a cópia pela mesma regra do
// snapshot (D-19, `limparCopiaAoSair`).

import { lerSnapshot, salvarSnapshot } from "@/lib/offline/snapshot";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";
import { lerTokenAuthLocal } from "@/utils/session";

export const CHAVE_COPIA_GRUPOS_DE_ESCOLHA = "kora.copia.gruposDeEscolha.v1";

const estabelecimentoDaSessao = () => estabelecimentoDoToken(lerTokenAuthLocal());

const storagePadrao = () => (typeof window !== "undefined" ? window.localStorage : null);

/**
 * Guarda a carga boa dos grupos de escolha por produto.
 *
 * @param {Record<string, object[]>} gruposPorProduto
 * @param {Storage | null} [storage]
 * @returns {boolean} se guardou
 */
export function guardarCopiaDosGruposDeEscolha(gruposPorProduto, storage = storagePadrao()) {
  const tenantId = estabelecimentoDaSessao();
  if (!tenantId || !storage) return false;
  return salvarSnapshot(storage, { gruposPorProduto }, tenantId, CHAVE_COPIA_GRUPOS_DE_ESCOLHA);
}

/**
 * A última carga boa dos grupos de escolha deste estabelecimento, ou null.
 *
 * @param {Storage | null} [storage]
 * @returns {Record<string, object[]> | null}
 */
export function lerCopiaDosGruposDeEscolha(storage = storagePadrao()) {
  const tenantId = estabelecimentoDaSessao();
  if (!tenantId || !storage) return null;
  const grupos = lerSnapshot(storage, tenantId, CHAVE_COPIA_GRUPOS_DE_ESCOLHA)?.gruposPorProduto;
  if (!grupos || typeof grupos !== "object" || Array.isArray(grupos)) return null;
  return grupos;
}
