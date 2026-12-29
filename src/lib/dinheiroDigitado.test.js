// Rodada 330 (TD096): o campo de número do navegador (`type="number"`), com a
// interface em inglês, descartava a vírgula: "8,50" virava 850 e "1,005" virava
// 1005, sem aviso. O campo de dinheiro passou a ser texto, e o que a pessoa digita
// é lido aqui, com vírgula ou ponto, e conferido antes de valer.
import { describe, it, expect } from "vitest";
import { lerValorDigitado, textoParaEditar, mesmoValor, valorGuardado, textoParaGuardar, fraseDoValorPerdido } from "./dinheiroDigitado";

const valor = (texto, opcoes) => lerValorDigitado(texto, opcoes).valor;
const erro = (texto, opcoes) => lerValorDigitado(texto, opcoes).erro;

describe("lerValorDigitado, o dinheiro como a pessoa escreve", () => {
  it.each([
    ["8,50", 8.5],
    ["8.50", 8.5],
    ["1.234,56", 1234.56],
    ["1234,56", 1234.56],
    ["1234.56", 1234.56],
    ["1,234.56", 1234.56],
    ["8", 8],
    ["8,", 8],
    [",5", 0.5],
    ["0", 0],
    ["0,00", 0],
    ["1.234.567,89", 1234567.89],
    ["1.234.567", 1234567],
    ["  8,50  ", 8.5],
    ["R$ 8,50", 8.5],
    ["r$8,50", 8.5],
  ])("%j vale %s", (texto, esperado) => {
    expect(lerValorDigitado(texto)).toEqual({ vazio: false, valor: esperado, erro: null });
  });

  it("o valor é o mesmo número que o texto com ponto daria (1,15 é 1.15, não 1.1499...)", () => {
    expect(valor("1,15")).toBe(1.15);
    expect(valor("0,07")).toBe(0.07);
    expect(valor("32,99")).toBe(32.99);
  });

  it.each(["", "   ", null, undefined])("%j é campo vazio, sem erro", (texto) => {
    expect(lerValorDigitado(texto)).toEqual({ vazio: true, valor: null, erro: null });
  });

  it("letras e outros sinais são recusados com o exemplo do jeito certo", () => {
    for (const texto of ["abc", "8,5x", "8 50", "R$", ",", ".", "+8", "8%"]) {
      expect(erro(texto), texto).toBe("Digite só números, com vírgula nos centavos. Exemplo: 8,50");
    }
  });

  it("negativo é recusado", () => {
    expect(erro("-5")).toBe("O valor não pode ser negativo.");
    expect(erro("-0,50")).toBe("O valor não pode ser negativo.");
  });

  it("mais de dois números depois da vírgula é recusado, em vez de arredondar calado", () => {
    expect(erro("1,005")).toBe("Use no máximo dois números depois da vírgula. Exemplo: 8,50");
    expect(erro("8,505")).toBe("Use no máximo dois números depois da vírgula. Exemplo: 8,50");
    expect(erro("0.045")).toBe("Use no máximo dois números depois da vírgula. Exemplo: 8,50");
  });

  it("ponto com três números depois pode ser mil ou centavos: pergunta em vez de adivinhar", () => {
    expect(erro("1.234")).toBe("Se for mil reais ou mais, escreva com vírgula nos centavos: 1.234,00");
    expect(erro("12.500")).toBe("Se for mil reais ou mais, escreva com vírgula nos centavos: 12.500,00");
  });

  it("ponto de milhar fora do lugar é recusado", () => {
    for (const texto of ["1.23,45", "12.34.567", "1.2345,00", "1,234,56"]) {
      expect(erro(texto), texto).toMatch(/^(Confira os pontos|Use uma vírgula só)/);
    }
    expect(erro("1.23,45")).toBe("Confira os pontos: o ponto separa o milhar, como em 1.234,56");
    expect(erro("1,234,56")).toBe("Use uma vírgula só, antes dos centavos. Exemplo: 1.234,56");
  });

  it("valor que não cabe no banco é recusado com o maior que cabe", () => {
    expect(valor("9999999999,99")).toBe(9999999999.99);
    expect(erro("10000000000")).toBe("Valor grande demais: o maior que o sistema guarda é R$ 9.999.999.999,99.");
    expect(erro("99999999999999999999")).toBe("Valor grande demais: o maior que o sistema guarda é R$ 9.999.999.999,99.");
  });

  it("com mais casas (o custo de 1 grama), aceita até as casas pedidas", () => {
    expect(valor("0,045", { casas: 6 })).toBe(0.045);
    expect(valor("0.045", { casas: 6 })).toBe(0.045);
    expect(valor("1,5", { casas: 6 })).toBe(1.5);
    expect(valor("1.234,0045", { casas: 6 })).toBe(1234.0045);
    expect(erro("0,0000001", { casas: 6 })).toBe("Use no máximo seis números depois da vírgula.");
    // O ponto com três números e algo antes dele continua ambíguo. Com mais de
    // duas casas, as duas leituras valem, e a frase mostra as duas (ajuste 2 da
    // revisão da rodada 330): o litro a R$ 5,879 e o milhar.
    expect(erro("1.234", { casas: 6 })).toBe("Se for R$ 1 e pouco, escreva 1,234; se for mil reais ou mais, escreva 1.234,00");
  });

  it("com mais casas, \"5.879\" mostra as duas leituras, sem jargão (ajuste 2 da rodada 330)", () => {
    expect(erro("5.879", { casas: 10 })).toBe("Se for R$ 5 e pouco, escreva 5,879; se for mil reais ou mais, escreva 5.879,00");
    expect(erro("12.500", { casas: 6 })).toBe("Se for R$ 12 e pouco, escreva 12,500; se for mil reais ou mais, escreva 12.500,00");
    expect(erro("05.879", { casas: 6 })).toBe("Se for R$ 5 e pouco, escreva 5,879; se for mil reais ou mais, escreva 5.879,00");
    // E as duas escritas que a frase sugere são aceitas.
    expect(valor("5,879", { casas: 10 })).toBe(5.879);
    expect(valor("5.879,00", { casas: 10 })).toBe(5879);
    // Com duas casas, "5,879" não cabe: a frase continua só com o milhar.
    expect(erro("5.879")).toBe("Se for mil reais ou mais, escreva com vírgula nos centavos: 5.879,00");
  });

  // Ajuste 3 da revisão da rodada 330: com quatro números ou mais antes do
  // ponto, ele não pode ser o do milhar (que seria "1.000.500"), e a frase das
  // duas escritas sugeria uma que o próprio campo recusa. O ponto é o dos
  // centavos: nos campos com mais casas, vale; no dinheiro, a regra das casas.
  it("com quatro números ou mais antes do ponto, o ponto é o dos centavos (ajuste 3 da rodada 330)", () => {
    expect(valor("1000.500", { casas: 6 })).toBe(1000.5);
    expect(valor("12345.678", { casas: 6 })).toBe(12345.678);
    expect(valor("1000.500", { casas: 10 })).toBe(1000.5);
    expect(valor("0001.234", { casas: 6 })).toBe(1.234);
    expect(erro("1000.500")).toBe("Use no máximo dois números depois da vírgula. Exemplo: 8,50");
    expect(erro("12345.678")).toBe("Use no máximo dois números depois da vírgula. Exemplo: 8,50");
    expect(valor("1000.50")).toBe(1000.5);
    // Com um a três números antes do ponto, continua a pergunta.
    expect(erro("123.456", { casas: 6 })).toBe("Se for R$ 123 e pouco, escreva 123,456; se for mil reais ou mais, escreva 123.456,00");
    expect(erro("123.456")).toBe("Se for mil reais ou mais, escreva com vírgula nos centavos: 123.456,00");
  });

  // Ajuste 3 da revisão da rodada 330: quem digita "1.234,56" passa por
  // "1.234". A leitura marca a pergunta do ponto para o campo só mostrá-la ao
  // sair dele; as outras recusas não levam a marca.
  it("a pergunta do ponto vem marcada como dúvida, e as outras recusas não", () => {
    expect(lerValorDigitado("1.234")).toEqual({
      vazio: false, valor: null, erro: "Se for mil reais ou mais, escreva com vírgula nos centavos: 1.234,00", duvida: true,
    });
    expect(lerValorDigitado("8,5x").duvida).toBeUndefined();
    expect(lerValorDigitado("1,005").duvida).toBeUndefined();
    expect(lerValorDigitado("1.234,56")).toEqual({ vazio: false, valor: 1234.56, erro: null });
  });

  it("o milhar ainda pela metade (\"1.234.\", \"1.234.5\", a caminho de \"1.234.567,89\") também é dúvida", () => {
    for (const texto of ["1.234.", "1.234.5", "1.234.56", "12.345.6"]) {
      expect(lerValorDigitado(texto), texto).toEqual({
        vazio: false, valor: null, erro: "Confira os pontos: o ponto separa o milhar, como em 1.234,56", duvida: true,
      });
    }
    // O ponto fora do lugar, que nenhuma tecla a mais conserta, continua recusa na hora.
    for (const texto of ["1.23.4", "12.34.567", "1234.567.8"]) {
      expect(lerValorDigitado(texto).duvida, texto).toBeUndefined();
      expect(erro(texto), texto).toBe("Confira os pontos: o ponto separa o milhar, como em 1.234,56");
    }
  });

  it("percentual: vírgula e ponto, sem o exemplo de centavos", () => {
    const pct = { percentual: true };
    expect(valor("2,5", pct)).toBe(2.5);
    expect(valor("2.5", pct)).toBe(2.5);
    expect(valor("12", pct)).toBe(12);
    expect(valor("12%", pct)).toBe(12);
    expect(erro("abc", pct)).toBe("Digite só números, com vírgula se precisar. Exemplo: 2,5");
    expect(erro("-3", pct)).toBe("O percentual não pode ser negativo.");
    expect(erro("2,555", pct)).toBe("Use no máximo dois números depois da vírgula. Exemplo: 2,5");
    // No percentual, "1.234" não é mil: é número com casas demais.
    expect(erro("1.234", pct)).toBe("Use no máximo dois números depois da vírgula. Exemplo: 2,5");
  });
});

