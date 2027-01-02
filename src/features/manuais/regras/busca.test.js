import { describe, it, expect } from "vitest";
import { normalizarBusca, buscarManuais } from "./busca";

const ABRIR = {
  id: "abrir-o-caixa",
  area: "caixa",
  titulo: "Como abrir o caixa",
  resumo: "O primeiro passo do dia.",
  modulo: null,
  tela: null,
  secoes: [{ titulo: "Abrindo", passos: ["Toque em “Abrir caixa” e informe o troco."], dica: "Conte as moedas." }],
};

const ESTOQUE = {
  id: "entrada-de-mercadoria",
  area: "estoque",
  titulo: "Entrada de mercadoria",
  resumo: "Quando a compra chega do fornecedor.",
  modulo: "estoque",
  tela: null,
  secoes: [{ titulo: "Registrando", passos: ["Escolha o produto.", "Digite a quantidade que chegou."] }],
};

const LISTA = [ABRIR, ESTOQUE];

describe("normalizarBusca", () => {
  it("tira acento, não diferencia maiúscula e junta os espaços", () => {
    expect(normalizarBusca("  Cardápio   e PRODUÇÃO ")).toBe("cardapio e producao");
    expect(normalizarBusca(undefined)).toBe("");
  });
});

describe("buscarManuais", () => {
  it("busca vazia devolve todos", () => {
    expect(buscarManuais(LISTA, "")).toEqual(LISTA);
    expect(buscarManuais(LISTA, "   ")).toEqual(LISTA);
  });

  it("acha pelo título, sem acento e sem diferenciar maiúscula", () => {
    expect(buscarManuais(LISTA, "ENTRADA")).toEqual([ESTOQUE]);
  });

  it("acha pelo resumo", () => {
    expect(buscarManuais(LISTA, "fornecedor")).toEqual([ESTOQUE]);
  });

  it("acha pelo texto dos passos, mesmo com o rótulo entre aspas", () => {
    expect(buscarManuais(LISTA, "abrir caixa")).toEqual([ABRIR]);
    expect(buscarManuais(LISTA, "quantidade")).toEqual([ESTOQUE]);
  });

  it("acha pelo título da seção e pela dica", () => {
    expect(buscarManuais(LISTA, "registrando")).toEqual([ESTOQUE]);
    expect(buscarManuais(LISTA, "moedas")).toEqual([ABRIR]);
  });

  it("com mais de uma palavra, o artigo precisa ter todas, em qualquer ordem", () => {
    expect(buscarManuais(LISTA, "troco toque")).toEqual([ABRIR]);
    expect(buscarManuais(LISTA, "troco fornecedor")).toEqual([]);
  });

  it("acento digitado acha texto sem acento, e o contrário", () => {
    expect(buscarManuais(LISTA, "mercadória")).toEqual([ESTOQUE]);
    expect(buscarManuais(LISTA, "funcao")).toEqual([]);
  });

  it("sem resultado devolve lista vazia", () => {
    expect(buscarManuais(LISTA, "xilofone")).toEqual([]);
  });
});
