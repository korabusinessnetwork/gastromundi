import { describe, it, expect } from "vitest";
import {
  comboQueSubstitui, fichaDoProduto, fraseDaMudanca, fraseDaPorcao, fraseDasEscolhas, fraseDoCusto, fraseDoMaximo, lerPrecoDigitado,
  oQueFaltaNaFicha, oQueFazerComAFicha, precoPraticado, sugerirPreco, textoDoQueFalta,
} from "./precoSugerido";
import { cmvAcimaDoEsperado } from "@/features/dashboard/regras/painel";
import { SECOES } from "@/features/admin/desktop/apoio";

const ing = (nome, qtd, custoUnit, extra = {}) => ({ produtoId: null, nome, qtd, unidade: "un", custoUnit, ...extra });
const fichaDe = (custo, extra = {}) => ({ id: "f1", produtoId: 1, rendimento: "1", ingredientes: [ing("Carne", "1", String(custo))], ...extra });
const PRATO = { id: 1, name: "X-Burger", category: "Lanches", price: 25, active: true };

describe("precoPraticado, para cima e perto", () => {
  it.each([
    [34.29, 34.5], [34.5, 34.5], [34.51, 34.9], [34.9, 34.9], [34.91, 35], [35, 35], [0.29, 0.5], [12.001, 12.5], [99.95, 100],
  ])("%s vira %s", (valor, praticado) => expect(precoPraticado(valor)).toBe(praticado));

  it("o ruído da conta em ponto flutuante não empurra para o próximo preço", () => {
    expect(precoPraticado(10.000000000000002)).toBe(10);
  });

  it("nunca fica abaixo, nunca passa de 49 centavos e sempre termina em ,00, ,50 ou ,90", () => {
    for (let c = 1; c <= 20000; c += 7) {
      const p = Math.round(precoPraticado(c / 100) * 100);
      expect(p).toBeGreaterThanOrEqual(c);
      expect(p - c).toBeLessThanOrEqual(49);
      expect([0, 50, 90]).toContain(p % 100);
    }
  });
});

