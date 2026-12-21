import { describe, it, expect } from "vitest";
import {
  palavrasDoNome,
  chaveDoNome,
  semelhanca,
  acharNoCadastro,
  LIMIAR_PARECIDO,
} from "./semelhanca";

// Rodada 218: o Jarvas compara o que veio do PDF com o que já está cadastrado
// sem IA, por esta função pura. Os pares abaixo são os do dono e os que provam
// que o limiar não junta produtos diferentes.

describe("palavrasDoNome", () => {
  it("tira acento, caixa, pontuação e plural", () => {
    expect(palavrasDoNome("Porções de Batatas Fritas!")).toEqual(["porcao", "batata", "frita"]);
    expect(palavrasDoNome("Pastéis")).toEqual(["pastel"]);
    expect(palavrasDoNome("Sabores")).toEqual(["sabor"]);
  });

  it("separa número de unidade e deixa a unidade de fora", () => {
    expect(palavrasDoNome("Coca-Cola lata 350ml")).toEqual(["coca", "cola", "lata", "350"]);
    expect(palavrasDoNome("Guaraná 1,5L")).toEqual(["guarana", "1.5"]);
  });

  it("palavras de ligação não contam", () => {
    expect(palavrasDoNome("Pizza de Calabresa com Cebola")).toEqual(["pizza", "calabresa", "cebola"]);
  });

  it("nome vazio ou que não é texto vira lista vazia", () => {
    expect(palavrasDoNome("")).toEqual([]);
    expect(palavrasDoNome(null)).toEqual([]);
    expect(palavrasDoNome("---")).toEqual([]);
  });
});

describe("chaveDoNome", () => {
  it("o mesmo nome escrito de jeitos diferentes tem a mesma chave", () => {
    expect(chaveDoNome("X-Bacon")).toBe(chaveDoNome("X Bacon"));
    expect(chaveDoNome("XBacon")).toBe(chaveDoNome("x-bacon"));
    expect(chaveDoNome("Batata Frita")).toBe(chaveDoNome("Batatas fritas"));
    expect(chaveDoNome("Coca 350")).toBe(chaveDoNome("Coca 350 ml"));
  });

  it("água com gás e água sem gás são chaves diferentes", () => {
    expect(chaveDoNome("Água com gás")).not.toBe(chaveDoNome("Água sem gás"));
  });
});

describe("semelhanca, exemplos do dono", () => {
  it("'X-Bacon' e 'X Bacon Artesanal' são parecidos", () => {
    const nota = semelhanca("X-Bacon", "X Bacon Artesanal");
    expect(nota).toBeGreaterThanOrEqual(LIMIAR_PARECIDO);
    expect(nota).toBeCloseTo(0.83, 2);
  });

  it("'Coca 350' e 'Coca-Cola lata 350ml' são parecidos", () => {
    const nota = semelhanca("Coca 350", "Coca-Cola lata 350ml");
    expect(nota).toBeGreaterThanOrEqual(LIMIAR_PARECIDO);
    expect(nota).toBeCloseTo(0.75, 2);
  });

  it("a ordem dos dois nomes não muda a nota", () => {
    expect(semelhanca("Coca-Cola lata 350ml", "Coca 350")).toBe(semelhanca("Coca 350", "Coca-Cola lata 350ml"));
  });
});

describe("semelhanca, o que não pode juntar", () => {
  it("'X-Bacon' e 'X-Salada' não são parecidos (só o X em comum não conta)", () => {
    expect(semelhanca("X-Bacon", "X-Salada")).toBe(0);
  });

  it("sabores diferentes da mesma pizza não são parecidos", () => {
    expect(semelhanca("Pizza Calabresa", "Pizza Mussarela")).toBeLessThan(LIMIAR_PARECIDO);
  });

  it("nomes longos com duas palavras em comum e a terceira diferente não são parecidos", () => {
    const nota = semelhanca("Hambúrguer Artesanal Bacon", "Hambúrguer Artesanal Salada");
    expect(nota).toBeLessThan(LIMIAR_PARECIDO);
    expect(nota).toBeCloseTo(0.58, 2);
  });

  it("tamanhos diferentes em número são produtos diferentes", () => {
    expect(semelhanca("Coca 350", "Coca 600")).toBe(0);
    expect(semelhanca("Suco de Laranja 300ml", "Suco de Laranja 500ml")).toBe(0);
  });

  it("nome vazio não parece com nada", () => {
    expect(semelhanca("", "X-Bacon")).toBe(0);
  });
});

