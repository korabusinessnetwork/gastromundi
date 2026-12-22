import { describe, it, expect } from "vitest";
import {
  ultimaCompra, compararPrecos, fatorContradizAUnidade, fatorFicouSemPreencher, custoPelaCompra,
  efeitoNasFichas, semMudancaQueAlteramPratos, aplicarNovosCustos, precoPorUnidade, deParaPorUnidade, quantosPratosUsam,
  linhaComFatorSuspeito,
} from "./precoDoIngrediente";
import { custoDaFicha } from "@/features/dashboard/regras/painel";

const QUEIJO = { id: 1, name: "Queijo Mussarela", unidade_estoque: "kg" };
const TOMATE = { id: 2, name: "Tomate", unidade_estoque: "kg" };
const PRODUTOS = [QUEIJO, TOMATE, { id: 10, name: "Pizza Margherita" }, { id: 11, name: "Misto Quente" }];

const entrada = (extra = {}) => ({
  product_id: 1, nota_fiscal_id: "nova", quantidade: 10, preco_unitario: 42,
  data_entrada: "2026-12-20", created_at: "2026-12-20T15:00:00Z", ...extra,
});
const anterior = (extra = {}) => entrada({
  nota_fiscal_id: "velha", preco_unitario: 40, data_entrada: "2026-12-01", created_at: "2026-12-01T15:00:00Z", ...extra,
});

/** Atalho: compara só o queijo e devolve o item dele. */
const compararQueijo = ({ daNota = [entrada()], compras = [anterior()], ...resto } = {}) =>
  compararPrecos({ notaId: "nova", daNota, compras, produtos: PRODUTOS, ...resto })[0];

describe("ultimaCompra", () => {
  it("é a de data mais recente, e no mesmo dia a gravada por último", () => {
    const compra = ultimaCompra([
      anterior({ nota_fiscal_id: "a", preco_unitario: 30, data_entrada: "2026-11-01" }),
      anterior({ nota_fiscal_id: "b", preco_unitario: 31, data_entrada: "2026-12-01", created_at: "2026-12-01T10:00:00Z" }),
      anterior({ nota_fiscal_id: "c", preco_unitario: 32, data_entrada: "2026-12-01", created_at: "2026-12-01T18:00:00Z" }),
    ]);
    expect(compra).toMatchObject({ preco: 32, data: "2026-12-01" });
  });

  it("nota com o mesmo produto em duas linhas vale o total pago dividido pela quantidade", () => {
    const compra = ultimaCompra([entrada({ quantidade: 10, preco_unitario: 40 }), entrada({ quantidade: 30, preco_unitario: 44 })]);
    expect(compra.preco).toBeCloseTo(43, 10);
  });

  it("ignora brinde (preço zero), preço vazio e quantidade zero", () => {
    expect(ultimaCompra([entrada({ preco_unitario: 0 }), entrada({ preco_unitario: null }), entrada({ quantidade: 0 })])).toBeNull();
    expect(ultimaCompra([entrada(), entrada({ quantidade: 2, preco_unitario: 0 })]).preco).toBe(42);
    expect(ultimaCompra(null)).toBeNull();
  });

  it("entrada sem nota (a nota foi apagada) conta sozinha, sem se juntar às outras", () => {
    const compra = ultimaCompra([
      anterior({ nota_fiscal_id: null, preco_unitario: 10, data_entrada: "2026-12-02", created_at: "2026-12-02T10:00:00Z" }),
      anterior({ nota_fiscal_id: null, preco_unitario: 20, data_entrada: "2026-12-01", created_at: "2026-12-01T10:00:00Z" }),
    ]);
    expect(compra.preco).toBe(10);
  });

  it("diz de qual nota veio, para dar para conferir a unidade e o fator dela", () => {
    expect(ultimaCompra([anterior(), entrada()]).notaId).toBe("nova");
    expect(ultimaCompra([entrada({ nota_fiscal_id: null })]).notaId).toBeNull();
  });

  it("nota digitada com data no futuro vale pelo dia em que foi gravada", () => {
    const compra = ultimaCompra([
      anterior({ nota_fiscal_id: "erro", preco_unitario: 5, data_entrada: "2062-12-01", created_at: "2026-11-10T15:00:00Z" }),
      anterior({ nota_fiscal_id: "certa", preco_unitario: 40, data_entrada: "2026-12-01" }),
    ]);
    expect(compra).toMatchObject({ preco: 40, data: "2026-12-01" });
  });
});