describe("sugerirPreco", () => {
  it("o preço que deixa o custo no máximo, e quanto muda em relação ao de hoje", () => {
    const s = sugerirPreco({ ficha: fichaDe(12), produto: PRATO, limite: 35, produtos: [] });
    // 12 / 0,35 = 34,2857...
    expect(s).toMatchObject({ situacao: "pronta", custo: 12, preco: 25, sugerido: 34.5, diferenca: 9.5, dentroDoMaximo: false });
  });

  it("usa a mesma conta da ficha: rendimento e unidade de consumo inclusive", () => {
    const ficha = { produtoId: 1, rendimento: "8", ingredientes: [ing("Queijo", "400", "0.042", { unidade: "g" }), ing("Massa", "2", "3")] };
    // (400 x 0,042 + 6) / 8 = 2,85 por porção; 2,85 / 0,3 = 9,5
    expect(sugerirPreco({ ficha, produto: PRATO, limite: 30, produtos: [] })).toMatchObject({ sugerido: 9.5, rendimento: 8 });
  });

  it("o preço sugerido tira o produto da lista do Dashboard, também quando a conta cai exata", () => {
    for (const limite of [11, 28, 30, 33.3, 35, 40]) {
      for (let c = 10; c <= 4000; c += 5) {
        const ficha = fichaDe(c / 100);
        const { sugerido } = sugerirPreco({ ficha, produto: PRATO, limite, produtos: [] });
        const { acima } = cmvAcimaDoEsperado([{ ...PRATO, price: sugerido }], [ficha], limite);
        expect(acima, `custo ${c / 100}, máximo ${limite}, sugerido ${sugerido}`).toEqual([]);
      }
    }
  });

  it("o ruído da soma dos ingredientes não encarece nem reprova o preço que cabe na conta", () => {
    // 3 x 1,10 dá 3,3000000000000003; 3,30 / 0,33 = 10,00.
    const ficha = fichaDe(0, { ingredientes: [ing("Laranja", "3", "1.1")] });
    expect(sugerirPreco({ ficha, produto: { ...PRATO, price: 10 }, limite: 33, produtos: [] })).toMatchObject({ sugerido: 10, dentroDoMaximo: true });
    // 0,55 de R$ 5,00 dá 11,000000000000002%.
    expect(sugerirPreco({ ficha: fichaDe(0.55), produto: { ...PRATO, price: 5 }, limite: 11, produtos: [] })).toMatchObject({ sugerido: 5, dentroDoMaximo: true });
  });

  it("concorda com o Dashboard sobre o que passa do máximo", () => {
    for (let preco = 500; preco <= 4000; preco += 5) {
      const ficha = fichaDe(4.2);
      const produto = { ...PRATO, price: preco / 100 };
      const { acima } = cmvAcimaDoEsperado([produto], [ficha], 35);
      expect(sugerirPreco({ ficha, produto, limite: 35, produtos: [] }).dentroDoMaximo).toBe(acima.length === 0);
    }
  });

  it("preço que já cabe no máximo fica como está, mesmo que o arredondado seja maior", () => {
    // 4,20 / 0,35 = 12,00; hoje 12,10 já cabe.
    expect(sugerirPreco({ ficha: fichaDe(4.2), produto: { ...PRATO, price: 12.1 }, limite: 35, produtos: [] })).toMatchObject({ dentroDoMaximo: true, sugerido: 12 });
    // 4,21 / 0,35 = 12,03, que arredonda para 12,50; hoje 12,10 também já cabe.
    expect(sugerirPreco({ ficha: fichaDe(4.21), produto: { ...PRATO, price: 12.1 }, limite: 35, produtos: [] })).toMatchObject({ dentroDoMaximo: true, sugerido: 12.5 });
  });

  it("o preço que a pessoa está digitando vale para a conta, e a diferença continua sendo com o de hoje", () => {
    const s = sugerirPreco({ ficha: fichaDe(12), produto: PRATO, preco: 40, limite: 35, produtos: [] });
    expect(s).toMatchObject({ preco: 40, dentroDoMaximo: true, sugerido: 34.5, diferenca: 9.5 });
  });

  it("produto sem preço hoje recebe a sugestão sem comparação", () => {
    expect(sugerirPreco({ ficha: fichaDe(12), produto: { ...PRATO, price: 0 }, limite: 35, produtos: [] }))
      .toMatchObject({ situacao: "pronta", preco: 0, sugerido: 34.5, diferenca: null, dentroDoMaximo: false });
  });

  it("sem máximo escolhido, vale o de fábrica do Dashboard", () => {
    expect(sugerirPreco({ ficha: fichaDe(12), produto: PRATO, limite: null, produtos: [] })).toMatchObject({ limite: 35, sugerido: 34.5 });
  });

  it("não sugere para quem não tem ficha, está desabilitado ou é de uso interno", () => {
    expect(sugerirPreco({ ficha: null, produto: PRATO, limite: 35 })).toEqual({ situacao: "semFicha" });
    expect(sugerirPreco({ ficha: fichaDe(12), produto: { ...PRATO, active: false }, limite: 35 })).toEqual({ situacao: "desabilitado" });
    expect(sugerirPreco({ ficha: fichaDe(12), produto: { ...PRATO, category: "producao" }, limite: 35 })).toEqual({ situacao: "interno" });
  });
});

