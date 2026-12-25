// O preço como o banco o grava (ajuste 3 da integração da rodada 298 e ajuste 4 da
// integração da rodada 300). products.price é numeric(12,2), e o Postgres arredonda
// o que chega com mais de duas casas meio para longe do zero, sobre o texto decimal:
// 1.005 vira 1.01, 32.995 vira 33.00 e 2.135 vira 2.14. A conta em ponto flutuante,
// Math.round(v * 100), dá 100, 3299 e 213, porque 1.005 em binário é 1,00499999...;
// a tela que conferia o preço tentado assim não achava o produto gravado sem
// resposta e cadastrava outro. Nenhuma das telas de produto novo impede a terceira
// casa (o campo de número com step 0.01 não valida sem formulário).
//
// Aqui a conta é feita nos dígitos do texto, sem passar por binário. O número vira
// texto como vai para o banco: String(n) é o mesmo texto que o JSON leva.
//
// Usado no produto novo dentro de um grupo de escolha (NovosProdutosInline), na
// janela do produto do Delivery (ModalProduto) e na conferência do cadastro sem
// resposta (cadastroSemResposta.js). O round2 do caixa (caixa/regras/vendas.js) não
// serve aqui: ele faz a conta em binário e dá 32.99 para 32.995.

// Sinal, parte inteira, casas (com ponto ou vírgula) e o expoente que o campo de
// número aceita ("1e2").
const DECIMAL = /^([+-]?)(\d*)(?:[.,](\d*))?(?:[eE]([+-]?\d+))?$/;
// Mais dígitos inteiros que isso não cabe em numeric(12,2) nem num número exato.
const DIGITOS_DEMAIS = 17;

/**
 * O preço em centavos inteiros, arredondado como o banco arredonda o numeric(12,2):
 * meio para longe do zero, pelo primeiro dígito que sai. Pura.
 *
 * @param {number|string|null|undefined} valor - o texto do campo, o número que vai
 *   para o banco ou o preço que o banco devolveu ("32.50")
 * @returns {number} os centavos; NaN se não é número; infinito se é grande demais
 */
export function centavosDoPreco(valor) {
  if (typeof valor === "number" && !Number.isFinite(valor)) return Number.NaN;
  const texto = typeof valor === "number" ? String(valor) : String(valor ?? "").trim();
  const partes = DECIMAL.exec(texto);
  if (!partes || (!partes[2] && !partes[3])) return Number.NaN;
  const [, sinal, inteira = "", casas = "", expoente = "0"] = partes;
  const negativo = sinal === "-";

  // Os zeros da frente não mudam o número; tirá-los deixa só os dígitos que contam.
  const todos = inteira + casas;
  const zeros = todos.length - todos.replace(/^0+/, "").length;
  const digitos = todos.slice(zeros);
  if (!digitos) return 0;
  // Quantos dígitos ficam antes da vírgula dos centavos (duas casas depois da vírgula).
  const corte = inteira.length - zeros + Number(expoente) + 2;
  if (corte > DIGITOS_DEMAIS) return negativo ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;
  if (corte < 0) return 0;

  const ficam = corte >= digitos.length ? digitos.padEnd(corte, "0") : digitos.slice(0, corte);
  const sobe = corte < digitos.length && digitos[corte] >= "5";
  const centavos = Number(ficam || "0") + (sobe ? 1 : 0);
  if (centavos === 0) return 0;
  return negativo ? -centavos : centavos;
}

/**
 * O preço com duas casas, o mesmo que o banco grava. Vai para o banco já assim, e é
 * esse o preço tentado que a conferência do cadastro sem resposta compara. Pura.
 *
 * @param {number|string|null|undefined} valor
 * @returns {number} NaN se não é número
 */
export function arredondarPreco(valor) {
  const centavos = centavosDoPreco(valor);
  if (centavos === 0) return 0;
  return centavos / 100;
}