describe("textoParaEditar, o valor guardado mostrado com vírgula", () => {
  it.each([
    [8.5, "8,50"],
    [8, "8,00"],
    [0, "0,00"],
    [1234.56, "1234,56"],
    ["8.5", "8,50"],
    ["32.50", "32,50"],
    [null, ""],
    [undefined, ""],
    ["", ""],
    [Number.NaN, ""],
  ])("%j aparece como %j", (guardado, texto) => {
    expect(textoParaEditar(guardado)).toBe(texto);
  });

  it("com mais casas, mostra as que o valor tem, e pelo menos duas", () => {
    expect(textoParaEditar(0.045, { casas: 6 })).toBe("0,045");
    expect(textoParaEditar("0.012990", { casas: 6 })).toBe("0,01299");
    expect(textoParaEditar(3, { casas: 6 })).toBe("3,00");
  });

  it("percentual sem casas de enfeite", () => {
    expect(textoParaEditar(12, { percentual: true })).toBe("12");
    expect(textoParaEditar(2.5, { percentual: true })).toBe("2,5");
    expect(textoParaEditar("1.65", { percentual: true })).toBe("1,65");
  });
});

describe("valorGuardado e mesmoValor, o que o campo compara para saber se o valor mudou por fora", () => {
  it("o guardado vira número, e o vazio vira null", () => {
    expect(valorGuardado(8.5)).toBe(8.5);
    expect(valorGuardado("8.50")).toBe(8.5);
    expect(valorGuardado("8,50")).toBe(8.5);
    expect(valorGuardado("")).toBeNull();
    expect(valorGuardado(null)).toBeNull();
    expect(Number.isNaN(valorGuardado(Number.NaN))).toBe(true);
    expect(Number.isNaN(valorGuardado("abc"))).toBe(true);
  });

  it("8.5 e \"8.50\" são o mesmo valor; NaN é igual a NaN; vazio é igual a vazio", () => {
    expect(mesmoValor(8.5, "8.50")).toBe(true);
    expect(mesmoValor(Number.NaN, Number.NaN)).toBe(true);
    expect(mesmoValor(null, "")).toBe(true);
    expect(mesmoValor(null, 0)).toBe(false);
    expect(mesmoValor(8.5, 8.51)).toBe(false);
  });
});

