// Ponte KORA, o QR Code na impressora térmica (rodada 323).
//
// Quem desenha o código é a própria impressora: o programa manda o texto e o
// tamanho, pelo comando de QR Code do ESC/POS (GS ( k, cn = 49). Assim ele sai
// nítido, sem mandar imagem nem depender de biblioteca.
//
// O QR Code viaja num campo à parte do trabalho (`qrCode`), com os textos que
// só fazem sentido junto dele. As `linhas` continuam sendo o papel inteiro sem
// o código: programa antigo ignora o campo e imprime a conta certa, sem frase
// solta.

/** Limite do que se aceita: o maior código do Pix tem 214 letras. */
export const TEXTO_MAXIMO = 400;
/** Lado de cada quadrinho, em pontos da cabeça (0,125 mm cada). */
export const MODULO_PADRAO = 5;
const MODULO_MAXIMO = 16; // do comando
const LINHAS_JUNTO = 12;
const CARACTERES_LINHA = 400;

const comando = (fn, ...parametros) => {
  const tamanho = parametros.length + 2; // conta a partir de cn
  return [0x1d, 0x28, 0x6b, tamanho & 0xff, tamanho >> 8, 0x31, fn, ...parametros];
};

/**
 * Os bytes que fazem a impressora desenhar o QR Code, centralizado e com uma
 * linha em branco em cima e embaixo: a câmera precisa da margem clara.
 *
 * @param {string} texto só ASCII (ver validarQrCode)
 * @param {number} modulo lado do quadrinho, de 1 a 16
 * @returns {Buffer}
 */
export function bytesDoQrCode(texto, modulo) {
  return Buffer.from([
    0x0a,
    0x1b, 0x61, 0x01, // ESC a 1: centraliza (só vale no começo da linha)
    ...comando(0x41, 0x32, 0x00), // função 165: modelo 2, o de todo celular
    ...comando(0x43, modulo), // função 167: tamanho do quadrinho
    ...comando(0x45, 0x31), // função 169: correção de erro M, a mesma da tela
    ...comando(0x50, 0x30, ...Buffer.from(texto, "latin1")), // função 180: guarda o texto
    ...comando(0x51, 0x30), // função 181: imprime o que foi guardado
    0x0a,
    0x1b, 0x61, 0x00, // ESC a 0: o resto do papel volta para a esquerda
  ]);
}

const linhasLimpas = (lista) => (Array.isArray(lista) ? lista : [])
  .filter((l) => typeof l === "string")
  .slice(0, LINHAS_JUNTO)
  // Caractere de controle no texto viraria comando na impressora.
  .map((l) => l.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, CARACTERES_LINHA));

/**
 * O QR Code do corpo de POST /imprimir, conferido. Torto, devolve null, e o
 * papel sai sem ele: a conta não pode deixar de sair por causa do QR Code.
 *
 * @param {any} bruto
 * @param {number} totalDeLinhas quantas linhas tem o papel
 * @returns {{texto: string, modulo: number, depoisDaLinha: number, acima: string[], abaixo: string[]}|null}
 */
export function validarQrCode(bruto, totalDeLinhas) {
  const texto = bruto?.texto;
  if (typeof texto !== "string" || texto.length > TEXTO_MAXIMO || !/^[ -~]+$/.test(texto)) return null;
  const { modulo, depoisDaLinha } = bruto;
  return {
    texto,
    modulo: Number.isInteger(modulo) && modulo >= 1 && modulo <= MODULO_MAXIMO ? modulo : MODULO_PADRAO,
    depoisDaLinha: Number.isInteger(depoisDaLinha) && depoisDaLinha >= 0 ? Math.min(depoisDaLinha, totalDeLinhas) : totalDeLinhas,
    acima: linhasLimpas(bruto.acima),
    abaixo: linhasLimpas(bruto.abaixo),
  };
}
