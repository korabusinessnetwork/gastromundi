import { describe, it, expect } from "vitest";
import { pixNaMaquininha } from "./pixNaMaquininha";

describe("pixNaMaquininha", () => {
  it("só com o add-on ligado e o Pix marcado para passar nela", () => {
    expect(pixNaMaquininha({ tefLigado: true, metodosTef: ["credito", "pix"] })).toBe(true);
    expect(pixNaMaquininha({ tefLigado: false, metodosTef: ["credito", "pix"] })).toBe(false);
    expect(pixNaMaquininha({ tefLigado: true, metodosTef: ["credito"] })).toBe(false);
    expect(pixNaMaquininha({ tefLigado: true, metodosTef: null })).toBe(false);
    expect(pixNaMaquininha({ tefLigado: undefined, metodosTef: undefined })).toBe(false);
  });
});