describe("compararPrecos", () => {
  it("diz de quanto para quanto e quanto subiu ou baixou", () => {
    expect(compararQueijo()).toMatchObject({ situacao: "subiu", precoAntes: 40, precoAgora: 42, produto: QUEIJO });
    expect(compararQueijo().variacao).toBeCloseTo(5, 10);
    expect(compararQueijo({ daNota: [entrada({ preco_unitario: 30 })] })).toMatchObject({ situacao: "baixou", variacao: -25 });
  });

  it("a primeira compra não é aumento", () => {
    expect(compararQueijo({ compras: [] })).toMatchObject({ situacao: "primeira", precoAntes: null, variacao: null });
    // A leitura das compras traz a própria nota junto: ela não é a anterior de si mesma.
    expect(compararQueijo({ compras: [entrada()] }).situacao).toBe("primeira");
  });

  it("o mesmo preço, ou mudança que apareceria como 0,0%, é igual", () => {
    expect(compararQueijo({ daNota: [entrada({ preco_unitario: 40 })] }).situacao).toBe("igual");
    expect(compararQueijo({ daNota: [entrada({ preco_unitario: 40.0004 })] }).situacao).toBe("igual");
  });

  it("a comparação é com a última compra, e não com a média", () => {
    const item = compararQueijo({ compras: [
      anterior(), anterior({ nota_fiscal_id: "x", preco_unitario: 10, data_entrada: "2026-01-01" }),
    ] });
    expect(item.precoAntes).toBe(40);
  });

  it("nota antiga importada depois não passa por cima da compra mais recente", () => {
    const item = compararQueijo({
      daNota: [entrada({ data_entrada: "2026-10-01", created_at: "2026-12-22T15:00:00Z" })],
      compras: [anterior()],
    });
    expect(item).toMatchObject({ situacao: "antiga", data: "2026-10-01", dataMaisRecente: "2026-12-01" });
  });

  it("duas notas do mesmo dia: vale a importada por último", () => {
    const item = compararQueijo({
      daNota: [entrada({ data_entrada: "2026-12-01", created_at: "2026-12-01T18:00:00Z" })],
      compras: [anterior({ created_at: "2026-12-01T10:00:00Z" })],
    });
    expect(item.situacao).toBe("subiu");
  });

  it("preço que muda 5 vezes ou mais fica em dúvida (fator de conversão esquecido)", () => {
    expect(compararQueijo({ daNota: [entrada({ preco_unitario: 200 })] }).duvida).toBe(true);
    expect(compararQueijo({ daNota: [entrada({ preco_unitario: 8 })] }).duvida).toBe(true);
    expect(compararQueijo({ daNota: [entrada({ preco_unitario: 190 })] }).duvida).toBe(false);
  });

  it("produto com o fator da nota contrário à unidade também fica em dúvida", () => {
    expect(compararQueijo({ produtosEmDuvida: new Set([1]) }).duvida).toBe(true);
  });

  // Ajuste 1: CX na nota, un no estoque e o fator 1 que a tela põe sozinha.
  it("com o fator sem preencher, o preço que muda metade ou mais já fica em dúvida", () => {
    const unidadesSemFator = new Map([[1, "FD"]]);
    // Fardo de 4 lançado como 1: 4,4 vezes, abaixo do limite geral de 5.
    expect(compararQueijo({ daNota: [entrada({ preco_unitario: 176 })] })).toMatchObject({ duvida: false, unidadeSemFator: null });
    expect(compararQueijo({ daNota: [entrada({ preco_unitario: 176 })], unidadesSemFator })).toMatchObject({ duvida: true, unidadeSemFator: "FD" });
    // A menor embalagem tem 2 unidades.
    expect(compararQueijo({ daNota: [entrada({ preco_unitario: 60 })], unidadesSemFator }).duvida).toBe(true);
    expect(compararQueijo({ daNota: [entrada({ preco_unitario: 25 })], unidadesSemFator }).duvida).toBe(true);
    // Quem compra PCT igual a un de verdade não vê dúvida quando o preço acompanha o de antes.
    expect(compararQueijo({ unidadesSemFator }).duvida).toBe(false);
  });

  it("produto só com brinde na nota, ou que saiu do cadastro, fica de fora", () => {
    expect(compararQueijo({ daNota: [entrada({ preco_unitario: 0 })] })).toBeUndefined();
    expect(compararQueijo({ daNota: [entrada({ product_id: 999 })] })).toBeUndefined();
  });

  it("compara cada produto com as compras dele", () => {
    const itens = compararPrecos({
      notaId: "nova", produtos: PRODUTOS,
      daNota: [entrada(), entrada({ product_id: 2, preco_unitario: 9 })],
      compras: [anterior(), anterior({ product_id: 2, preco_unitario: 10 })],
    });
    expect(itens.map((i) => [i.produto.name, i.situacao])).toEqual([["Queijo Mussarela", "subiu"], ["Tomate", "baixou"]]);
  });
});

