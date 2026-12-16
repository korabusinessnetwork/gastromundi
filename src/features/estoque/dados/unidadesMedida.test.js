import { describe, it, expect } from "vitest";
import { contarProdutosComUnidade } from "./unidadesMedida";

// TD022: a contagem olha só o campo do TIPO da unidade, porque é só esse campo
// que a exclusão limpa (estoque limpa o de estoque, compra o de compra, consumo
// o de consumo). "un" de compra não conta produto que usa "un" no estoque.
describe("contarProdutosComUnidade", () => {
  const produtos = [
    { id: 1, unidade_estoque: "kg", unidade_consumo: null, unidades_compra: [] },
    { id: 2, unidade_estoque: "un", unidade_consumo: "kg", unidades_compra: [] },
    { id: 3, unidade_estoque: "un", unidade_consumo: null, unidades_compra: [{ unidade: "kg", fator: 1 }] },
    { id: 4, unidade_estoque: "un", unidade_consumo: null, unidades_compra: [{ unidade: "cx", fator: 12 }] },
    { id: 5, unidade_estoque: "un", unidade_consumo: null, unidades_compra: null },
  ];

  it("unidade de estoque conta só quem a usa no estoque", () => {
    expect(contarProdutosComUnidade(produtos, "kg", "estoque")).toBe(1);
    expect(contarProdutosComUnidade(produtos, "un", "estoque")).toBe(4);
  });

  it("unidade de compra conta só quem a tem na lista de compra", () => {
    expect(contarProdutosComUnidade(produtos, "kg", "compra")).toBe(1);
    expect(contarProdutosComUnidade(produtos, "un", "compra")).toBe(0);
    expect(contarProdutosComUnidade(produtos, "cx", "compra")).toBe(1);
  });

  it("unidade de consumo conta só quem a usa no consumo", () => {
    expect(contarProdutosComUnidade(produtos, "kg", "consumo")).toBe(1);
    expect(contarProdutosComUnidade(produtos, "un", "consumo")).toBe(0);
  });

  it("produto que não usa a unidade não conta, nem com lista de compra vazia ou nula", () => {
    expect(contarProdutosComUnidade(produtos, "lt", "estoque")).toBe(0);
    expect(contarProdutosComUnidade(produtos, "lt", "compra")).toBe(0);
  });

  it("lista vazia ou nula dá zero", () => {
    expect(contarProdutosComUnidade([], "kg", "estoque")).toBe(0);
    expect(contarProdutosComUnidade(null, "kg", "compra")).toBe(0);
  });
});