describe("semelhanca, por letras", () => {
  it("erro de digitação numa palavra longa ainda casa", () => {
    expect(semelhanca("Pizza Calabresa", "Pizza Calabreza")).toBeGreaterThanOrEqual(LIMIAR_PARECIDO);
  });

  it("palavra grudada casa com a separada", () => {
    expect(semelhanca("Xbacon", "X Bacon Artesanal")).toBeGreaterThanOrEqual(LIMIAR_PARECIDO);
  });

  it("o mesmo nome escrito diferente vale 1", () => {
    expect(semelhanca("X-Tudo", "x tudo")).toBe(1);
  });
});

describe("o limiar", () => {
  it("fica entre o maior par diferente (0,58) e o menor par parecido (0,75), mais perto do diferente", () => {
    expect(LIMIAR_PARECIDO).toBe(0.65);
    expect(LIMIAR_PARECIDO).toBeGreaterThan(semelhanca("Hambúrguer Artesanal Bacon", "Hambúrguer Artesanal Salada"));
    expect(LIMIAR_PARECIDO).toBeLessThan(semelhanca("Coca 350", "Coca-Cola lata 350ml"));
  });
});

describe("acharNoCadastro", () => {
  const cadastro = [
    { id: 1, name: "X Bacon Artesanal", price: 30, category: "Lanches" },
    { id: 2, name: "X-Salada", price: 22, category: "Lanches" },
    { id: 3, name: "Coca-Cola lata 350ml", price: 7, category: "Bebidas" },
  ];

  it("acha o igual pelo nome escrito de outro jeito", () => {
    expect(acharNoCadastro("x salada", cadastro)).toMatchObject({ tipo: "igual", existente: { id: 2 }, nota: 1 });
  });

  it("acha o parecido mais próximo", () => {
    expect(acharNoCadastro("X-Bacon", cadastro)).toMatchObject({ tipo: "parecido", existente: { id: 1 } });
    expect(acharNoCadastro("Coca 350", cadastro)).toMatchObject({ tipo: "parecido", existente: { id: 3 } });
  });

  it("sem nada igual nem parecido devolve null", () => {
    expect(acharNoCadastro("Pudim de leite", cadastro)).toBeNull();
    expect(acharNoCadastro("Coca 600", cadastro)).toBeNull();
  });

  it("o igual ganha do parecido mesmo vindo depois na lista", () => {
    const lista = [{ id: 9, name: "X Bacon Duplo", price: 35, category: "Lanches" }, { id: 10, name: "X-Bacon", price: 28, category: "Lanches" }];
    expect(acharNoCadastro("x bacon", lista)).toMatchObject({ tipo: "igual", existente: { id: 10 } });
  });

  it("cadastro vazio ou ausente não quebra", () => {
    expect(acharNoCadastro("X-Bacon", [])).toBeNull();
    expect(acharNoCadastro("X-Bacon", null)).toBeNull();
  });

  // Ajuste 4 da revisão: com o mesmo nome duas vezes no cadastro, o duplicado
  // antigo e desligado costuma ter o id menor e vir primeiro na lista.
  it("no empate, fica com o ligado, e não com o primeiro da lista (o defeito: o duplicado antigo e desligado)", () => {
    const duplicado = [
      { id: 1, name: "X-Bacon", price: 20, category: "Lanches", active: false },
      { id: 3, name: "X-Bacon", price: 25, category: "Lanches", active: true },
    ];
    expect(acharNoCadastro("X-Bacon Duplo", duplicado)).toMatchObject({ tipo: "parecido", existente: { id: 3 } });
    expect(acharNoCadastro("X Bacon", duplicado)).toMatchObject({ tipo: "igual", existente: { id: 3 } });
  });

  it("sem empate, a nota maior ganha mesmo desligada, e o produto sem a informação de ligado conta como ligado", () => {
    const lista = [
      { id: 1, name: "X Bacon Duplo", price: 35, category: "Lanches", active: false },
      { id: 2, name: "X-Bacon Artesanal da Casa", price: 30, category: "Lanches", active: true },
    ];
    expect(acharNoCadastro("X-Bacon Duplo Especial", lista)).toMatchObject({ existente: { id: 1 } });
    expect(acharNoCadastro("X-Salada", [{ id: 4, name: "X-Salada", active: false }, { id: 5, name: "X Salada" }]))
      .toMatchObject({ tipo: "igual", existente: { id: 5 } });
  });
});

describe("unidade e tamanho", () => {
  it("a letra de tamanho não é confundida com a unidade (G de grande, não de grama)", () => {
    expect(palavrasDoNome("Pizza Calabresa G")).toEqual(["pizza", "calabresa", "g"]);
    expect(chaveDoNome("Pizza Calabresa G")).not.toBe(chaveDoNome("Pizza Calabresa"));
    expect(palavrasDoNome("Picanha 500 g")).toEqual(["picanha", "500"]);
  });
});
