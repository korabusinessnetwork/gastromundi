// Ajuste 3 da integração da rodada 298 e ajuste 4 da integração da rodada 300: o
// preço com três casas. products.price é numeric(12,2), e o Postgres arredonda o
// que chega com mais casas meio para longe do zero, sobre o texto decimal. Medido
// num Postgres 16 descartável: 1.005 vira 1.01, 32.995 vira 33.00 e 2.135 vira 2.14.
// A conta em ponto flutuante, Math.round(v * 100), dá 100, 3299 e 213 (1.005 em
// binário é 1,00499999...), e a tela que conferia o preço tentado assim não achava
// o produto gravado sem resposta e cadastrava outro.
import { describe, it, expect } from "vitest";
import { arredondarPreco, centavosDoPreco, fraseDoPrecoGrandeDemais, precoGrandeDemais } from "./arredondarPreco";

describe("centavosDoPreco, como o banco arredonda o numeric(12,2)", () => {
  it.each([
    ["1.005", 101],
    ["32.995", 3300],
    ["2.135", 214],
  ])("o texto %s dá %i centavos, meio para longe do zero", (texto, centavos) => {
    expect(centavosDoPreco(texto)).toBe(centavos);
  });

  it.each([
    [1.005, 101],
    [32.995, 3300],
    [2.135, 214],
  ])("o número %s também, pelo texto com que ele vai para o banco", (numero, centavos) => {
    expect(centavosDoPreco(numero)).toBe(centavos);
  });

  it("a conta em ponto flutuante dá outro resultado nos mesmos três preços (é o defeito que esta regra evita)", () => {
    expect([1.005, 32.995, 2.135].map((v) => Math.round(v * 100))).toEqual([100, 3299, 213]);
  });

  it("abaixo do meio, desce; acima, sobe", () => {
    expect(centavosDoPreco("1.0049")).toBe(100);
    expect(centavosDoPreco("1.0051")).toBe(101);
    expect(centavosDoPreco("0.004")).toBe(0);
    expect(centavosDoPreco("0.005")).toBe(1);
  });

  it("no negativo, o meio vai para longe do zero, como no banco", () => {
    expect(centavosDoPreco("-1.005")).toBe(-101);
    expect(centavosDoPreco("-0.004")).toBe(0);
  });

  it("o preço com até duas casas não muda, venha como texto do banco ou como número", () => {
    expect(centavosDoPreco("32.50")).toBe(3250);
    expect(centavosDoPreco(32.5)).toBe(3250);
    expect(centavosDoPreco("12")).toBe(1200);
    expect(centavosDoPreco(0)).toBe(0);
    expect(centavosDoPreco("007.10")).toBe(710);
  });

  it("aceita a vírgula e o expoente que o campo de número aceita", () => {
    expect(centavosDoPreco("1,005")).toBe(101);
    expect(centavosDoPreco("1e2")).toBe(10000);
    expect(centavosDoPreco("1.0055e1")).toBe(1006);
    expect(centavosDoPreco(1e-7)).toBe(0);
  });

  it("o que não é número dá NaN, e o número grande demais para o banco, infinito", () => {
    for (const lixo of ["", "  ", ".", "abc", "1.2.3", "12abc", null, undefined, Number.NaN]) {
      expect(centavosDoPreco(lixo)).toBeNaN();
    }
    expect(centavosDoPreco(Number.POSITIVE_INFINITY)).toBeNaN();
    expect(centavosDoPreco("1e999999999")).toBe(Number.POSITIVE_INFINITY);
    expect(centavosDoPreco("-1e400")).toBe(Number.NEGATIVE_INFINITY);
    expect(centavosDoPreco("0e999999999")).toBe(0);
  });
});

describe("arredondarPreco", () => {
  it.each([
    ["1.005", 1.01],
    ["32.995", 33],
    ["2.135", 2.14],
    [32.995, 33],
  ])("%s vira %s, o mesmo preço que o banco grava", (valor, preco) => {
    expect(arredondarPreco(valor)).toBe(preco);
  });

  it("vai para o banco com o texto de duas casas, que ele grava sem arredondar de novo", () => {
    expect(JSON.stringify({ price: arredondarPreco("1.005") })).toBe('{"price":1.01}');
    expect(String(arredondarPreco("1234567890.125"))).toBe("1234567890.13");
  });

  it("o zero não ganha sinal, e o que não é número continua NaN", () => {
    expect(Object.is(arredondarPreco("-0.001"), 0)).toBe(true);
    expect(arredondarPreco("")).toBeNaN();
  });
});

// Ajuste 5 da integração da rodada 300 (ponto 4): o preço que não cabe no banco.
// products.price é numeric(12,2): dez dígitos antes da vírgula e duas casas. O que
// passa disso (também depois de arredondado) o banco recusa, e o infinito do grande
// demais iria nulo no JSON.
describe("precoGrandeDemais e a frase dele", () => {
  it.each(["99999999999999999", "1e400", "10000000000", "9999999999.995", 1e11])("%s não cabe", (valor) => {
    expect(precoGrandeDemais(valor)).toBe(true);
  });

  it.each(["9999999999.99", "9999999999.994", 9999999999.99, "12", "0.004", "", "abc", null, "-1e400", "-99999999999999999"])(
    "%s não é grande demais (o negativo e o vazio têm a frase deles)",
    (valor) => {
      expect(precoGrandeDemais(valor)).toBe(false);
    },
  );

  it("a frase diz o maior preço e o que fazer, com o nome do produto quando há", () => {
    expect(fraseDoPrecoGrandeDemais()).toBe("O preço é grande demais: o maior que o sistema guarda é R$ 9.999.999.999,99. Confira o preço digitado.");
    expect(fraseDoPrecoGrandeDemais("Coca lata")).toBe("O preço de “Coca lata” é grande demais: o maior que o sistema guarda é R$ 9.999.999.999,99. Confira o preço digitado.");
  });
});