describe("ficha incompleta não vira sugestão: diz o que falta", () => {
  const incompleta = (ficha, produtos = []) => {
    const s = sugerirPreco({ ficha, produto: PRATO, limite: 35, produtos });
    expect(s).not.toHaveProperty("sugerido");
    expect(s.situacao).toBe("incompleta");
    return textoDoQueFalta(s.falta);
  };

  it("ingrediente sem custo, com custo zero e com custo que não é número", () => {
    const ficha = fichaDe(12, { ingredientes: [ing("Carne", "1", "12"), ing("Queijo", "1", ""), ing("Pão", "1", "0"), ing("Molho", "1", "abc"), ing("Sal", "1", undefined)] });
    expect(incompleta(ficha)).toBe("Falta na ficha técnica: custo de Queijo, Pão, Molho e mais 1.");
  });

  it("ingrediente sem quantidade", () => {
    expect(incompleta(fichaDe(12, { ingredientes: [ing("Carne", "1", "12"), ing("Queijo", "", "4")] }))).toBe("Falta na ficha técnica: quantidade de Queijo.");
  });

  it("rendimento vazio, zero ou negativo", () => {
    for (const rendimento of ["", "0", null, undefined, "-2"]) {
      expect(incompleta(fichaDe(12, { rendimento }))).toBe("Falta na ficha técnica: rendimento (quantas porções a receita faz).");
    }
  });

  it("ficha sem ingrediente nenhum", () => {
    expect(incompleta(fichaDe(12, { ingredientes: [] }))).toBe("Falta na ficha técnica: ingredientes.");
    expect(incompleta(fichaDe(12, { ingredientes: undefined }))).toBe("Falta na ficha técnica: ingredientes.");
  });

  it("junta tudo o que falta, com o nome de agora do produto ligado e sem repetir", () => {
    const ficha = fichaDe(12, {
      rendimento: "",
      ingredientes: [ing("Queijo velho", "", "", { produtoId: 7 }), ing("Queijo velho", "1", "", { produtoId: 7 }), ing("  ", "1", "")],
    });
    expect(incompleta(ficha, [{ id: 7, name: "Queijo Prato" }]))
      .toBe("Falta na ficha técnica: custo de Queijo Prato e ingrediente sem nome; quantidade de Queijo Prato; rendimento (quantas porções a receita faz).");
  });

  it("avisa quando o custo foi digitado zero, para a tela dizer o que fazer com o que é de graça", () => {
    expect(oQueFaltaNaFicha(fichaDe(12, { ingredientes: [ing("Carne", "1", "12"), ing("Água", "1", "0")] }), []).custoZerado).toBe(true);
    expect(oQueFaltaNaFicha(fichaDe(12, { ingredientes: [ing("Carne", "1", "12"), ing("Água", "1", "")] }), []).custoZerado).toBe(false);
  });

  it("ficha completa não tem o que faltar", () => expect(oQueFaltaNaFicha(fichaDe(12), [])).toBeNull());
});

