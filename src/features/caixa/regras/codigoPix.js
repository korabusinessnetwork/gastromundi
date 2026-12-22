// Código do Pix estático com valor (BR Code), montado neste aparelho: sem
// gateway, sem serviço pago e sem internet. É o texto que vai dentro do QR Code
// e o mesmo do "Pix copia e cola". Rodada 230.
//
// O formato é o do Manual de Padrões para Iniciação do Pix, do Banco Central:
// uma fila de campos "identificador, tamanho em dois dígitos, conteúdo", com um
// CRC no fim. O teste confere com o exemplo do manual.

import { round2 } from "@/features/caixa/regras/vendas";

/** Limites do formato para o nome de quem recebe e a cidade. */
export const LIMITE_NOME_PIX = 25;
export const LIMITE_CIDADE_PIX = 15;
const LIMITE_CHAVE = 77;
// O campo do valor tem até 13 caracteres: 9999999999.99.
const VALOR_MAXIMO = 9999999999.99;

const campo = (id, conteudo) => `${id}${String(conteudo.length).padStart(2, "0")}${conteudo}`;

/**
 * Texto como o Pix aceita: sem acento, só letra, número e pontuação simples, e
 * cortado no limite. "Pão de Açúcar" vira "Pao de Acucar".
 *
 * @param {unknown} bruto
 * @param {number} limite
 * @returns {string} vazio quando não sobra nada
 */
export function textoDoPix(bruto, limite) {
  return String(bruto ?? "")
    .normalize("NFD")
    .replace(/\s+/g, " ")
    .replace(/[^ -~]/g, "")
    .trim()
    .slice(0, limite)
    .trim();
}

/**
 * CRC16-CCITT (polinômio 0x1021, início 0xFFFF) em quatro dígitos hexadecimais
 * maiúsculos. No código do Pix a conta inclui o próprio "6304" do campo do CRC.
 *
 * @param {string} texto só ASCII
 * @returns {string}
 */
export function crc16Pix(texto) {
  let crc = 0xffff;
  for (let i = 0; i < texto.length; i++) {
    crc ^= texto.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * O código do Pix para cobrar `valor` na chave do estabelecimento.
 *
 * Devolve null quando não dá para cobrar com ele (valor zero ou inválido,
 * cadastro incompleto): a tela então não mostra QR Code nenhum, em vez de
 * mostrar um que cobra errado.
 *
 * @param {{ chave: string, nome: string, cidade: string, valor: number }} p a
 *   chave já normalizada (normalizarChavePix)
 * @returns {string|null}
 */
export function montarCodigoPix({ chave, nome, cidade, valor } = {}) {
  const centavos = typeof valor === "number" ? round2(valor) : 0;
  if (!(centavos > 0) || centavos > VALOR_MAXIMO) return null;

  const chaveTexto = typeof chave === "string" ? chave : "";
  // Só ASCII visível e sem espaço, até o limite do formato.
  if (!/^[!-~]+$/.test(chaveTexto) || chaveTexto.length > LIMITE_CHAVE) return null;

  const nomeTexto = textoDoPix(nome, LIMITE_NOME_PIX);
  const cidadeTexto = textoDoPix(cidade, LIMITE_CIDADE_PIX);
  if (!nomeTexto || !cidadeTexto) return null;

  const semCrc = [
    campo("00", "01"),
    campo("26", campo("00", "br.gov.bcb.pix") + campo("01", chaveTexto)),
    campo("52", "0000"),
    campo("53", "986"),
    campo("54", centavos.toFixed(2)),
    campo("58", "BR"),
    campo("59", nomeTexto),
    campo("60", cidadeTexto),
    campo("62", campo("05", "***")),
    "6304",
  ].join("");
  return semCrc + crc16Pix(semCrc);
}
