import { describe, it, expect } from "vitest";
import { plural, formatarQuantidade, listaEmFrase } from "./plural";

// Rodada 217: a resposta pronta nunca escreve "item(ns)".
describe("plural", () => {
  it("1 no singular, o resto no plural", () => {
    expect(plural(1, "item", "itens")).toBe("1 item");
    expect(plural(3, "item", "itens")).toBe("3 itens");
    expect(plural(2, "venda", "vendas")).toBe("2 vendas");
  });

  it("separa o milhar como o resto do app e aceita quantidade quebrada", () => {
    expect(plural(1532, "venda", "vendas")).toBe("1.532 vendas");
    expect(plural(2.5, "unidade", "unidades")).toBe("2,5 unidades");
    expect(formatarQuantidade(0)).toBe("0");
  });

  it("nunca escreve item(ns) nem número cru estranho", () => {
    for (const n of [0, 1, 2, 10, 1000]) expect(plural(n, "item", "itens")).not.toMatch(/\(|NaN|undefined/);
    expect(plural("x", "item", "itens")).toBe("0 itens");
  });
});

describe("listaEmFrase", () => {
  it("junta com vírgula e o último com e", () => {
    expect(listaEmFrase([])).toBe("");
    expect(listaEmFrase(["Pix"])).toBe("Pix");
    expect(listaEmFrase(["Pix", "Crédito"])).toBe("Pix e Crédito");
    expect(listaEmFrase(["Pix", "Crédito", "Dinheiro"])).toBe("Pix, Crédito e Dinheiro");
  });
});
