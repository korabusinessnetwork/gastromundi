// @vitest-environment jsdom
// D-16: um identificador por aparelho, guardado neste navegador.
import { describe, it, expect, beforeEach } from "vitest";
import { idDoAparelho } from "./idDoAparelho";

beforeEach(() => localStorage.clear());

describe("idDoAparelho", () => {
  it("nasce uma vez e se mantém", () => {
    const a = idDoAparelho();
    expect(a).toMatch(/^[a-z0-9]{12}$/);
    expect(idDoAparelho()).toBe(a);
    expect(localStorage.getItem("kora.aparelho.id")).toBe(a);
  });

  it("valor estranho guardado é trocado por um novo", () => {
    localStorage.setItem("kora.aparelho.id", "x,y)");
    expect(idDoAparelho()).toMatch(/^[a-z0-9]{12}$/);
  });
});
