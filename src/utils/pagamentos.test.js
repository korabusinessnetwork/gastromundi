import { describe, it, expect } from "vitest";
import { normalizarPagamentos, totalPorMetodo, somarPorMetodo, daForma, totalTroco, rotuloMetodo } from "./pagamentos";
import { FORMAS_ESTRANHAS, vendaComForma } from "@/test/formasEstranhas";

describe("normalizarPagamentos", () => {
  it("retorna o array de pagamentos quando a venda já usa split", () => {
    const sale = { pagamentos: [{ metodo: "dinheiro", valor: 10 }] };
    expect(normalizarPagamentos(sale)).toBe(sale.pagamentos);
  });

  it("monta um pagamento único a partir dos campos legados", () => {
    const sale = { metodo: "pix", total: 50, recebido: 50, troco: 0 };
    expect(normalizarPagamentos(sale)).toEqual([
      { metodo: "pix", valor: 50, recebido: 50, troco: 0 },
    ]);
  });
});

describe("totalPorMetodo", () => {
  it("soma um único pagamento por método", () => {
    const sale = { metodo: "dinheiro", total: 25.5 };
    expect(totalPorMetodo(sale)).toEqual({ dinheiro: 25.5 });
  });

  it("soma múltiplos pagamentos (split) na mesma venda", () => {
    const sale = {
      pagamentos: [
        { metodo: "dinheiro", valor: 20 },
        { metodo: "credito", valor: 30 },
        { metodo: "dinheiro", valor: 5 },
      ],
    };
    expect(totalPorMetodo(sale)).toEqual({ dinheiro: 25, credito: 30 });
  });

  it("retorna objeto vazio para venda sem pagamentos", () => {
    const sale = { pagamentos: [] };
    expect(totalPorMetodo(sale)).toEqual({});
  });

  it("preserva precisão de centavos com valores decimais", () => {
    const sale = {
      pagamentos: [
        { metodo: "pix", valor: 10.1 },
        { metodo: "pix", valor: 0.2 },
      ],
    };
    expect(totalPorMetodo(sale).pix).toBeCloseTo(10.3, 2);
  });

  it("aceita método desconhecido/custom como chave livre", () => {
    const sale = { metodo: "vale-refeicao", total: 15 };
    expect(totalPorMetodo(sale)).toEqual({ "vale-refeicao": 15 });
  });

  it("ignora pagamento sem metodo", () => {
    const sale = { pagamentos: [{ valor: 10 }] };
    expect(totalPorMetodo(sale)).toEqual({});
  });

  // TD073 (rodada 291): o banco aceita qualquer texto. Somando num objeto comum,
  // "constructor" virava texto e "__proto__" sumia com o valor.
  it.each(FORMAS_ESTRANHAS)("$caso: a parte dela fica numa linha própria, e a soma continua batendo com a venda", ({ id }) => {
    const soma = totalPorMetodo(vendaComForma(id));
    expect(Object.entries(soma)).toEqual(expect.arrayContaining([["dinheiro", 50], [id, 20]]));
    expect(Object.keys(soma)).toHaveLength(2);
    expect(Object.values(soma).reduce((s, v) => s + v, 0)).toBe(70);
  });

  it.each(FORMAS_ESTRANHAS)("$caso repetida na venda soma com ela mesma", ({ id }) => {
    const soma = totalPorMetodo({ pagamentos: [{ metodo: id, valor: 1.5 }, { metodo: id, valor: 2 }] });
    expect(Object.entries(soma)).toEqual([[id, 3.5]]);
  });

  it("número no lugar do texto é a forma com aquele número", () => {
    expect(Object.entries(totalPorMetodo(vendaComForma(123)))).toEqual(expect.arrayContaining([["123", 20]]));
  });

  it("venda sem a forma não devolve o que todo objeto do JavaScript já tem", () => {
    const soma = totalPorMetodo({ metodo: "pix", total: 10 });
    expect(soma.constructor).toBeUndefined();
    expect(soma.dinheiro).toBeUndefined();
  });

  it("valor em texto soma como número, e o que não é número não estraga a conta", () => {
    expect(totalPorMetodo({
      pagamentos: [
        { metodo: "pix", valor: "10.50" }, { metodo: "pix", valor: 2 },
        { metodo: "dinheiro", valor: 5 }, { metodo: "dinheiro", valor: "NaN" }, { metodo: "dinheiro" }, { metodo: "dinheiro", valor: null },
      ],
    })).toEqual({ pix: 12.5, dinheiro: 5 });
  });
});