describe("as frases, iguais em todas as telas", () => {
  it("diz quanto vai em ingrediente de cada R$ 10,00", () => {
    expect(fraseDoCusto({ custo: 12, preco: 25, limite: 35 })).toBe("De cada R$ 10,00, R$ 4,80 vão em ingrediente.");
    expect(fraseDoCusto({ custo: 12, preco: 0, limite: 35 })).toBe("");
  });

  it("preço que não paga os ingredientes é dito em reais", () => {
    expect(fraseDoCusto({ custo: 12, preco: 10, limite: 35 })).toBe("O preço não paga os ingredientes: eles custam R$ 12,00.");
    expect(fraseDoCusto({ custo: 12, preco: 12, limite: 35 })).toBe("O preço só paga os ingredientes: eles custam R$ 12,00.");
  });

  it("quem passa do máximo por pouco não aparece igual ao máximo", () => {
    // 35,02% do preço arredondaria para R$ 3,50, o próprio máximo.
    expect(fraseDoCusto({ custo: 35.02, preco: 100, limite: 35 })).toBe("De cada R$ 10,00, R$ 3,51 vão em ingrediente.");
    expect(fraseDoCusto({ custo: 34.98, preco: 100, limite: 35 })).toBe("De cada R$ 10,00, R$ 3,50 vão em ingrediente.");
  });

  it("custo quase nenhum não vira R$ 0,00", () => {
    expect(fraseDoCusto({ custo: 0.001, preco: 100, limite: 35 })).toBe("De cada R$ 10,00, menos de R$ 0,01 vai em ingrediente.");
  });

  it("o máximo e a mudança também saem em reais", () => {
    expect(fraseDoMaximo(35)).toBe("R$ 3,50 de cada R$ 10,00");
    expect(fraseDaMudanca(9.5)).toBe("R$ 9,50 a mais que hoje");
    expect(fraseDaMudanca(-2)).toBe("R$ 2,00 a menos que hoje");
    expect(fraseDaMudanca(0)).toBe("igual ao de hoje");
    expect(fraseDaMudanca(null)).toBe("");
  });

  it("ficha que rende mais de uma porção diz quantas, que o preço é o de uma, e como corrigir se o que se vende é o inteiro", () => {
    expect(fraseDaPorcao(8, "Corrija a ficha em Gestão, Ficha Técnica.")).toBe(
      "A ficha técnica rende 8 porções: o custo e o preço são de uma só. Se você vende a receita inteira, como uma pizza, o rendimento certo é 1: nesse caso, corrija a ficha em Gestão, Ficha Técnica.",
    );
    expect(fraseDaPorcao(2.5, "")).toMatch(/rende 2,5 porções/);
    expect([fraseDaPorcao(1, "x"), fraseDaPorcao(0.5, "x"), fraseDaPorcao(undefined, "x")]).toEqual(["", "", ""]);
  });

  it("manda para a Ficha Técnica só quem abre a Ficha Técnica", () => {
    const comAcesso = { role: "admin", permissions: { configuracoes: true } };
    const semAcesso = { role: "gerente", permissions: { produtos: true, configuracoes: false } };
    expect(oQueFazerComAFicha(comAcesso, "cadastrar")).toBe("Cadastre a ficha em Gestão, Ficha Técnica.");
    expect(oQueFazerComAFicha(comAcesso, "completar")).toBe("Complete a ficha em Gestão, Ficha Técnica.");
    expect(oQueFazerComAFicha(semAcesso, "cadastrar")).toBe("Peça ao administrador para cadastrar a ficha técnica.");
    expect(oQueFazerComAFicha(semAcesso, "corrigir")).toBe("Peça ao administrador para corrigir a ficha técnica.");
    expect(oQueFazerComAFicha(null, "corrigir")).toBe("Peça ao administrador para corrigir a ficha técnica.");
  });

  it("a permissão que a frase olha é a que a seção Ficha Técnica pede", () => {
    const { perm } = SECOES.find((s) => s.id === "fichas");
    expect(oQueFazerComAFicha({ permissions: { [perm]: true } }, "cadastrar")).toMatch(/^Cadastre/);
  });
});

describe("lerPrecoDigitado", () => {
  it.each([["34,90", 34.9], ["34.9", 34.9], ["R$ 1.234,50", 1234.5], [" 12 ", 12], ["34,905", 34.91]])("%s", (texto, valor) => expect(lerPrecoDigitado(texto)).toBe(valor));
  it.each(["", "abc", "0", "0,00", "-5", "0,001", null])("%s não é preço", (texto) => expect(lerPrecoDigitado(texto)).toBeNull());
});

describe("o que mais se sabe do produto", () => {
  it("com duas fichas do mesmo produto, vale a mesma que o Dashboard usa", () => {
    const fichas = [fichaDe(1), fichaDe(12)];
    expect(fichaDoProduto(fichas, 1)).toBe(fichas[1]);
    expect(cmvAcimaDoEsperado([PRATO], fichas, 35).acima[0].custo).toBe(12);
    expect(fichaDoProduto(fichas, 9)).toBeNull();
    expect(fichaDoProduto(undefined, 1)).toBeNull();
  });

  it("acha o combo que é vendido no lugar do produto, e diz as escolhas que não estão na conta", () => {
    const base = { combosNoLugar: [{ nome: "Combo X", preco_total: 30, item_principal_id: "1" }], comOpcoes: [2, 4], comComplementos: [3, 4] };
    expect(comboQueSubstitui(base, 1).nome).toBe("Combo X");
    expect(comboQueSubstitui(base, 2)).toBeNull();
    expect(fraseDasEscolhas(base, 1)).toBe("");
    expect(fraseDasEscolhas(base, "2")).toBe("O custo do que o cliente escolhe nas opções também não está na conta.");
    expect(fraseDasEscolhas(base, 3)).toBe("O custo do que o cliente escolhe nos complementos do cardápio online também não está na conta.");
    expect(fraseDasEscolhas(base, 4)).toBe("O custo do que o cliente escolhe nas opções e nos complementos do cardápio online também não está na conta.");
  });
});
