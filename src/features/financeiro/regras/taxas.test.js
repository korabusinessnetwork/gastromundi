import { describe, it, expect, afterEach } from "vitest";
import { definirFusoDoEstabelecimento } from "@/utils/datas";
import {
  calcularQuantoVaiCair, calcularTaxas, faixaDoDia, faixasPorForma, formasParaTaxa, vendasEntre,
} from "./taxas";

/** Uma linha da tabela taxas_pagamento. */
const linha = (id, metodo, taxa, dias, vale_desde = null) => ({ id, metodo, taxa, dias, vale_desde });
/** Uma venda paga nas formas dadas: `venda("2026-12-10T15:00:00Z", { credito: 100 })`. */
const venda = (at, formas, extra = {}) => ({
  id: at,
  at,
  total: Object.values(formas).reduce((s, v) => s + v, 0),
  pagamentos: Object.entries(formas).map(([metodo, valor]) => ({ metodo, valor })),
  ...extra,
});

afterEach(() => definirFusoDoEstabelecimento(null));

describe("formasParaTaxa", () => {
  it("lista as formas ativas, de fábrica e criadas, na ordem da tela de Meios de Pagamento", () => {
    const formas = formasParaTaxa({
      meiosPagamento: ["pix", "custom_vale_1", "credito", "dinheiro"],
      metodosCustom: [{ id: "custom_vale_1", label: "Vale refeição" }, { id: "custom_velho_2", label: "Desativada" }],
    });
    expect(formas).toEqual([
      { id: "dinheiro", label: "Dinheiro" },
      { id: "credito", label: "Crédito" },
      { id: "pix", label: "Pix" },
      { id: "custom_vale_1", label: "Vale refeição" },
    ]);
  });

  it("sem nada escolhido na configuração, valem as quatro de fábrica", () => {
    expect(formasParaTaxa({ meiosPagamento: [], metodosCustom: null }).map((f) => f.id)).toEqual(["dinheiro", "credito", "debito", "pix"]);
  });
});

describe("faixasPorForma, a taxa que vale em cada dia", () => {
  it("mudar a taxa vale do dia escolhido em diante e não mexe nos dias de antes", () => {
    const { credito } = faixasPorForma([linha(1, "credito", 3.5, 30), linha(2, "credito", 2.9, 1, "2026-12-10")]);
    expect(faixaDoDia(credito, "2026-11-30")).toMatchObject({ taxa: 3.5, dias: 30 });
    expect(faixaDoDia(credito, "2026-12-09")).toMatchObject({ taxa: 3.5 });
    expect(faixaDoDia(credito, "2026-12-10")).toMatchObject({ taxa: 2.9, dias: 1 });
    expect(faixaDoDia(credito, "2027-03-01")).toMatchObject({ taxa: 2.9 });
  });

  it("vale a última que foi salva, mesmo com um dia de início anterior ao da que estava lá", () => {
    // O dono corrige: a de 2,9% que marcou para o dia 20 na verdade é 3,1% e vale desde o dia 5.
    const { credito } = faixasPorForma([
      linha(3, "credito", 3.1, 30, "2026-12-05"),
      linha(1, "credito", 3.5, 30, "2026-12-01"),
      linha(2, "credito", 2.9, 30, "2026-12-20"),
    ]);
    expect(credito.map((f) => [f.desde, f.taxa])).toEqual([["2026-12-01", 3.5], ["2026-12-05", 3.1]]);
  });

  it("no mesmo dia, a segunda troca vale no lugar da primeira", () => {
    const { credito } = faixasPorForma([linha(1, "credito", 35, 30, "2026-12-01"), linha(2, "credito", 3.5, 30, "2026-12-01")]);
    expect(credito).toEqual([{ desde: "2026-12-01", taxa: 3.5, dias: 30 }]);
  });

  it("a mudança adiada: até o dia novo vale a taxa de antes", () => {
    // 4% marcada para 01/01 e adiada para 01/02: o banco salva de novo a de antes, e depois a nova no dia novo.
    const { credito } = faixasPorForma([
      linha(1, "credito", 3.5, 30), linha(2, "credito", 4, 30, "2027-01-01"), linha(3, "credito", 3.5, 30), linha(4, "credito", 4, 30, "2027-02-01"),
    ]);
    expect(credito).toEqual([{ desde: null, taxa: 3.5, dias: 30 }, { desde: "2027-02-01", taxa: 4, dias: 30 }]);
    expect(faixaDoDia(credito, "2027-01-31")).toMatchObject({ taxa: 3.5 });
  });

  it("antes do primeiro dia não há taxa", () => {
    const { credito } = faixasPorForma([linha(1, "credito", 3.5, 30, "2026-12-10")]);
    expect(faixaDoDia(credito, "2026-12-09")).toBeNull();
    expect(faixaDoDia(undefined, "2026-12-09")).toBeNull();
  });
});

