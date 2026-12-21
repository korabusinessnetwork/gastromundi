import { describe, it, expect } from "vitest";
import {
  separarTamanho,
  separarTamanhosNaLinha,
  extrairItensDoCardapio,
  itensDaLeituraIA,
  avaliarLeitura,
} from "./leituraDoCardapio";
import { extrairProdutosDoTextoPdf } from "./pdfCardapio";

// Rodada 218: a leitura própria do Jarvas reaproveita as regras do importador
// (preço no fim da linha, seção em caixa alta) e acrescenta os tamanhos (P, M,
// G) e a nota da leitura, que decide se a leitura grátis bastou.

describe("separarTamanho", () => {
  it("tamanho em letra ou em palavra no fim do nome", () => {
    expect(separarTamanho("Pizza Calabresa P")).toEqual({ base: "Pizza Calabresa", tamanho: "P" });
    expect(separarTamanho("Pizza Calabresa (GG)")).toEqual({ base: "Pizza Calabresa", tamanho: "GG" });
    expect(separarTamanho("Pizza Calabresa - Grande")).toEqual({ base: "Pizza Calabresa", tamanho: "Grande" });
    expect(separarTamanho("Açaí média")).toEqual({ base: "Açaí", tamanho: "Média" });
    expect(separarTamanho("Pizza Portuguesa broto")).toEqual({ base: "Pizza Portuguesa", tamanho: "Broto" });
  });

  it("sem tamanho no fim devolve null", () => {
    expect(separarTamanho("X-Bacon")).toBeNull();
    expect(separarTamanho("Coca 350ml")).toBeNull();
    expect(separarTamanho("Pão de queijo")).toBeNull();
  });

  it("só o tamanho, sem nome antes, não conta", () => {
    expect(separarTamanho("G")).toBeNull();
    expect(separarTamanho("Grande")).toBeNull();
  });
});

describe("separarTamanhosNaLinha", () => {
  it("uma linha com o preço de cada tamanho vira um preço por tamanho", () => {
    expect(separarTamanhosNaLinha("Pizza Calabresa P 40,00 M 50,00 G 60,00")).toEqual({
      nome: "Pizza Calabresa",
      precos: [
        { tamanho: "P", preco: 40 },
        { tamanho: "M", preco: 50 },
        { tamanho: "G", preco: 60 },
      ],
    });
  });

  it("aceita R$, dois-pontos e barra entre os tamanhos", () => {
    expect(separarTamanhosNaLinha("Açaí Pequeno: R$ 12,00 | Grande: R$ 18,50")).toEqual({
      nome: "Açaí",
      precos: [
        { tamanho: "Pequeno", preco: 12 },
        { tamanho: "Grande", preco: 18.5 },
      ],
    });
  });

  it("um preço só não é linha de tamanhos", () => {
    expect(separarTamanhosNaLinha("Pizza Calabresa G 60,00")).toBeNull();
    expect(separarTamanhosNaLinha("X-Bacon 28,00")).toBeNull();
  });

  it("linha de dígitos sem fim não trava (o mesmo cuidado do leitor de preço)", () => {
    const inicio = Date.now();
    separarTamanhosNaLinha("P " + "1".repeat(200000));
    expect(Date.now() - inicio).toBeLessThan(500);
  });
});

describe("extrairItensDoCardapio", () => {
  const linhas = [
    "PIZZARIA DO TESTE",
    "Rua das Flores, 10",
    "PIZZAS",
    "Pizza Calabresa P 40,00 M 50,00 G 60,00",
    "Pizza Mussarela ........ 45,00",
    "BEBIDAS",
    "Coca-Cola lata 350ml 7,00",
  ];

  it("separa os tamanhos e guarda a seção e a linha de cada item", () => {
    const { itens } = extrairItensDoCardapio(linhas);
    expect(itens).toEqual([
      { nome: "Pizza Calabresa P", preco: 40, secao: "Pizzas", linha: 3 },
      { nome: "Pizza Calabresa M", preco: 50, secao: "Pizzas", linha: 3 },
      { nome: "Pizza Calabresa G", preco: 60, secao: "Pizzas", linha: 3 },
      { nome: "Pizza Mussarela", preco: 45, secao: "Pizzas", linha: 4 },
      { nome: "Coca-Cola lata 350ml", preco: 7, secao: "Bebidas", linha: 6 },
    ]);
  });

  it("item antes de qualquer seção fica sem seção", () => {
    const { itens } = extrairItensDoCardapio(["Água 4,00", "LANCHES", "X-Bacon 28,00"]);
    expect(itens[0]).toMatchObject({ nome: "Água", secao: null });
    expect(itens[1]).toMatchObject({ nome: "X-Bacon", secao: "Lanches" });
  });

  it("sem item com preço, avisa", () => {
    const { itens, avisos } = extrairItensDoCardapio(["CARDÁPIO", "Rua das Flores"]);
    expect(itens).toEqual([]);
    expect(avisos.length).toBeGreaterThan(0);
  });

  it("não muda o que a aba Importar e Exportar lê (a função antiga continua igual)", () => {
    const antes = extrairProdutosDoTextoPdf(linhas);
    expect(antes.produtos.map((p) => p.name)).toContain("Pizza Mussarela");
    expect(antes.produtos).toHaveLength(3);
  });

  it("lista que não é lista não quebra", () => {
    expect(extrairItensDoCardapio(null).itens).toEqual([]);
  });
});

describe("itensDaLeituraIA", () => {
  it("passa o formato da IA para o dos itens, e a seção vazia vira sem seção", () => {
    const itens = itensDaLeituraIA([
      { name: "X-Bacon", price: 28, category: "Lanches" },
      { name: "Água", price: 4, category: "Sem categoria" },
    ]);
    expect(itens).toEqual([
      { nome: "X-Bacon", preco: 28, secao: "Lanches", linha: 0 },
      { nome: "Água", preco: 4, secao: null, linha: 1 },
    ]);
  });
});

describe("avaliarLeitura", () => {
  it("sem nenhum item, a leitura está vazia", () => {
    expect(avaliarLeitura([], ["CARDÁPIO"])).toBe("vazia");
  });

  it("quando quase toda linha com preço virou item, a leitura é boa", () => {
    const { itens } = extrairItensDoCardapio(["LANCHES", "X-Bacon 28,00", "X-Salada 24,00"]);
    expect(avaliarLeitura(itens, ["LANCHES", "X-Bacon 28,00", "X-Salada 24,00"])).toBe("boa");
  });

  it("quando muita linha com preço ficou sem entender, a leitura está confusa", () => {
    const linhas = ["X-Bacon 28,00", "24,00 30,00 X-Salada", "Batata 12,00 Porção", "Suco 9,00 copo", "Bolo 8,00 fatia"];
    const { itens } = extrairItensDoCardapio(linhas);
    expect(itens).toHaveLength(1);
    expect(avaliarLeitura(itens, linhas)).toBe("confusa");
  });

  it("muitos nomes estranhos (OCR que errou) deixam a leitura confusa", () => {
    const itens = [
      { nome: "X-Bacon", preco: 28 },
      { nome: "|~ ;", preco: 12 },
      { nome: "a", preco: 9 },
      { nome: "Suco de laranja", preco: 9 },
    ];
    expect(avaliarLeitura(itens)).toBe("confusa");
  });

  it("sem as linhas (leitura por IA), vale só a conferência dos nomes", () => {
    expect(avaliarLeitura([{ nome: "X-Bacon", preco: 28 }, { nome: "Suco", preco: 9 }])).toBe("boa");
  });
});
