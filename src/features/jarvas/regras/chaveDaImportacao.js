// A chave de cada importação de cardápio pelo Jarvas (ajuste 1 da revisão da
// rodada 218). Gerada no aparelho quando a gravação é montada e mandada igual
// no "Tentar de novo": se a primeira chamada gravou e só a resposta se perdeu,
// o banco devolve a importação que já existe em vez de cadastrar tudo de novo
// (jarvas_importar_cardapio, 20270218).
//
// `crypto.randomUUID` só existe em contexto seguro (https ou localhost), e o
// PDV aberto pelo IP da rede local do restaurante não é. A reserva monta o
// uuid v4 com `crypto.getRandomValues`, e só sem Crypto nenhum usa
// Math.random: a chave não é segredo, só precisa não repetir. Ajuste da revisão
// da rodada 336: a função saiu daqui para src/lib/uuid.js (`novoUuid`), a mesma
// da chave do cadastro de produto e do id do aparelho na vitrine.

import { novoUuid } from "@/lib/uuid";

/** @returns {string} uuid v4 */
export function novaChaveDeImportacao() {
  return novoUuid();
}