describe("somarPorMetodo", () => {
  it("soma as vendas forma por forma, com as estranhas à parte", () => {
    const vendas = FORMAS_ESTRANHAS.map(({ id }) => vendaComForma(id));
    const soma = somarPorMetodo(vendas);
    expect(soma.dinheiro).toBe(50 * vendas.length);
    for (const { id } of FORMAS_ESTRANHAS) expect(soma[id]).toBe(20);
    expect(Object.values(soma).reduce((s, v) => s + v, 0)).toBe(70 * vendas.length);
  });

  it("sem venda, vazio", () => {
    expect(somarPorMetodo([])).toEqual({});
    expect(somarPorMetodo(null)).toEqual({});
  });
});

describe("daForma", () => {
  it("devolve o que é da forma, e nada do que todo objeto do JavaScript já tem", () => {
    const mapa = { pix: 1, dinheiro: 0 };
    expect(daForma(mapa, "pix")).toBe(1);
    expect(daForma(mapa, "dinheiro")).toBe(0);
    for (const id of ["constructor", "__proto__", "toString", "hasOwnProperty", "", null, undefined]) {
      expect(daForma(mapa, id)).toBeUndefined();
    }
    expect(daForma(null, "pix")).toBeUndefined();
  });
});

// Nenhum total muda para venda normal: a conta de antes, copiada, contra a de
// agora, em vendas sorteadas (sempre as mesmas).
describe("a conta de antes e a de agora, em vendas normais sorteadas", () => {
  const totalPorMetodoDeAntes = (sale) => normalizarPagamentos(sale).reduce((acc, p) => {
    if (p?.metodo != null) acc[p.metodo] = (acc[p.metodo] ?? 0) + (p.valor ?? 0);
    return acc;
  }, {});
  const somarDeAntes = (vendas) => {
    const porMetodo = {};
    vendas.forEach((v) => { Object.entries(totalPorMetodoDeAntes(v)).forEach(([m, val]) => { porMetodo[m] = (porMetodo[m] ?? 0) + val; }); });
    return porMetodo;
  };

  let semente = 291;
  const sorteio = () => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente / 2147483648; };
  const FORMAS = [
    "dinheiro", "credito", "debito", "pix", "fiado", "voucher", "vale", "cartao",
    "custom_crédito_cielo_1783529650712", "custom_vale_refeição_&_cia_1783529650713", `custom_${"a".repeat(40)}_1783529650714`,
  ];
  const valor = () => Math.round(sorteio() * 50000) / 100;
  const umaForma = () => FORMAS[Math.floor(sorteio() * FORMAS.length)];
  const vendaSorteada = () => {
    const tipo = sorteio();
    if (tipo < 0.1) return { metodo: umaForma(), total: valor() };
    if (tipo < 0.13) return { total: valor() };
    if (tipo < 0.16) return { total: valor(), pagamentos: [] };
    return { total: valor(), pagamentos: Array.from({ length: 1 + Math.floor(sorteio() * 4) }, () => ({ metodo: umaForma(), valor: valor() })) };
  };

  it("5 mil vendas: cada uma e a soma de todas dão exatamente o mesmo", () => {
    const vendas = Array.from({ length: 5000 }, vendaSorteada);
    for (const v of vendas) expect({ ...totalPorMetodo(v) }).toStrictEqual(totalPorMetodoDeAntes(v));
    expect({ ...somarPorMetodo(vendas) }).toStrictEqual(somarDeAntes(vendas));
  });
});

