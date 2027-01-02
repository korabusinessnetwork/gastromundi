import { describe, it, expect } from "vitest";
import { CATS_FIXAS, chaveCategoria, ehCategoriaFixa, produtoAcabou, produtoNoCardapio, produtoVendavel } from "./categoriasProduto";

describe("chaveCategoria", () => {
  it("ignora caixa, acento e espaço sobrando", () => {
    expect(chaveCategoria("Produção")).toBe("producao");
    expect(chaveCategoria("PRODUCAO")).toBe("producao");
    expect(chaveCategoria("  produção  ")).toBe("producao");
    expect(chaveCategoria("Insumo")).toBe("insumo");
  });

  it("aceita vazio, null e undefined sem quebrar", () => {
    expect(chaveCategoria("")).toBe("");
    expect(chaveCategoria(null)).toBe("");
    expect(chaveCategoria(undefined)).toBe("");
  });
});

describe("ehCategoriaFixa", () => {
  it("reconhece as categorias de sistema como o usuário as digitaria", () => {
    for (const variante of [
      "Insumo",
      "insumo",
      " INSUMO ",
      "Produção",
      "producao",
      "PRODUÇÃO",
      " produção ",
    ]) {
      expect(ehCategoriaFixa(variante)).toBe(true);
    }
  });

  it("deixa passar categoria de cardápio, inclusive parecida", () => {
    for (const livre of ["Bebidas", "Lanches", "Insumos", "Produções", "Sem Categoria"]) {
      expect(ehCategoriaFixa(livre)).toBe(false);
    }
  });

  it("não trata campo vazio como categoria de sistema", () => {
    // Campo vazio já tem a sua própria mensagem ("Informe a categoria.") —
    // aqui não pode disparar o aviso errado enquanto o usuário nem digitou.
    expect(ehCategoriaFixa("")).toBe(false);
    expect(ehCategoriaFixa("   ")).toBe(false);
    expect(ehCategoriaFixa(null)).toBe(false);
  });

  it("cobre toda a lista de categorias fixas declarada", () => {
    for (const fixa of CATS_FIXAS) expect(ehCategoriaFixa(fixa)).toBe(true);
  });
});

// Rodada 192 (varredura de 2026-12-17, C7): a grade do garçom oferecia tudo
// o que o catálogo traz, inclusive o prato pausado. O catálogo traz os
// pausados de propósito (o cadastro precisa deles para religar), então quem
// vende decide o que oferecer.
describe("produtoVendavel", () => {
  it("oferece o produto de cardápio ligado, inclusive o antigo sem o campo active", () => {
    expect(produtoVendavel({ id: 1, name: "X-Burguer", category: "Lanches", active: true })).toBe(true);
    expect(produtoVendavel({ id: 2, name: "Suco", category: "Bebidas" })).toBe(true);
  });

  it("não oferece o produto pausado", () => {
    expect(produtoVendavel({ id: 3, name: "Pudim", category: "Sobremesas", active: false })).toBe(false);
  });

  it("não oferece insumo nem item de produção, mesmo ligados e com a categoria escrita de outro jeito", () => {
    expect(produtoVendavel({ id: 4, name: "Farinha", category: "Insumo", active: true })).toBe(false);
    expect(produtoVendavel({ id: 5, name: "Molho da casa", category: "Produção", active: true })).toBe(false);
    expect(produtoVendavel({ id: 6, name: "Massa", category: " producao ", active: true })).toBe(false);
  });

  it("não quebra com produto ausente", () => {
    expect(produtoVendavel(null)).toBe(false);
    expect(produtoVendavel(undefined)).toBe(false);
  });
});

// Rodada 231: o prato que a cozinha avisou que acabou continua na tela de
// venda, com o aviso, mas não pode ser vendido. A decisão continua num lugar só.
describe("produto que a cozinha avisou que acabou", () => {
  const BATATA = { id: 7, name: "Batata", category: "Porções", active: true, acabou: { id: "a1", acabou_por: "Bea" } };

  it("está no cardápio, acabou e não pode ser vendido", () => {
    expect(produtoNoCardapio(BATATA)).toBe(true);
    expect(produtoAcabou(BATATA)).toBe(true);
    expect(produtoVendavel(BATATA)).toBe(false);
  });

  it("sem aviso, vende como sempre", () => {
    expect(produtoAcabou({ ...BATATA, acabou: undefined })).toBe(false);
    expect(produtoVendavel({ ...BATATA, acabou: undefined })).toBe(true);
  });

  it("desligado, insumo e produção não aparecem na venda nem com aviso", () => {
    expect(produtoNoCardapio({ ...BATATA, active: false })).toBe(false);
    expect(produtoNoCardapio({ ...BATATA, category: "Insumo" })).toBe(false);
    expect(produtoNoCardapio(null)).toBe(false);
  });
});
