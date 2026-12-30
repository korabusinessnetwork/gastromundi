import { describe, it, expect } from "vitest";
import { comboDoDelivery, linhaDoIngrediente, quantoRende, receitasDosProdutos, receitasPorProduto } from "./receita";

const ficha = (campos = {}) => ({ produtoId: "7", nome: "Batata", categoria: "", rendimento: "1", preparo: "", ingredientes: [{ nome: "Batata", qtd: "200", unidade: "g" }], ...campos });

describe("receitasPorProduto", () => {
  it("acha pelo produto, venha o id em número ou em texto", () => {
    const mapa = receitasPorProduto([ficha({ produtoId: 7 }), ficha({ produtoId: "8" })]);
    expect([...mapa.keys()]).toEqual(["7", "8"]);
  });

  it("com duas fichas do mesmo produto vale a última, como na conta do custo", () => {
    expect(receitasPorProduto([ficha({ rendimento: "1" }), ficha({ rendimento: "2" })]).get("7").rendimento).toBe("2");
  });

  it.each([
    ["sem produto", ficha({ produtoId: null })],
    ["sem ingrediente e sem preparo", ficha({ ingredientes: [], preparo: "  " })],
    ["com a única linha em branco", ficha({ ingredientes: [{ nome: "", qtd: "", unidade: "g" }] })],
    ["que não é uma ficha", null],
    ["com os ingredientes em outro formato", ficha({ ingredientes: "sal" })],
  ])("a ficha %s não é uma receita para oferecer", (_, f) => {
    expect(receitasPorProduto([f]).size).toBe(0);
  });

  it("só com o modo de preparo, é", () => {
    expect(receitasPorProduto([ficha({ ingredientes: [], preparo: "Fritar." })]).size).toBe(1);
  });

  // O que o banco manda já vem sem custo. Se um dia vier a mais, não passa daqui.
  it("guarda só o que a tela mostra, mesmo que a resposta traga mais", () => {
    const suja = ficha({ preparo: "Fritar.", custoTotal: "9.87", ingredientes: [{ nome: "Batata", qtd: "200", unidade: "g", custoUnit: "9.87" }] });
    expect([...receitasPorProduto([suja]).values()]).toEqual([{ rendimento: "1", preparo: "Fritar.", ingredientes: [{ nome: "Batata", qtd: "200", unidade: "g" }] }]);
  });

  it.each([null, undefined, {}, "x"])("%s não quebra", (lista) => expect(receitasPorProduto(lista).size).toBe(0));
});

describe("linhaDoIngrediente", () => {
  it.each([
    [{ nome: "Mussarela", qtd: "0.8", unidade: "kg" }, "0,8 kg"],
    [{ nome: "Sal", qtd: 5, unidade: "g" }, "5 g"],
    // Sem o ponto do milhar: "1.500 g" pode ser lido como um e meio.
    [{ nome: "Farinha", qtd: "1500", unidade: " g " }, "1500 g"],
    [{ nome: "Fermento", qtd: "0.0005", unidade: "L" }, "0,0005 L"],
  ])("%j", (ing, quantidade) => expect(linhaDoIngrediente(ing)).toEqual({ nome: ing.nome, quantidade, falta: null }));

  // O banco já completa a unidade vazia com a do produto. A que chega vazia ninguém sabe qual é.
  it.each(["", "  ", null, undefined])("unidade %j: o número sozinho não diz do quê, e a linha diz que falta", (unidade) => {
    expect(linhaDoIngrediente({ nome: "Ovo", qtd: "200", unidade })).toEqual({ nome: "Ovo", quantidade: "200", falta: "sem unidade na ficha" });
  });

  it.each(["", null, "0", "-1", "um pouco", undefined])("quantidade %j não vira número inventado", (qtd) => {
    expect(linhaDoIngrediente({ nome: "Sal", qtd, unidade: "g" })).toEqual({ nome: "Sal", quantidade: null, falta: "sem quantidade na ficha" });
  });

  it("sem nome na ficha, diz isso em vez de deixar um buraco", () => {
    expect(linhaDoIngrediente({ nome: " ", qtd: "1", unidade: "un" }).nome).toBe("Ingrediente sem nome na ficha");
  });
});

describe("quantoRende", () => {
  it.each([["4", "Rende 4 porções"], ["1", "Rende 1 porção"], [2.5, "Rende 2,5 porções"], ["0.5", "Rende 0,5 porção"], ["1.5", "Rende 1,5 porção"]])("%s", (r, frase) => {
    expect(quantoRende(r)).toBe(frase);
  });
  it.each(["", null, "0", "abc", undefined, "-2"])("%j: a ficha não diz, e a tela não inventa", (r) => {
    expect(quantoRende(r)).toBe("A ficha não diz quantas porções rende");
  });
});

describe("receitasDosProdutos", () => {
  const porProduto = receitasPorProduto([ficha({ produtoId: 1 }), ficha({ produtoId: 2 })]);
  it("separa, na ordem do item, os que têm receita dos que não têm", () => {
    const produtos = [{ id: 2, name: "B" }, { id: 9, name: "Refrigerante" }, { id: 1, name: "A" }];
    const { com, sem } = receitasDosProdutos(produtos, porProduto);
    expect(com.map((c) => [c.produto.name, c.receita.rendimento])).toEqual([["B", "1"], ["A", "1"]]);
    expect(sem.map((p) => p.name)).toEqual(["Refrigerante"]);
  });
});

describe("comboDoDelivery", () => {
  it.each([["a1310000-0000-0000-0000-000000000001", true], ["7", false], [7, false], [null, false]])("%s", (id, sim) => {
    expect(comboDoDelivery({ id })).toBe(sim);
  });
});
