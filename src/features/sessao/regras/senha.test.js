import { describe, it, expect } from "vitest";
import { MIN_SENHA, senhaCurta, MENSAGEM_SENHA_CURTA } from "./senha";

describe("senha mínima única (Onda 6, 3.2 do plano)", () => {
  it("o mínimo do sistema é 8 caracteres", () => {
    expect(MIN_SENHA).toBe(8);
  });

  it("7 caracteres é curta, 8 não é", () => {
    expect(senhaCurta("a".repeat(7))).toBe(true);
    expect(senhaCurta("a".repeat(8))).toBe(false);
    expect(senhaCurta(null)).toBe(true);
  });

  it("a frase diz o número, em português do dia a dia", () => {
    expect(MENSAGEM_SENHA_CURTA).toBe("Use pelo menos 8 caracteres.");
  });
});
