import { describe, it, expect } from "vitest";
import { sugestoesDeNotas, aplicarTecla } from "./dinheiroRapido";

describe("sugestoesDeNotas", () => {
  it("valor exato e as próximas notas redondas", () => {
    expect(sugestoesDeNotas(69)).toEqual([69, 70, 80, 100]);
    expect(sugestoesDeNotas(12.5)).toEqual([12.5, 15, 20, 50]);
  });

  it("não repete quando o total já é redondo", () => {
    expect(sugestoesDeNotas(50)).toEqual([50, 60, 100, 200]);
  });

  it("nada para total zerado", () => {
    expect(sugestoesDeNotas(0)).toEqual([]);
  });
});

describe("aplicarTecla", () => {
  it("dígitos entram pela direita, em centavos", () => {
    let v = 0;
    for (const t of ["5", "0", "0", "0"]) v = aplicarTecla(v, t);
    expect(v).toBe(5000);
  });

  it("00, apagar e limpar", () => {
    expect(aplicarTecla(50, "00")).toBe(5000);
    expect(aplicarTecla(5000, "apagar")).toBe(500);
    expect(aplicarTecla(5000, "limpar")).toBe(0);
  });

  it("não passa do limite", () => {
    expect(aplicarTecla(99_999_999, "9")).toBe(99_999_999);
  });
});
