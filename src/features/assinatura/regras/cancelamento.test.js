import { describe, it, expect } from "vitest";
import { prazoDeDevolucao, podeDevolver } from "../../../../supabase/functions/_shared/assinaturaRecarga.ts";

describe("prazo de devolução, 7 dias úteis", () => {
  it("pago numa segunda: o prazo vai até a quarta da semana seguinte", () => {
    // segunda 07/12/2026 + 7 dias úteis = terça, quarta, quinta, sexta, segunda, terça, quarta 16/12
    expect(prazoDeDevolucao("2026-12-07T15:00:00-03:00")).toBe("2026-12-16");
  });

  it("pago numa sexta: o fim de semana não conta", () => {
    expect(prazoDeDevolucao("2026-12-04T10:00:00-03:00")).toBe("2026-12-15");
  });

  it("usa o dia de Brasília: 23h de domingo em Brasília ainda é domingo", () => {
    expect(prazoDeDevolucao("2026-12-07T02:00:00Z")).toBe("2026-12-15");
  });

  it("dentro do prazo pode devolver; no dia seguinte, não", () => {
    const pago = "2026-12-07T15:00:00-03:00";
    expect(podeDevolver(pago, new Date("2026-12-16T22:00:00-03:00"))).toBe(true);
    expect(podeDevolver(pago, new Date("2026-12-17T08:00:00-03:00"))).toBe(false);
  });

  it("data inválida não devolve", () => {
    expect(prazoDeDevolucao("lixo")).toBeNull();
    expect(podeDevolver("lixo")).toBe(false);
  });
});
