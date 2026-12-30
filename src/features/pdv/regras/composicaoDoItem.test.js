import { describe, it, expect } from "vitest";
import { composicaoDoItem } from "./composicaoDoItem";

describe("composicaoDoItem", () => {
  it("junta o que vem no combo e as escolhas, com a quantidade quando passa de um", () => {
    expect(composicaoDoItem({ combo: {
      produtos: [{ nome: "Hambúrguer", quantidade: 2 }], subprodutos: [{ nome: "Molho" }, { quantidade: 3 }], escolhas: [{ nome: "Coca", qtd: 1 }, { nome: "Cheddar", qtd: 2 }],
    } })).toBe("2× Hambúrguer + Molho + Coca + 2× Cheddar");
  });

  it("produto simples não tem composição", () => {
    expect([composicaoDoItem({ name: "Chope" }), composicaoDoItem({ combo: { escolhas: null } }), composicaoDoItem(undefined)]).toEqual(["", "", ""]);
  });
});