describe("fatorContradizAUnidade", () => {
  const item = (unidadeXml, unidadeEstoque, fator) => ({ unidadeXml, fator, produto: { unidade_estoque: unidadeEstoque } });
  it("KG na nota e grama no estoque com fator 1 é contradição", () => {
    expect(fatorContradizAUnidade(item("KG", "g", 1))).toBe(true);
    expect(fatorContradizAUnidade(item("KG", "g", 1000))).toBe(false);
  });
  it("não opina quando a unidade da nota não é medida, ou é a mesma", () => {
    expect(fatorContradizAUnidade(item("CX", "un", 12))).toBe(false);
    expect(fatorContradizAUnidade(item("UN", "un", 6))).toBe(false);
    expect(fatorContradizAUnidade(item("KG", "kg", 1))).toBe(false);
  });
  // Ajuste da revisão: a nota entrou com o estoque em grama, e o cadastro mudou para quilo depois.
  it("mesma unidade com o fator de outra medida é contradição: o estoque era em outra unidade", () => {
    expect(fatorContradizAUnidade(item("KG", "kg", 1000))).toBe(true);
    expect(fatorContradizAUnidade(item("G", "g", 0.001))).toBe(true);
    expect(fatorContradizAUnidade(item("L", "L", 1000))).toBe(true);
    // Rendimento do quilo, e pacote de mil guardanapos lançado como UN.
    expect(fatorContradizAUnidade(item("KG", "kg", 0.8))).toBe(false);
    expect(fatorContradizAUnidade(item("UN", "un", 1000))).toBe(false);
  });
});

describe("linhaComFatorSuspeito", () => {
  const linha = (unidade_xml, fator_conversao, preco_unitario = 42) => ({ unidade_xml, fator_conversao, preco_unitario });
  const suspeita = (linhas, unidade_estoque) => linhaComFatorSuspeito(linhas, { unidade_estoque });

  it("acusa o fator esquecido e a unidade do estoque trocada depois da compra, com o preço da nota", () => {
    expect(suspeita([linha("CX", 1)], "un")).toMatchObject({ unidadeXml: "CX", fator: 1, preco: 42 });
    expect(suspeita([linha("KG", 1)], "g")).toMatchObject({ unidadeXml: "KG", fator: 1, preco: 42 });
    expect(suspeita([linha("KG", 1000)], "kg")).toMatchObject({ unidadeXml: "KG", fator: 1000 });
  });
  it("fator que bate com a unidade de hoje passa, e fator vazio vale 1", () => {
    expect(suspeita([linha("CX", 12)], "un")).toBeNull();
    expect(suspeita([linha("KG", 1000)], "g")).toBeNull();
    expect(suspeita([linha("KG", null)], "kg")).toBeNull();
    expect(suspeita([linha("CX", null)], "un")).toMatchObject({ fator: 1 });
  });
  it("com o produto em duas linhas da nota, basta uma suspeita para a conta não valer", () => {
    expect(suspeita([linha("CX", 12), linha("FD", 1, 90)], "un")).toMatchObject({ unidadeXml: "FD", preco: 90 });
  });
  it("sem linha nenhuma não acusa", () => {
    expect(suspeita(null, "un")).toBeNull();
  });
});

describe("fatorFicouSemPreencher", () => {
  const item = (unidadeXml, unidadeEstoque, fator = 1) => ({ unidadeXml, fator, produto: { unidade_estoque: unidadeEstoque } });
  it("embalagem ou peça na nota, outra unidade no estoque e o fator 1 que a tela põe sozinha", () => {
    expect(fatorFicouSemPreencher(item("CX", "un"))).toBe(true);
    expect(fatorFicouSemPreencher(item("FD", "un"))).toBe(true);
    expect(fatorFicouSemPreencher(item("UN", "kg"))).toBe(true);
    expect(fatorFicouSemPreencher(item("", "kg"))).toBe(true);
    // Produto sem unidade no cadastro vale "un", como no resto do sistema.
    expect(fatorFicouSemPreencher(item("CX", undefined))).toBe(true);
  });
  it("fator preenchido, ou a mesma unidade escrita de outro jeito, não entra", () => {
    expect(fatorFicouSemPreencher(item("CX", "un", 12))).toBe(false);
    expect(fatorFicouSemPreencher(item("UND", "un"))).toBe(false);
    expect(fatorFicouSemPreencher(item("KG", "kg"))).toBe(false);
    expect(fatorFicouSemPreencher(item("Pct", "PCT"))).toBe(false);
  });
  it("medidas do mesmo tipo ficam com fatorContradizAUnidade, que tem certeza", () => {
    expect(fatorFicouSemPreencher(item("KG", "g"))).toBe(false);
  });
  it("a unidade de consumo do cadastro não esconde o esquecimento", () => {
    const produto = { unidade_estoque: "L", unidade_consumo: "garrafa", fator_consumo_estoque: 0.35 };
    expect(fatorFicouSemPreencher({ unidadeXml: "garrafa", fator: 1, produto })).toBe(true);
  });
});

