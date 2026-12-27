// Rodada 294 (QA de 24/12/2026, g13): o valor em R$ vai para a planilha como
// número com formato de moeda, e para o PDF como o texto de sempre.
import { describe, it, expect } from "vitest";
import {
  centavos, emReais, emPercentual, textoDaCelula, celulaDaPlanilha,
  FORMATO_REAIS, FORMATO_REAIS_COM_SINAL, FORMATO_PERCENTUAL,
} from "./celulasExportadas";

describe("emReais", () => {
  it("arredonda em centavos, sem a sobra do ponto flutuante nem o -0", () => {
    expect(emReais(0.1 + 0.2).valor).toBe(0.3);
    expect(emReais(35.699999999).valor).toBe(35.7);
    expect(Object.is(emReais(-0.001).valor, 0)).toBe(true);
    expect(centavos(undefined)).toBe(0);
    expect(centavos("12.345")).toBe(12.35);
  });
});

describe("textoDaCelula, o que o PDF escreve", () => {
  it("o dinheiro sai com duas casas, como antes desta rodada", () => {
    expect(textoDaCelula(emReais(27))).toBe("27.00");
    expect(textoDaCelula(emReais(-5))).toBe("-5.00");
  });
  it("a diferença de caixa leva o + na sobra, e só nela", () => {
    expect(textoDaCelula(emReais(20, { comSinal: true }))).toBe("+20.00");
    expect(textoDaCelula(emReais(0, { comSinal: true }))).toBe("0.00");
    expect(textoDaCelula(emReais(-20, { comSinal: true }))).toBe("-20.00");
  });
  it("a porcentagem sai com uma casa, e o resto como estava", () => {
    expect(textoDaCelula(emPercentual(45.55))).toBe("45.5");
    expect(textoDaCelula(null)).toBe("—");
    expect(textoDaCelula("")).toBe("");
    expect(textoDaCelula(3)).toBe("3");
    expect(textoDaCelula("Café")).toBe("Café");
  });
});

describe("celulaDaPlanilha, o que a planilha recebe", () => {
  it("o dinheiro vira número com formato de moeda, nunca texto", () => {
    expect(celulaDaPlanilha(emReais(27))).toEqual({ t: "n", v: 27, z: FORMATO_REAIS });
    expect(FORMATO_REAIS).toBe('"R$" #,##0.00');
  });
  it("a diferença guarda o sinal no formato, e o número continua número", () => {
    expect(celulaDaPlanilha(emReais(20, { comSinal: true }))).toEqual({ t: "n", v: 20, z: FORMATO_REAIS_COM_SINAL });
  });
  it("a porcentagem vira número com uma casa, sem perder a precisão", () => {
    expect(celulaDaPlanilha(emPercentual(33.3333))).toEqual({ t: "n", v: 33.3333, z: FORMATO_PERCENTUAL });
  });
  it("a célula deixada em branco fica vazia; texto e número vão como estão", () => {
    expect(celulaDaPlanilha("")).toBeNull();
    expect(celulaDaPlanilha(undefined)).toBeNull();
    expect(celulaDaPlanilha("Café")).toBe("Café");
    expect(celulaDaPlanilha(3)).toBe(3);
  });
});