describe("rotuloMetodo", () => {
  it("traduz os métodos nativos para rótulos amigáveis", () => {
    expect(rotuloMetodo("dinheiro")).toBe("Dinheiro");
    expect(rotuloMetodo("credito")).toBe("Crédito");
    expect(rotuloMetodo("debito")).toBe("Débito");
    expect(rotuloMetodo("cartao")).toBe("Cartão");
    expect(rotuloMetodo("pix")).toBe("Pix");
    expect(rotuloMetodo("fiado")).toBe("Fiado");
  });

  it("deriva o nome de um método personalizado (custom_<nome>_<timestamp>)", () => {
    // antes exibido cru: "custom_crédito_cielo_1783529650712"
    expect(rotuloMetodo("custom_crédito_cielo_1783529650712")).toBe("Crédito Cielo");
    expect(rotuloMetodo("custom_vale_refeicao_1700000000000")).toBe("Vale Refeicao");
  });

  it("prioriza um rótulo configurado pelo estabelecimento quando fornecido", () => {
    const rotulos = { custom_crédito_cielo_1783529650712: "Crédito Cielo (maq. 2)" };
    expect(rotuloMetodo("custom_crédito_cielo_1783529650712", rotulos)).toBe("Crédito Cielo (maq. 2)");
    expect(rotuloMetodo("pix", { pix: "PIX Loja" })).toBe("PIX Loja");
  });

  it("cai no próprio id quando não é nativo nem custom parseável", () => {
    expect(rotuloMetodo("boleto")).toBe("boleto");
    expect(rotuloMetodo("custom_")).toBe("custom_");
  });

  it.each(["constructor", "toString", "hasOwnProperty", "__proto__"])("%s sai como texto, e não como a função ou o objeto que todo objeto tem", (id) => {
    expect(rotuloMetodo(id)).toBe(id);
    expect(rotuloMetodo(id, { pix: "PIX Loja" })).toBe(id);
    expect(rotuloMetodo(id, null)).toBe(id);
    expect(rotuloMetodo(id, Object.fromEntries([[id, "Vale da casa"]]))).toBe("Vale da casa");
  });

  it("retorna travessão quando a venda não diz a forma (nunca 'undefined' na tela)", () => {
    expect(rotuloMetodo(null)).toBe("—");
    expect(rotuloMetodo(undefined)).toBe("—");
  });

  // TD073 (rodada 291): a forma que o banco tem e o cadastro não.
  it.each(FORMAS_ESTRANHAS)("$caso tem um nome que dá para ler", ({ id, nome }) => {
    expect(rotuloMetodo(id)).toBe(nome);
  });

  it("número no lugar do texto também tem nome", () => {
    expect(rotuloMetodo(123)).toBe("123");
  });

  it("quebra de linha, controle e texto que inverte a escrita não chegam na tela", () => {
    expect(rotuloMetodo("vale\n\tda \u202Ecasa\u0007")).toBe("vale da casa");
    expect(rotuloMetodo("custom_vale\u202E_da\u200B_casa_123")).toBe("Vale Da Casa");
  });

  it("nome comprido é cortado em 40 letras, sem partir uma letra ao meio", () => {
    expect(Array.from(rotuloMetodo("\u{1D400}".repeat(300)))).toHaveLength(40);
    expect(rotuloMetodo("\u{1D400}".repeat(300))).toBe(`${"\u{1D400}".repeat(39)}…`);
    expect(rotuloMetodo(`custom_${"b".repeat(5000)}`)).toBe(`B${"b".repeat(38)}…`);
  });

  it("o nome mais comprido que o cadastro aceita aparece inteiro", () => {
    expect(rotuloMetodo(`custom_${"b".repeat(40)}_1783529650712`)).toBe(`B${"b".repeat(39)}`);
  });

  it("a que se parece com uma forma do estabelecimento diz que não é ela", () => {
    const rotulos = { custom_cielo_1: "Crédito Cielo" };
    expect(rotuloMetodo("credito cielo", rotulos)).toBe("credito cielo (forma não cadastrada)");
    expect(rotuloMetodo("PIX")).toBe("PIX (forma não cadastrada)");
    expect(rotuloMetodo("Crédito")).toBe("Crédito (forma não cadastrada)");
    expect(rotuloMetodo("credito cielo")).toBe("credito cielo");
  });
});

describe("totalTroco", () => {
  it("soma o troco de múltiplos pagamentos", () => {
    const sale = {
      pagamentos: [
        { metodo: "dinheiro", valor: 20, troco: 3 },
        { metodo: "credito", valor: 30, troco: 0 },
      ],
    };
    expect(totalTroco(sale)).toBe(3);
  });

  it("retorna 0 quando não há troco registrado", () => {
    const sale = { metodo: "pix", total: 10 };
    expect(totalTroco(sale)).toBe(0);
  });

  it("troco em texto soma como número", () => {
    expect(totalTroco({ pagamentos: [{ metodo: "dinheiro", valor: 20, troco: "3.50" }, { metodo: "dinheiro", valor: 5, troco: 1 }] })).toBe(4.5);
  });
});
