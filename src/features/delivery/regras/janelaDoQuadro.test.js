import { describe, it, expect } from "vitest";
import { inicioDosEncerradosNoQuadro, HORAS_DE_ENCERRADOS_NO_QUADRO, marcoDaLeituraDeSeguranca } from "./janelaDoQuadro";

describe("inicioDosEncerradosNoQuadro", () => {
  it("os encerrados do quadro são os das últimas 24 horas", () => {
    expect(HORAS_DE_ENCERRADOS_NO_QUADRO).toBe(24);
    expect(inicioDosEncerradosNoQuadro(new Date("2026-12-18T20:00:00Z"))).toBe("2026-12-17T20:00:00.000Z");
  });

  it("de madrugada, ainda pega o turno da noite anterior", () => {
    // 00:30 em Brasília (03:30 UTC): o pedido entregue às 23:50 continua.
    const inicio = inicioDosEncerradosNoQuadro(new Date("2026-12-19T03:30:00Z"));
    expect(inicio < "2026-12-19T02:50:00.000Z").toBe(true);
  });

  it("sem argumento usa o relógio de agora", () => {
    const antes = Date.now();
    const inicio = Date.parse(inicioDosEncerradosNoQuadro());
    expect(antes - inicio).toBeGreaterThanOrEqual(24 * 3_600_000 - 5);
    expect(antes - inicio).toBeLessThan(24 * 3_600_000 + 1000);
  });
});

describe("marcoDaLeituraDeSeguranca", () => {
  const agora = new Date("2026-12-18T20:00:00Z");
  const inicio = "2026-12-17T20:00:00.000Z";

  it("lista com pedido de hoje: pergunta pelo que é mais novo que ele, com o texto do banco intacto", () => {
    const criado = "2026-12-18T19:10:00.123456+00:00";
    expect(marcoDaLeituraDeSeguranca(criado, agora)).toBe(criado);
  });

  it("lista vazia: pergunta a partir do começo da janela, nunca por qualquer pedido", () => {
    expect(marcoDaLeituraDeSeguranca(null, agora)).toBe(inicio);
    expect(marcoDaLeituraDeSeguranca(undefined, agora)).toBe(inicio);
  });

  it("só um pedido em andamento de dias atrás: o entregue de ontem cedo não conta como novo", () => {
    expect(marcoDaLeituraDeSeguranca("2026-12-15T12:00:00+00:00", agora)).toBe(inicio);
  });

  it("data que não se lê cai no começo da janela", () => {
    expect(marcoDaLeituraDeSeguranca("ontem", agora)).toBe(inicio);
  });

  it("sem o segundo argumento usa o relógio de agora", () => {
    const marco = Date.parse(marcoDaLeituraDeSeguranca(null));
    expect(Date.now() - marco).toBeGreaterThanOrEqual(24 * 3_600_000 - 5);
    expect(Date.now() - marco).toBeLessThan(24 * 3_600_000 + 1000);
  });
});
