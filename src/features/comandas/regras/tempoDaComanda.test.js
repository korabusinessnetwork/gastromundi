import { describe, it, expect } from "vitest";
import { tempoDaComanda } from "./tempoDaComanda";

const AGORA = new Date("2026-11-28T12:00:00.000Z").getTime();
const ha = (min) => new Date(AGORA - min * 60000).toISOString();

describe("tempoDaComanda", () => {
  it("menos de um minuto é agora", () => {
    expect(tempoDaComanda(ha(0), AGORA)).toEqual({ label: "agora", tom: "agora" });
  });

  it("minutos, com alerta a partir de meia hora", () => {
    expect(tempoDaComanda(ha(12), AGORA)).toEqual({ label: "12min", tom: "normal" });
    expect(tempoDaComanda(ha(45), AGORA)).toEqual({ label: "45min", tom: "alerta" });
  });

  it("horas e minutos a partir de uma hora", () => {
    expect(tempoDaComanda(ha(210), AGORA)).toEqual({ label: "3h30min", tom: "atraso" });
    expect(tempoDaComanda(ha(120), AGORA)).toEqual({ label: "2h", tom: "atraso" });
  });

  it("a partir de um dia conta em dias: \"2045h\" ninguém lê de relance", () => {
    expect(tempoDaComanda(ha(24 * 60), AGORA)).toEqual({ label: "1 dia", tom: "atraso" });
    expect(tempoDaComanda(ha(2045 * 60), AGORA)).toEqual({ label: "85 dias", tom: "atraso" });
  });

  it("sem data não escreve nada", () => {
    expect(tempoDaComanda(null, AGORA)).toEqual({ label: "", tom: "normal" });
  });
});