describe("vendasEntre", () => {
  it("usa o dia no fuso do estabelecimento e deixa a cancelada de fora", () => {
    const vendas = [
      venda("2027-01-01T01:30:00Z", { credito: 10 }), // 31/12 às 22h30 em São Paulo
      venda("2027-01-01T03:30:00Z", { credito: 20 }), // 01/01 à 0h30 em São Paulo
      venda("2026-12-31T15:00:00Z", { credito: 40 }, { cancelada: true }),
      { id: "sem data" }, null,
    ];
    expect(vendasEntre(vendas, "2026-12-01", "2026-12-31").map((v) => v.total)).toEqual([10]);
    definirFusoDoEstabelecimento("America/Manaus"); // uma hora a menos: a segunda ainda é dia 31
    expect(vendasEntre(vendas, "2026-12-01", "2026-12-31").map((v) => v.total)).toEqual([10, 20]);
  });
});

describe("calcularTaxas", () => {
  const TAXAS = [linha(1, "credito", 3.5, 30), linha(2, "debito", 1.5, 1), linha(3, "pix", 0, 0)];

  it("venda com mais de uma forma de pagamento usa cada parcela", () => {
    const r = calcularTaxas([venda("2026-12-10T15:00:00Z", { credito: 100, debito: 50, dinheiro: 30, pix: 20 })], TAXAS);
    expect(r.desconto).toBe(4.25); // 3,50 do crédito e 0,75 do débito
    expect(r.linhas).toEqual([
      { metodo: "credito", taxa: 3.5, vendido: 100, desconto: 3.5 },
      { metodo: "debito", taxa: 1.5, vendido: 50, desconto: 0.75 },
      { metodo: "pix", taxa: 0, vendido: 20, desconto: 0 },
    ]);
    expect(r.semTaxa).toEqual([]);
  });

  it("dinheiro e fiado não passam na maquininha: sem desconto e sem aviso de taxa faltando", () => {
    const r = calcularTaxas([venda("2026-12-10T15:00:00Z", { dinheiro: 30, fiado: 80, " Fiado": 5 })], []);
    expect(r).toEqual({ desconto: 0, linhas: [], semTaxa: [] });
  });

  it("venda cancelada fica de fora", () => {
    const vendas = [venda("2026-12-10T15:00:00Z", { credito: 100 }), venda("2026-12-10T16:00:00Z", { credito: 900 }, { cancelada: true })];
    expect(calcularTaxas(vendas, TAXAS).linhas).toEqual([{ metodo: "credito", taxa: 3.5, vendido: 100, desconto: 3.5 }]);
  });

  it("arredonda cada pagamento no centavo, e o total é a soma exata das linhas", () => {
    // 3,19% de 33,33 dá 1,063227, que a maquininha cobra como 1,06 em cada venda.
    const vendas = Array.from({ length: 300 }, () => venda("2026-12-10T15:00:00Z", { credito: 33.33, debito: 0.1 }));
    const r = calcularTaxas(vendas, [linha(1, "credito", 3.19, 30), linha(2, "debito", 5, 1)]);
    expect(r.linhas).toEqual([
      { metodo: "credito", taxa: 3.19, vendido: 9999, desconto: 318 },
      { metodo: "debito", taxa: 5, vendido: 30, desconto: 3 }, // meio centavo sobe: 0,005 vira 0,01
    ]);
    expect(r.desconto).toBe(321);
  });

  it("conta dividida na mesma forma são cobranças separadas na maquininha, e cada uma arredonda a sua", () => {
    // 3,55% de 33,33 dá 1,183215: três cobranças de 1,18, e não 3,55 de uma só de 99,99.
    const emTres = { id: "v", at: "2026-12-10T15:00:00Z", total: 99.99, pagamentos: [33.33, 33.33, 33.33].map((valor) => ({ metodo: "credito", valor })) };
    const taxas = [linha(1, "credito", 3.55, 30)];
    expect(calcularTaxas([emTres], taxas).linhas).toEqual([{ metodo: "credito", taxa: 3.55, vendido: 99.99, desconto: 3.54 }]);
    expect(calcularQuantoVaiCair([emTres], taxas, "2026-12-22").total).toBe(96.45);
  });

  it("a conta não erra o meio centavo por causa do ponto flutuante", () => {
    // 2,35% de R$ 10,00 é 23,5 centavos; em ponto flutuante sai 23,499999.
    expect(calcularTaxas([venda("2026-12-10T15:00:00Z", { credito: 10 })], [linha(1, "credito", 2.35, 30)]).desconto).toBe(0.24);
  });

  it("a taxa incide sobre o total pago, com a taxa de serviço, e o troco não entra", () => {
    const comServico = { id: "a", at: "2026-12-10T15:00:00Z", subtotal: 100, taxaServico: true, valorTaxa: 10, total: 110, pagamentos: [{ metodo: "credito", valor: 110 }] };
    const comTroco = { id: "b", at: "2026-12-10T15:00:00Z", total: 40, pagamentos: [{ metodo: "dinheiro", valor: 40, recebido: 50, troco: 10 }] };
    expect(calcularTaxas([comServico, comTroco], [linha(1, "credito", 10, 30)])).toMatchObject({ desconto: 11, linhas: [{ metodo: "credito", vendido: 110 }] });
  });

  it("venda antiga, com uma forma só no próprio cabeçalho, também conta", () => {
    expect(calcularTaxas([{ id: "v", at: "2026-12-10T15:00:00Z", metodo: "credito", total: 200 }], TAXAS).desconto).toBe(7);
  });

  it("a taxa que muda no meio do período vale só nas vendas do dia dela em diante", () => {
    const vendas = [venda("2026-12-05T15:00:00Z", { credito: 100 }), venda("2026-12-15T15:00:00Z", { credito: 100 }), venda("2026-12-16T15:00:00Z", { credito: 100 })];
    const r = calcularTaxas(vendas, [linha(1, "credito", 3.5, 30), linha(2, "credito", 2, 30, "2026-12-10")]);
    expect(r.linhas).toEqual([
      { metodo: "credito", taxa: 2, vendido: 200, desconto: 4 },
      { metodo: "credito", taxa: 3.5, vendido: 100, desconto: 3.5 },
    ]);
    expect(r.desconto).toBe(7.5);
  });

  it("a virada do dia é a do estabelecimento", () => {
    const naVirada = [venda("2026-12-10T02:30:00Z", { credito: 100 })]; // dia 9, 23h30, em São Paulo
    const taxas = [linha(1, "credito", 3, 30), linha(2, "credito", 1, 30, "2026-12-10")];
    expect(calcularTaxas(naVirada, taxas).desconto).toBe(3);
    definirFusoDoEstabelecimento("UTC");
    expect(calcularTaxas(naVirada, taxas).desconto).toBe(1);
  });

  it("forma apagada do cadastro continua com a taxa que tinha nas vendas antigas", () => {
    const r = calcularTaxas([venda("2026-12-10T15:00:00Z", { custom_vale_1: 50 })], [linha(1, "custom_vale_1", 6, 30)]);
    expect(r.linhas).toEqual([{ metodo: "custom_vale_1", taxa: 6, vendido: 50, desconto: 3 }]);
  });

  it("sem taxa cadastrada, conta sem desconto e diz qual forma e quanto", () => {
    const vendas = [venda("2026-12-05T15:00:00Z", { credito: 100, pix: 10 }), venda("2026-12-15T15:00:00Z", { credito: 60, cartao: 7 })];
    const r = calcularTaxas(vendas, [linha(1, "credito", 5, 30, "2026-12-10")]);
    expect(r.desconto).toBe(3);
    expect(r.semTaxa).toEqual([
      { metodo: "credito", vendido: 100, valeDesde: "2026-12-10" }, // vendida antes de a taxa começar a valer
      { metodo: "pix", vendido: 10, valeDesde: null },
      { metodo: "cartao", vendido: 7, valeDesde: null },
    ]);
  });
});