describe("custoPelaCompra", () => {
  it("põe o preço na unidade da ficha", () => {
    expect(custoPelaCompra("kg", QUEIJO, 42)).toBe(42);
    expect(custoPelaCompra("g", QUEIJO, 42)).toBe(0.042);
  });
  it("sem conversão com certeza, ou custo que some no arredondamento, devolve null", () => {
    expect(custoPelaCompra("fatia", QUEIJO, 42)).toBeNull();
    expect(custoPelaCompra("g", QUEIJO, 0.0000001)).toBeNull();
    expect(custoPelaCompra("kg", QUEIJO, null)).toBeNull();
  });
});

const ficha = (extra = {}) => ({
  id: "f1", produtoId: 10, nome: "Pizza", rendimento: "2", preparo: "Assar.",
  ingredientes: [
    { produtoId: 1, nome: "Queijo", qtd: "400", unidade: "g", custoUnit: "0.04" },
    { produtoId: null, nome: "Orégano", qtd: "1", unidade: "un", custoUnit: "0.5" },
  ],
  ...extra,
});

describe("efeitoNasFichas", () => {
  it("lista o prato com o custo da porção antes e depois, pela conta do Painel", () => {
    const { pratos, conferir } = efeitoNasFichas({ itens: [compararQueijo()], fichas: [ficha()], produtos: PRODUTOS });
    expect(conferir).toEqual([]);
    expect(pratos).toHaveLength(1);
    expect(pratos[0]).toMatchObject({
      fichaId: "f1", nome: "Pizza Margherita",
      mudancas: [{ produtoId: 1, unidade: "g", de: "0.04", para: 0.042 }],
    });
    expect(pratos[0].custoAntes).toBeCloseTo(custoDaFicha(ficha()), 10); // (400 x 0,04 + 0,5) / 2
    expect(pratos[0].custoAntes).toBeCloseTo(8.25, 10);
    expect(pratos[0].custoDepois).toBeCloseTo(8.65, 10);
  });

  it("junta num prato só os ingredientes que mudaram", () => {
    const itens = compararPrecos({
      notaId: "nova", produtos: PRODUTOS,
      daNota: [entrada(), entrada({ product_id: 2, preco_unitario: 9 })],
      compras: [anterior(), anterior({ product_id: 2, preco_unitario: 10 })],
    });
    const f = ficha({ ingredientes: [
      { produtoId: 1, qtd: "0.4", unidade: "kg", custoUnit: "40" },
      { produtoId: 2, qtd: "0.2", unidade: "kg", custoUnit: "10" },
    ] });
    const { pratos } = efeitoNasFichas({ itens, fichas: [f], produtos: PRODUTOS });
    expect(pratos).toHaveLength(1);
    expect(pratos[0].mudancas.map((m) => m.para)).toEqual([42, 9]);
  });

  it("a ficha que já está com o custo desta compra não entra", () => {
    const f = ficha({ ingredientes: [{ produtoId: 1, qtd: "400", unidade: "g", custoUnit: "0.042" }] });
    expect(efeitoNasFichas({ itens: [compararQueijo()], fichas: [f], produtos: PRODUTOS })).toEqual({ pratos: [], conferir: [] });
  });

  it("preço igual ao da última compra, mas com a ficha atrasada, ainda oferece o prato", () => {
    const item = compararQueijo({ daNota: [entrada({ preco_unitario: 40 })] });
    const f = ficha({ ingredientes: [{ produtoId: 1, qtd: "400", unidade: "g", custoUnit: "0.03" }] });
    const { pratos } = efeitoNasFichas({ itens: [item], fichas: [f], produtos: PRODUTOS });
    expect(pratos[0].mudancas[0]).toMatchObject({ de: "0.03", para: 0.04 });
  });

  it("nota antiga não mexe em prato nenhum", () => {
    const antiga = compararQueijo({ daNota: [entrada({ data_entrada: "2026-10-01" })] });
    expect(efeitoNasFichas({ itens: [antiga], fichas: [ficha()], produtos: PRODUTOS })).toEqual({ pratos: [], conferir: [] });
  });

  it("unidade que não converte com certeza vira conferência, nunca custo", () => {
    const f = ficha({ ingredientes: [{ produtoId: 1, qtd: "2", unidade: "fatia", custoUnit: "0.8" }] });
    const { pratos, conferir } = efeitoNasFichas({ itens: [compararQueijo()], fichas: [f], produtos: PRODUTOS });
    expect(pratos).toEqual([]);
    expect(conferir).toEqual([{ ingrediente: "Queijo Mussarela", motivo: "unidade", unidade: "fatia", unidadeEstoque: "kg", unidadeNota: null, preco: 42, pratos: ["Pizza Margherita"] }]);
  });

  it("junta numa conferência só os pratos com o mesmo ingrediente, motivo e unidade", () => {
    const ingredientes = [{ produtoId: 1, qtd: "2", unidade: "fatia", custoUnit: "0.8" }];
    const { conferir } = efeitoNasFichas({
      itens: [compararQueijo()], produtos: PRODUTOS,
      fichas: [ficha({ ingredientes }), ficha({ id: "f2", produtoId: 11, ingredientes }),
        ficha({ id: "f3", nome: "Omelete", produtoId: 78, ingredientes: [{ ...ingredientes[0], unidade: "porção" }] })],
    });
    expect(conferir.map((c) => [c.unidade, c.pratos])).toEqual([["fatia", ["Pizza Margherita", "Misto Quente"]], ["porção", ["Omelete"]]]);
  });

  it("custo que ficaria 5 vezes maior ou menor vira conferência (a unidade da ficha está trocada)", () => {
    // A pessoa digitou 0,2 e o preço do quilo, mas deixou a unidade em gramas.
    const f = ficha({ ingredientes: [{ produtoId: 1, qtd: "0.2", unidade: "g", custoUnit: "38" }] });
    const { pratos, conferir } = efeitoNasFichas({ itens: [compararQueijo()], fichas: [f], produtos: PRODUTOS });
    expect(pratos).toEqual([]);
    expect(conferir[0]).toMatchObject({ motivo: "custo", ingrediente: "Queijo Mussarela" });
  });

  it("preço em dúvida não atualiza nem a ficha que não tinha custo", () => {
    const item = compararQueijo({ daNota: [entrada({ preco_unitario: 500 })] });
    const f = ficha({ ingredientes: [{ produtoId: 1, qtd: "0.2", unidade: "kg", custoUnit: "" }] });
    const { pratos, conferir } = efeitoNasFichas({ itens: [item], fichas: [f], produtos: PRODUTOS });
    expect(pratos).toEqual([]);
    expect(conferir[0].motivo).toBe("preco");
  });

  describe("com o fator da nota sem preencher (CX na nota, kg no estoque, fator 1)", () => {
    const unidadesSemFator = new Map([[1, "CX"]]);
    const comCusto = (custoUnit) => [ficha({ ingredientes: [{ produtoId: 1, qtd: "0.2", unidade: "kg", custoUnit }] })];
    const efeito = (fichas, dados) => efeitoNasFichas({ itens: [compararQueijo({ unidadesSemFator, ...dados })], fichas, produtos: PRODUTOS });

    it("na primeira compra e com a ficha sem custo, vira conferência com a unidade e o preço da nota", () => {
      const { pratos, conferir } = efeito(comCusto(""), { compras: [] });
      expect(pratos).toEqual([]);
      expect(conferir).toEqual([{
        ingrediente: "Queijo Mussarela", motivo: "fator", unidade: "kg", unidadeEstoque: "kg",
        unidadeNota: "CX", preco: 42, pratos: ["Pizza Margherita"],
      }]);
    });

    it("o custo que já está na ficha confirma o preço, e o prato é oferecido", () => {
      const { pratos, conferir } = efeito(comCusto("40"), { compras: [] });
      expect(conferir).toEqual([]);
      expect(pratos[0].mudancas[0]).toMatchObject({ de: "40", para: 42 });
    });

    it("custo muito diferente do que está na ficha vira conferência, antes do limite geral de 5 vezes", () => {
      const { pratos, conferir } = efeito(comCusto("20"), { compras: [] });
      expect(pratos).toEqual([]);
      expect(conferir[0].motivo).toBe("fator");
    });

    it("preço que mudou bastante desde a última compra vira conferência, mesmo com a ficha de acordo", () => {
      const { pratos, conferir } = efeito(comCusto("41"), { compras: [anterior({ preco_unitario: 10 })] });
      expect(pratos).toEqual([]);
      expect(conferir[0].motivo).toBe("fator");
    });

    it("quem compra PCT igual a un de verdade segue sem aviso quando a compra anterior e a ficha batem", () => {
      const { pratos, conferir } = efeito(comCusto("40"));
      expect(conferir).toEqual([]);
      expect(pratos).toHaveLength(1);
    });

    it("quem esquece o fator em toda nota não grava o custo errado na segunda: a compra anterior tem o mesmo erro", () => {
      const { pratos, conferir } = efeito(comCusto(""));
      expect(pratos).toEqual([]);
      expect(conferir[0].motivo).toBe("fator");
      // Com o preço igual não oferece nem repete o aviso.
      expect(efeito(comCusto(""), { daNota: [entrada({ preco_unitario: 40 })] })).toEqual({ pratos: [], conferir: [] });
    });

    it("dois pratos com a unidade escrita de jeitos diferentes viram um aviso só", () => {
      const ing = { produtoId: 1, qtd: "1", unidade: "kg", custoUnit: "" };
      const { conferir } = efeito([ficha({ ingredientes: [ing] }), ficha({ id: "f2", produtoId: 11, ingredientes: [{ ...ing, unidade: "KG" }] })], { compras: [] });
      expect(conferir.map((c) => c.pratos)).toEqual([["Pizza Margherita", "Misto Quente"]]);
    });
  });

  it("a ficha sem custo ganha o da compra, e o antes fica sem valor", () => {
    const f = ficha({ ingredientes: [{ produtoId: 1, qtd: "0.2", unidade: "kg", custoUnit: "" }] });
    const { pratos } = efeitoNasFichas({ itens: [compararQueijo()], fichas: [f], produtos: PRODUTOS });
    expect(pratos[0].custoAntes).toBeNull();
    expect(pratos[0].custoDepois).toBeCloseTo(4.2, 10);
  });

  describe("ingrediente sem quantidade na ficha", () => {
    const queijo = (qtd) => ({ produtoId: 1, nome: "Queijo", qtd, unidade: "kg", custoUnit: "40" });
    const molho = { produtoId: null, nome: "Molho", qtd: "1", unidade: "un", custoUnit: "5" };
    const prato = (ingredientes) => efeitoNasFichas({ itens: [compararQueijo()], fichas: [ficha({ ingredientes })], produtos: PRODUTOS }).pratos[0];

    it("é marcado mesmo quando outro ingrediente da ficha tem custo", () => {
      const p = prato([queijo(""), molho]);
      expect(p.semQuantidade).toEqual(["Queijo Mussarela"]);
      expect(p.custoDepois).toBe(p.custoAntes);
    });
    it("quantidade zero também não dá para calcular, e a repetição não repete o nome", () => {
      expect(prato([queijo("0"), queijo("")]).semQuantidade).toEqual(["Queijo Mussarela"]);
    });
    it("com outra linha do mesmo ingrediente com quantidade, diz que é só uma das linhas", () => {
      const umaDasLinhas = ["parte das linhas de Queijo Mussarela"];
      expect(prato([queijo("0.2"), queijo("")]).semQuantidade).toEqual(umaDasLinhas);
      expect(prato([queijo(""), queijo("0.2")]).semQuantidade).toEqual(umaDasLinhas);
      // A linha com quantidade já está com o custo desta compra: ainda é só a outra que falta.
      expect(prato([{ ...queijo("0.2"), custoUnit: "42" }, queijo("")]).semQuantidade).toEqual(umaDasLinhas);
    });
    it("com a quantidade preenchida não marca nada, e o que não muda de custo não conta", () => {
      expect(prato([queijo("0.2"), { ...molho, qtd: "" }]).semQuantidade).toEqual([]);
    });
  });

  it("com o preço igual, a unidade que não converte não vira aviso a cada nota", () => {
    const item = compararQueijo({ daNota: [entrada({ preco_unitario: 40 })] });
    const f = ficha({ ingredientes: [{ produtoId: 1, qtd: "2", unidade: "fatia", custoUnit: "0.8" }] });
    expect(efeitoNasFichas({ itens: [item], fichas: [f], produtos: PRODUTOS })).toEqual({ pratos: [], conferir: [] });
  });

  it("não quebra com ficha sem ingrediente nem com lista vazia", () => {
    expect(efeitoNasFichas({ itens: [compararQueijo()], fichas: [ficha({ ingredientes: undefined }), null], produtos: PRODUTOS })).toEqual({ pratos: [], conferir: [] });
    expect(efeitoNasFichas({ itens: [], fichas: null, produtos: [] })).toEqual({ pratos: [], conferir: [] });
  });

  it("prato que saiu do cadastro usa o nome guardado na ficha", () => {
    const { pratos } = efeitoNasFichas({ itens: [compararQueijo()], fichas: [ficha({ produtoId: 77 })], produtos: PRODUTOS });
    expect(pratos[0].nome).toBe("Pizza");
  });
});

