import { describe, it, expect } from "vitest";
import { validarNomeMetodo } from "./nomeMetodo";

const TODOS = [
  { id: "dinheiro", label: "Dinheiro" },
  { id: "pix", label: "Pix" },
  { id: "custom_vale_1", label: "Vale refeição" },
];

describe("validarNomeMetodo", () => {
  it("nome bom passa, sem espaço sobrando", () => {
    expect(validarNomeMetodo("  Fiado  da casa ", TODOS)).toEqual({ nome: "Fiado da casa", erro: null });
  });

  it("vazio não passa", () => {
    expect(validarNomeMetodo("   ", TODOS).erro).toBe("Digite o nome da forma de pagamento.");
  });

  it("nome que já existe não passa, mesmo sem acento ou em minúsculas", () => {
    expect(validarNomeMetodo("pix", TODOS).erro).toBe("Já existe uma forma de pagamento com esse nome.");
    expect(validarNomeMetodo("vale refeicao", TODOS).erro).toBe("Já existe uma forma de pagamento com esse nome.");
  });

  it("ao renomear, o próprio nome atual não conta como repetido", () => {
    expect(validarNomeMetodo("Vale Refeição", TODOS, "custom_vale_1")).toEqual({ nome: "Vale Refeição", erro: null });
  });
});
