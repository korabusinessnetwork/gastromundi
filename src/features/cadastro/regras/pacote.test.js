import { describe, it, expect } from "vitest";
import { PERIODOS_ASSINATURA, periodoDaAssinatura, precoDoPeriodoCentavos } from "./pacote";

describe("preço por período da assinatura", () => {
  it("1 mês é a mensalidade cheia", () => {
    expect(precoDoPeriodoCentavos(1, 89.9)).toBe(8990);
  });

  it("3 meses com 10%, 6 com 20% e 1 ano com 40%, em centavos", () => {
    expect(precoDoPeriodoCentavos(3, 89.9)).toBe(24273);
    expect(precoDoPeriodoCentavos(6, 89.9)).toBe(43152);
    expect(precoDoPeriodoCentavos(12, 89.9)).toBe(64728);
  });

  it("período que não existe não tem preço", () => {
    expect(precoDoPeriodoCentavos(2, 89.9)).toBeNull();
    expect(precoDoPeriodoCentavos("abc", 89.9)).toBeNull();
    expect(periodoDaAssinatura(24)).toBeNull();
  });

  it("os quatro períodos, em ordem", () => {
    expect(PERIODOS_ASSINATURA.map((p) => p.meses)).toEqual([1, 3, 6, 12]);
  });
});