describe("semMudancaQueAlteramPratos", () => {
  const preco = (id, situacao) => ({ situacao, produto: { id } });
  it("traz só a primeira compra e o preço igual que mudam algum prato", () => {
    const pratos = [{ mudancas: [{ produtoId: 1 }, { produtoId: "2" }] }, { mudancas: [{ produtoId: 3 }] }];
    const precos = [preco(1, "primeira"), preco(2, "igual"), preco(3, "subiu"), preco(4, "primeira"), preco(5, "igual")];
    expect(semMudancaQueAlteramPratos(precos, pratos).map((i) => i.produto.id)).toEqual([1, 2]);
    expect(semMudancaQueAlteramPratos(precos, [])).toEqual([]);
  });
});

describe("aplicarNovosCustos", () => {
  const escolhidos = () => efeitoNasFichas({ itens: [compararQueijo()], fichas: [ficha()], produtos: PRODUTOS }).pratos;

  it("muda só o custo do ingrediente confirmado e guarda como texto, igual à tela da ficha", () => {
    const outra = ficha({ id: "f2" });
    const lista = [ficha(), outra];
    const r = aplicarNovosCustos(lista, escolhidos());
    expect(r.fichas[0]).toEqual(ficha({ ingredientes: [
      { produtoId: 1, nome: "Queijo", qtd: "400", unidade: "g", custoUnit: "0.042" },
      { produtoId: null, nome: "Orégano", qtd: "1", unidade: "un", custoUnit: "0.5" },
    ] }));
    // A que a pessoa não marcou continua idêntica.
    expect(r.fichas[1]).toBe(outra);
    expect(r).toMatchObject({ atualizados: ["Pizza Margherita"], deFora: [], mudou: true });
    // A lista de entrada não é alterada.
    expect(lista[0]).toEqual(ficha());
  });

  it("não apaga o que outra pessoa editou na mesma ficha e nas outras", () => {
    const relida = [
      ficha({ preparo: "Assar por 12 minutos.", ingredientes: [
        { produtoId: 1, nome: "Queijo", qtd: "450", unidade: "g", custoUnit: "0.04" },
        { produtoId: 2, nome: "Tomate", qtd: "80", unidade: "g", custoUnit: "0.01" },
      ] }),
      ficha({ id: "nova-de-outra-pessoa" }),
    ];
    const r = aplicarNovosCustos(relida, escolhidos());
    expect(r.fichas).toHaveLength(2);
    expect(r.fichas[0].preparo).toBe("Assar por 12 minutos.");
    expect(r.fichas[0].ingredientes).toEqual([
      { produtoId: 1, nome: "Queijo", qtd: "450", unidade: "g", custoUnit: "0.042" },
      { produtoId: 2, nome: "Tomate", qtd: "80", unidade: "g", custoUnit: "0.01" },
    ]);
  });

  it("custo ou unidade que outra pessoa mudou no meio do caminho fica como ela deixou", () => {
    const comOutroCusto = [ficha({ ingredientes: [{ produtoId: 1, qtd: "400", unidade: "g", custoUnit: "0.05" }] })];
    const r1 = aplicarNovosCustos(comOutroCusto, escolhidos());
    expect(r1).toMatchObject({ atualizados: [], deFora: ["Pizza Margherita"], mudou: false });
    expect(r1.fichas[0]).toBe(comOutroCusto[0]);
    const comOutraUnidade = [ficha({ ingredientes: [{ produtoId: 1, qtd: "0.4", unidade: "kg", custoUnit: "0.04" }] })];
    expect(aplicarNovosCustos(comOutraUnidade, escolhidos())).toMatchObject({ deFora: ["Pizza Margherita"], mudou: false });
  });

  it("ficha apagada no meio do caminho não volta", () => {
    const r = aplicarNovosCustos([], escolhidos());
    expect(r).toEqual({ fichas: [], atualizados: [], deFora: ["Pizza Margherita"], mudou: false });
  });

  it("o mesmo ingrediente em duas linhas iguais conta como atualizado, e não como mudado por outra pessoa", () => {
    const linha = { produtoId: 1, nome: "Queijo", qtd: "200", unidade: "g", custoUnit: "0.04" };
    const dupla = ficha({ ingredientes: [linha, { ...linha, qtd: "50" }] });
    const { pratos } = efeitoNasFichas({ itens: [compararQueijo()], fichas: [dupla], produtos: PRODUTOS });
    const r = aplicarNovosCustos([dupla], pratos);
    expect(r).toMatchObject({ atualizados: ["Pizza Margherita"], deFora: [], mudou: true });
    expect(r.fichas[0].ingredientes.map((i) => i.custoUnit)).toEqual(["0.042", "0.042"]);
    // Tentar de novo também conta como atualizado.
    expect(aplicarNovosCustos(r.fichas, pratos)).toMatchObject({ deFora: [], mudou: false });
    // Só uma das duas linhas mudou em outro aparelho: aí a ficha ficou mesmo de fora.
    const umaMudou = ficha({ ingredientes: [{ ...linha, custoUnit: "0.05" }, { ...linha, qtd: "50" }] });
    const r2 = aplicarNovosCustos([umaMudou], pratos);
    expect(r2).toMatchObject({ atualizados: [], deFora: ["Pizza Margherita"], mudou: true });
    expect(r2.fichas[0].ingredientes.map((i) => i.custoUnit)).toEqual(["0.05", "0.042"]);
  });

  // Ajuste da revisão: a linha em dia era tomada como "já gravada", e a atrasada ficava sem gravar.
  it.each([
    ["a primeira em dia", ["0.042", "0.04"]],
    ["a segunda em dia", ["0.04", "0.042"]],
  ])("o mesmo ingrediente em duas linhas, com %s, atualiza a que está atrasada", (_, custos) => {
    const dupla = ficha({ ingredientes: custos.map((custoUnit) => ({ produtoId: 1, nome: "Queijo", qtd: "200", unidade: "g", custoUnit })) });
    const { pratos } = efeitoNasFichas({ itens: [compararQueijo()], fichas: [dupla], produtos: PRODUTOS });
    const r = aplicarNovosCustos([dupla], pratos);
    expect(r).toMatchObject({ atualizados: ["Pizza Margherita"], deFora: [], mudou: true });
    expect(r.fichas[0].ingredientes.map((i) => i.custoUnit)).toEqual(["0.042", "0.042"]);
    // A resposta se perdeu e a pessoa tenta de novo: já está gravado.
    expect(aplicarNovosCustos(r.fichas, pratos)).toMatchObject({ atualizados: ["Pizza Margherita"], deFora: [], mudou: false });
  });

  it("tentar de novo depois de já ter gravado conta como atualizado, sem gravar outra vez", () => {
    const { fichas } = aplicarNovosCustos([ficha()], escolhidos());
    expect(aplicarNovosCustos(fichas, escolhidos())).toMatchObject({ atualizados: ["Pizza Margherita"], deFora: [], mudou: false });
  });
});