describe("textoParaGuardar, o valor no formato que as listas em jsonb sempre guardaram", () => {
  it("o número vira o texto com ponto, como o campo de número do navegador entregava", () => {
    expect(textoParaGuardar(8.5)).toBe("8.5");
    expect(textoParaGuardar(0.0125)).toBe("0.0125");
    expect(textoParaGuardar(1234.56)).toBe("1234.56");
  });

  it("vazio fica vazio, e o texto que já veio do banco fica como está", () => {
    expect(textoParaGuardar(null)).toBe("");
    expect(textoParaGuardar(undefined)).toBe("");
    expect(textoParaGuardar("")).toBe("");
    expect(textoParaGuardar("42")).toBe("42");
  });
});

// Ajuste 1 da revisão da rodada 330.
describe("o preço da nota manual, com as dez casas que a NF-e permite", () => {
  it("aceita até dez casas e diz o limite por extenso", () => {
    expect(valor("0,0870000000", { casas: 10 })).toBe(0.087);
    expect(valor("1.234,56", { casas: 10 })).toBe(1234.56);
    expect(erro("0,00000000001", { casas: 10 })).toBe("Use no máximo dez números depois da vírgula.");
    expect(textoParaEditar(0.087, { casas: 10 })).toBe("0,087");
  });
});

describe("fraseDoValorPerdido, o campo que volta vazio com a tela guardando NaN", () => {
  it("manda digitar de novo, no dinheiro e no percentual, sem jargão", () => {
    expect(fraseDoValorPerdido()).toBe("Digite de novo: o que estava escrito não é um valor. Exemplo: 8,50");
    expect(fraseDoValorPerdido({ percentual: true })).toBe("Digite de novo: o que estava escrito não é um percentual. Exemplo: 2,5");
  });
});