// Ajuste da revisão: a forma vem do banco e pode ter o nome de uma coisa que todo
// objeto do JavaScript já tem. Uma venda assim derrubava o Financeiro inteiro.
describe("forma de pagamento com nome de propriedade de objeto", () => {
  it.each(["constructor", "toString", "hasOwnProperty", "__proto__"])("%s é uma forma como outra qualquer", (metodo) => {
    const vendas = [{ id: "v", at: "2026-12-10T15:00:00Z", total: 0.01, pagamentos: [{ metodo, valor: 0.01 }] }];
    expect(calcularTaxas(vendas, [])).toEqual({ desconto: 0, linhas: [], semTaxa: [{ metodo, vendido: 0.01, valeDesde: null }] });
    expect(calcularQuantoVaiCair(vendas, [], "2026-12-22").foraDaConta).toEqual([{ metodo, valeDesde: null }]);

    const taxas = [linha(1, "credito", 3.5, 30), linha(2, metodo, 100, 30), linha(3, metodo, 0, 30, "2026-12-15")];
    expect(calcularTaxas(vendas, taxas)).toEqual({ desconto: 0.01, linhas: [{ metodo, taxa: 100, vendido: 0.01, desconto: 0.01 }], semTaxa: [] });
    expect(calcularQuantoVaiCair(vendas, taxas, "2026-12-22")).toMatchObject({ total: 0, ultimoDia: "2027-01-09", foraDaConta: [] });
  });
});

