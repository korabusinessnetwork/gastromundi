import { describe, it, expect } from "vitest";

// TD033, a parte da Ponte. O que se vende pelo Wi-Fi do caixa segue a regra
// do sistema (produtoVendavel): ligado e de categoria de cardápio, sem insumo
// nem item de produção. A Ponte não importa nada do app (ver ponte/README.md),
// então a regra mora aqui de novo e este teste segura as duas iguais.
import { produtoVendavel as produtoVendavelDoSistema } from "../../src/features/cardapio/regras/categoriasProduto.js";
import { produtoVendavel } from "./vendavel.js";

const casos = [
  null,
  undefined,
  {},
  { id: 1, name: "Pizza", category: "Pizzas" },
  { id: 2, name: "Pizza", category: "Pizzas", active: true },
  { id: 3, name: "Pizza pausada", category: "Pizzas", active: false },
  { id: 4, name: "Farinha", category: "Insumo" },
  { id: 5, name: "Farinha", category: " insumo " },
  { id: 6, name: "Massa", category: "Produção" },
  { id: 7, name: "Massa", category: "PRODUCAO" },
  { id: 8, name: "Massa", category: "produçao" },
  { id: 9, name: "Pão", category: "Insumos" },
  { id: 10, name: "Pão", category: "Produção própria" },
  { id: 11, name: "Sem categoria", category: null },
  { id: 12, name: "Sem categoria" },
  { id: 13, name: "Número", category: 7 },
  { id: 14, name: "Insumo pausado", category: "Insumo", active: false },
];

describe("produtoVendavel na Ponte, a mesma regra do sistema", () => {
  it("dá a mesma resposta do sistema para cada produto", () => {
    for (const p of casos) expect(produtoVendavel(p)).toBe(produtoVendavelDoSistema(p));
  });

  it("vende o produto ligado de cardápio, e não o pausado, o insumo nem o item de produção", () => {
    expect(produtoVendavel({ name: "Pizza", category: "Pizzas" })).toBe(true);
    expect(produtoVendavel({ name: "Pizza", category: "Pizzas", active: false })).toBe(false);
    expect(produtoVendavel({ name: "Farinha", category: "Insumo" })).toBe(false);
    expect(produtoVendavel({ name: "Massa", category: "Produção" })).toBe(false);
  });
});
