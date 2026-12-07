import { describe, it, expect } from "vitest";
import { mensagemDeFalha } from "./mensagemDeFalha";

const RECADO = "Não foi possível registrar o pagamento. Tente novamente.";

describe("mensagemDeFalha", () => {
  it("passa a recusa em português montada pelo PDV", () => {
    expect(mensagemDeFalha(new Error("Comanda em uso por Ana. Aguarde liberar."), RECADO))
      .toBe("Comanda em uso por Ana. Aguarde liberar.");
  });

  it("passa a recusa de propósito do banco (P0001)", () => {
    expect(mensagemDeFalha({ code: "P0001", message: "Caixa fechado, abra o caixa antes de vender." }, RECADO))
      .toBe("Caixa fechado, abra o caixa antes de vender.");
  });

  it("troca erro de rede pelo recado", () => {
    expect(mensagemDeFalha(new TypeError("Failed to fetch"), RECADO)).toBe(RECADO);
  });

  it("troca erro do banco com código técnico pelo recado", () => {
    expect(mensagemDeFalha({ code: "42501", message: "new row violates row-level security policy" }, RECADO)).toBe(RECADO);
    expect(mensagemDeFalha({ code: "23505", message: "Registro repetido" }, RECADO)).toBe(RECADO);
  });

  it("troca erro de JavaScript pelo recado", () => {
    expect(mensagemDeFalha(new TypeError("Cannot read properties of undefined (reading 'id')"), RECADO)).toBe(RECADO);
  });

  it("devolve o recado quando não há mensagem", () => {
    expect(mensagemDeFalha(null, RECADO)).toBe(RECADO);
    expect(mensagemDeFalha({ message: "   " }, RECADO)).toBe(RECADO);
  });
});
