// R-07: a mesma conta de "quanto cada produto saiu do estoque" vale para a
// venda (baixa) e para o cancelamento (devolve).
import { describe, it, expect } from "vitest";
import { estoqueDaVenda } from "./estoqueDaVenda";

describe("estoqueDaVenda", () => {
  it("soma por produto, sem itens cancelados nem sem produto", () => {
    const itens = [
      { id: 1, name: "Café", qty: 2 },
      { id: 1, name: "Café", qty: 1 },
      { id: 2, name: "Pão", qty: 3, cancelado: true },
      { id: null, name: "Avulso", qty: 1 },
    ];
    expect(estoqueDaVenda(itens)).toEqual({ 1: 3 });
  });

  it("produto sem quantidade conta 1", () => {
    expect(estoqueDaVenda([{ id: 7, name: "Suco" }])).toEqual({ 7: 1 });
  });
});
