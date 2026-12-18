import { describe, it, expect } from "vitest";
import { focoRecente, FOCO_VALE_MS } from "./focoDoPedido";

describe("focoRecente", () => {
  const agora = Date.parse("2026-12-18T20:00:00Z");

  it("o toque de agora há pouco ainda vale", () => {
    expect(focoRecente({ id: "p1", em: agora }, agora)).toBe(true);
    expect(focoRecente({ id: "p1", em: agora - FOCO_VALE_MS }, agora)).toBe(true);
  });

  it("o toque de horas atrás não muda mais a tela", () => {
    expect(focoRecente({ id: "p1", em: agora - FOCO_VALE_MS - 1 }, agora)).toBe(false);
    expect(focoRecente({ id: "p1", em: agora - 10 * 3_600_000 }, agora)).toBe(false);
  });

  it("sem foco, ou foco sem hora, não vale", () => {
    expect(focoRecente(null, agora)).toBe(false);
    expect(focoRecente(undefined, agora)).toBe(false);
    expect(focoRecente({ id: "p1" }, agora)).toBe(false);
    expect(focoRecente({ id: "p1", em: Number.NaN }, agora)).toBe(false);
  });

  it("sem o segundo argumento usa o relógio de agora", () => {
    expect(focoRecente({ id: "p1", em: Date.now() })).toBe(true);
    expect(focoRecente({ id: "p1", em: Date.now() - 60_000 })).toBe(false);
  });
});