describe("calcularQuantoVaiCair", () => {
  const HOJE = "2026-12-22";
  const TAXAS = [linha(1, "credito", 10, 30), linha(2, "debito", 2, 1), linha(3, "pix", 1, 0)];
  const valores = (r) => Object.fromEntries(r.grupos.map((g) => [g.chave, g.valor]));

  it("separa hoje, amanhã, próximos 7 dias e depois, já sem a taxa", () => {
    const r = calcularQuantoVaiCair([
      venda("2026-11-22T15:00:00Z", { credito: 100 }), // cai hoje
      venda("2026-12-22T15:00:00Z", { debito: 100 }),  // cai amanhã
      venda("2026-11-24T15:00:00Z", { credito: 200 }), // cai em 2 dias
      venda("2026-11-29T15:00:00Z", { credito: 300 }), // cai em 7 dias
      venda("2026-11-30T15:00:00Z", { credito: 400 }), // cai em 8 dias
      venda("2026-12-22T16:00:00Z", { credito: 500 }), // cai em 30 dias
    ], TAXAS, HOJE);
    expect(valores(r)).toEqual({ hoje: 90, amanha: 98, semana: 450, depois: 810 });
    expect(r.total).toBe(1448);
    expect(r.ultimoDia).toBe("2027-01-21");
    expect(r.foraDaConta).toEqual([]);
  });

  it("o que já caiu, o que cai na hora, o dinheiro, o fiado e a venda cancelada ficam de fora", () => {
    const r = calcularQuantoVaiCair([
      venda("2026-11-21T15:00:00Z", { credito: 100 }),
      venda("2026-12-21T15:00:00Z", { debito: 0 }),
      venda("2026-12-22T15:00:00Z", { pix: 100, dinheiro: 50, fiado: 70 }),
      venda("2026-12-22T15:00:00Z", { credito: 100 }, { cancelada: true }),
    ], TAXAS, HOJE);
    expect(r).toMatchObject({ total: 0, ultimoDia: null, foraDaConta: [] });
  });

  it("o prazo é o que valia no dia da venda, e o dia é o do estabelecimento", () => {
    const taxas = [linha(1, "credito", 0, 30), linha(2, "credito", 0, 1, "2026-12-22")];
    const r = calcularQuantoVaiCair([
      venda("2026-12-22T02:00:00Z", { credito: 10 }), // dia 21 às 23h em São Paulo: prazo de 30 dias
      venda("2026-12-22T04:00:00Z", { credito: 7 }),  // dia 22 à 1h: prazo de 1 dia
    ], taxas, HOJE);
    expect(valores(r)).toEqual({ hoje: 0, amanha: 7, semana: 0, depois: 10 });
  });

  it("vendido, taxa e o que cai fecham no centavo com a conta das taxas", () => {
    const vendas = [33.33, 0.15, 19.99, 7.77].map((v, i) => venda(`2026-12-2${i % 2}T15:00:00Z`, { credito: v }));
    const taxas = [linha(1, "credito", 3.19, 30)];
    const { linhas, desconto } = calcularTaxas(vendas, taxas);
    expect(Math.round((calcularQuantoVaiCair(vendas, taxas, HOJE).total + desconto) * 100)).toBe(Math.round(linhas[0].vendido * 100));
  });

  it("diz quais formas ficaram de fora por não ter prazo, só quando ainda podem estar para cair", () => {
    const r = calcularQuantoVaiCair([
      venda("2026-12-20T15:00:00Z", { credito: 100, custom_vale_1: 30 }), // crédito de antes de a taxa valer
      venda("2026-09-25T15:00:00Z", { debito: 100 }),                      // faz mais de 60 dias
    ], [linha(1, "credito", 3, 30, "2026-12-22")], HOJE);
    expect(r.total).toBe(0);
    expect(r.foraDaConta).toEqual([{ metodo: "credito", valeDesde: "2026-12-22" }, { metodo: "custom_vale_1", valeDesde: null }]);
  });
});
