import { describe, it, expect } from "vitest";
import { modoPdvValido, percentualTaxaValido, rotuloPercentual } from "./modoPdv";

describe("modo do PDV", () => {
  it("aceita salão e balcão, o resto vira salão", () => {
    expect(modoPdvValido("balcao")).toBe("balcao");
    expect(modoPdvValido("salao")).toBe("salao");
    expect(modoPdvValido(undefined)).toBe("salao");
    expect(modoPdvValido("loja")).toBe("salao");
  });
});

describe("percentual da taxa de serviço", () => {
  it("usa o valor do estabelecimento dentro do limite", () => {
    expect(percentualTaxaValido(12.5)).toBe(12.5);
    expect(percentualTaxaValido("8")).toBe(8);
  });

  it("valor torto cai nos 10% de costume", () => {
    expect(percentualTaxaValido(null)).toBe(10);
    expect(percentualTaxaValido(0)).toBe(10);
    expect(percentualTaxaValido(-5)).toBe(10);
    expect(percentualTaxaValido(50)).toBe(10);
    expect(percentualTaxaValido("abc")).toBe(10);
  });

  it("mostra com vírgula", () => {
    expect(rotuloPercentual(12.5)).toBe("12,5%");
    expect(rotuloPercentual(10)).toBe("10%");
  });
});
