// Prova de que este Kora Printer conhece a chave da casa (rodada 0.5 da
// revisão de 2026-12, P-01).
//
// O celular do garçom acha o Kora Printer pelo anúncio na rede, e qualquer
// aparelho do Wi-Fi pode anunciar o mesmo id. Antes de trocar de endereço, o
// celular manda um desafio aleatório e confere a resposta com a chave que ele
// já tem. A chave nunca viaja nessa troca: só a assinatura do desafio.
import { createHmac, randomBytes } from "node:crypto";

const DESAFIO = /^[0-9a-f]{32,128}$/i;

/** @param {unknown} desafio */
export function desafioValido(desafio) {
  return typeof desafio === "string" && DESAFIO.test(desafio);
}

/**
 * @param {string} token chave da casa
 * @param {string} desafio já validado por desafioValido
 * @returns {string} HMAC-SHA256 em hexadecimal
 */
export function provaDoDesafio(token, desafio) {
  return createHmac("sha256", token).update(`kora-prova:${desafio}`).digest("hex");
}

/**
 * Configuração com a chave da casa trocada (P-02). Todo celular pareado deixa
 * de funcionar e precisa ser ligado de novo com um código. O resto da
 * configuração, como o vínculo com o estabelecimento, continua igual.
 * @param {object} config
 * @param {Date} [agora]
 */
export function configComChaveNova(config, agora = new Date()) {
  return { ...config, token: randomBytes(16).toString("hex"), chaveTrocadaEm: agora.toISOString() };
}
