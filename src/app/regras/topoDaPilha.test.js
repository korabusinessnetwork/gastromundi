import { describe, it, expect } from "vitest";
import { quantoAPilhaDesce } from "./topoDaPilha";

const caixa = (left, right, top, bottom) => ({ left, right, top, bottom });
const NO_CELULAR = [caixa(12, 348, 12, 380)];
const NO_CANTO = [caixa(974, 1354, 12, 380)];

describe("quanto a pilha de avisos desce", () => {
  it("sem nada no alto, fica no lugar de sempre", () => {
    expect(quantoAPilhaDesce(NO_CELULAR, [])).toBe(0);
  });

  it("no celular, desce para depois do que está no alto, o mais baixo deles", () => {
    expect(quantoAPilhaDesce(NO_CELULAR, [caixa(40, 320, 10, 46.4), caixa(12, 348, 12, 96)])).toBe(104);
  });

  it("no computador, o que está no meio não encosta no canto, e ela não se mexe", () => {
    expect(quantoAPilhaDesce(NO_CANTO, [caixa(453, 913, 12, 96)])).toBe(0);
  });

  it("o que está escondido, sem altura, não conta", () => {
    expect(quantoAPilhaDesce(NO_CELULAR, [caixa(0, 360, 0, 0)])).toBe(0);
  });
});
