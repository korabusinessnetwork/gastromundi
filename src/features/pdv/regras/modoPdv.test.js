import { describe, it, expect } from "vitest";
import {
  modoPdvValido, percentualTaxaValido, rotuloPercentual, modoPdvFoiEscolhido, ATENDIMENTOS, MODOS_PDV,
} from "./modoPdv";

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

// Rodada 234: o padrão (salão) e a escolha do dono são coisas diferentes. Os
// Primeiros passos só dão o atendimento por respondido com a escolha gravada.
describe("como é o atendimento, escolhido pelo estabelecimento", () => {
  it("só a escolha gravada conta, o padrão não", () => {
    expect(modoPdvFoiEscolhido("salao")).toBe(true);
    expect(modoPdvFoiEscolhido("balcao")).toBe(true);
    expect(modoPdvFoiEscolhido(undefined)).toBe(false);
    expect(modoPdvFoiEscolhido(null)).toBe(false);
    expect(modoPdvFoiEscolhido("loja")).toBe(false);
  });

  it("cada modo tem o nome e a ajuda que a tela mostra", () => {
    expect(ATENDIMENTOS.map((a) => a.id).sort()).toEqual([...MODOS_PDV].sort());
    for (const a of ATENDIMENTOS) {
      expect(a.nome).toBeTruthy();
      expect(a.ajuda).toBeTruthy();
    }
  });
});