describe("quantosPratosUsam", () => {
  it("conta fichas, e não ingredientes", () => {
    const duasVezes = ficha({ ingredientes: [{ produtoId: 1 }, { produtoId: 1 }] });
    expect(quantosPratosUsam([duasVezes, ficha({ id: "f2" }), ficha({ id: "f3", ingredientes: [] }), null], 1)).toBe(2);
  });
});

describe("precoPorUnidade e deParaPorUnidade", () => {
  it("diz de quanto para quanto com a unidade uma vez só", () => {
    expect(deParaPorUnidade(40, 42, "kg")).toBe("De R$ 40,00 para R$ 42,00 por kg");
    expect(deParaPorUnidade(0.04, 0.042, "g")).toBe("De R$ 40,00 para R$ 42,00 por kg");
  });

  it("preço de centavos mostra as casas que mudaram (guardanapo, canudo)", () => {
    expect(deParaPorUnidade(0.031, 0.034, "un")).toBe("De R$ 0,031 para R$ 0,034 por un");
  });

  it("mostra grama por quilo e mililitro por litro, para o preço não virar R$ 0,04", () => {
    expect(precoPorUnidade(0.042, "g")).toBe("R$ 42,00 por kg");
    expect(precoPorUnidade(0.0065, "ml")).toBe("R$ 6,50 por litro");
    expect(precoPorUnidade(42, "kg")).toBe("R$ 42,00 por kg");
    expect(precoPorUnidade(1.5, "un")).toBe("R$ 1,50 por un");
  });
});
