import { describe, it, expect } from "vitest";
import {
  janelasDoPeriodo, janelaDoMes, diasAnterioresDoMesmoDia, variacao, serieDeHoras, mediaDasSeries,
  faixaDeHoras, serieDoMes, resumoDoMes, andamentoDaMeta, comandasMaisAntigas, resumoComandasAbertas,
  cancelamentosDoDia, estoqueEmAlerta, diasAte,
} from "./painel";

// Segunda-feira, 30/11/2026, 15h.
const AGORA = new Date(2026, 10, 30, 15, 0, 0);

describe("janelasDoPeriodo", () => {
  it("hoje compara com o mesmo dia da semana passada até a mesma hora", () => {
    const j = janelasDoPeriodo("hoje", AGORA);
    expect(j.atual.inicio).toEqual(new Date(2026, 10, 30));
    expect(j.atual.fim).toEqual(AGORA);
    expect(j.comparacao.inicio).toEqual(new Date(2026, 10, 23));
    expect(j.comparacao.fim).toEqual(new Date(2026, 10, 23, 15));
    expect(j.rotuloComparacao).toBe("que a última segunda");
  });
  it("ontem é o dia inteiro e compara com o mesmo dia da semana anterior", () => {
    const j = janelasDoPeriodo("ontem", AGORA);
    expect(j.atual).toEqual({ inicio: new Date(2026, 10, 29), fim: new Date(2026, 10, 30) });
    expect(j.comparacao).toEqual({ inicio: new Date(2026, 10, 22), fim: new Date(2026, 10, 23) });
  });
  it("esta semana começa na segunda", () => {
    const quarta = new Date(2026, 11, 2, 10);
    const j = janelasDoPeriodo("semana", quarta);
    expect(j.atual.inicio).toEqual(new Date(2026, 10, 30));
    expect(j.comparacao.inicio).toEqual(new Date(2026, 10, 23));
    expect(j.comparacao.fim).toEqual(new Date(2026, 10, 25, 10));
  });
  it("este mês compara com o mês passado até o mesmo dia e hora", () => {
    const j = janelasDoPeriodo("mes", AGORA);
    expect(j.atual.inicio).toEqual(new Date(2026, 10, 1));
    expect(j.comparacao.inicio).toEqual(new Date(2026, 9, 1));
    expect(j.comparacao.fim).toEqual(new Date(2026, 9, 30, 15));
  });
  it("dia 31 compara com o último dia de um mês mais curto", () => {
    const j = janelasDoPeriodo("mes", new Date(2026, 11, 31, 9));
    expect(j.comparacao.fim).toEqual(new Date(2026, 10, 30, 9));
  });
});

describe("janelaDoMes e diasAnterioresDoMesmoDia", () => {
  it("mês inteiro", () => {
    expect(janelaDoMes(AGORA)).toEqual({ inicio: new Date(2026, 10, 1), fim: new Date(2026, 11, 1) });
  });
  it("quatro segundas anteriores, dia inteiro", () => {
    const d = diasAnterioresDoMesmoDia(AGORA, 4);
    expect(d.map((x) => x.inicio.getDate())).toEqual([23, 16, 9, 2]);
    expect(d[0].fim).toEqual(new Date(2026, 10, 24));
  });
});

describe("variacao", () => {
  it("para mais, para menos, igual e sem base", () => {
    expect(variacao(112, 100)).toEqual({ pct: 12, sentido: "mais" });
    expect(variacao(97, 100)).toEqual({ pct: 3, sentido: "menos" });
    expect(variacao(100, 100)).toEqual({ pct: 0, sentido: "igual" });
    expect(variacao(50, 0)).toBeNull();
  });
});

describe("séries", () => {
  it("serieDeHoras e mediaDasSeries", () => {
    const s = serieDeHoras([{ hora: 9, total: 100 }, { hora: 13, total: "250.5" }, { hora: 99, total: 1 }]);
    expect(s).toHaveLength(24);
    expect(s[9]).toBe(100);
    expect(s[13]).toBe(250.5);
    const m = mediaDasSeries([s, serieDeHoras([{ hora: 9, total: 300 }])]);
    expect(m[9]).toBe(200);
    expect(mediaDasSeries([])).toBeNull();
  });
  it("faixaDeHoras abre para venda fora das 7h às 22h", () => {
    const s = serieDeHoras([{ hora: 23, total: 10 }]);
    expect(faixaDeHoras(s)).toEqual({ de: 7, ate: 23 });
    expect(faixaDeHoras(serieDeHoras([]))).toEqual({ de: 7, ate: 22 });
  });
  it("serieDoMes e resumoDoMes", () => {
    const s = serieDoMes([{ dia: "2026-11-01", total: 100 }, { dia: "2026-11-28", total: 900 }, { dia: "2026-10-31", total: 5 }], AGORA);
    expect(s).toHaveLength(30);
    expect(s[0]).toBe(100);
    expect(s[27]).toBe(900);
    expect(resumoDoMes(s, AGORA)).toEqual({ melhor: { dia: 28, total: 900 }, media: 500 });
  });
});

describe("andamentoDaMeta", () => {
  it("percentual, falta e dias restantes", () => {
    expect(andamentoDaMeta(126430, 140000, AGORA)).toEqual({ pct: 90, falta: 13570, batida: false, diasRestantes: 0 });
    expect(andamentoDaMeta(150000, 140000, AGORA).batida).toBe(true);
    expect(andamentoDaMeta(10, 0, AGORA)).toBeNull();
  });
});

describe("comandas abertas", () => {
  const pending = [
    { id: 1, comanda: "21", mesa: "", created_at: new Date(2026, 10, 30, 14, 12).toISOString(), items: [{ price: 38, qty: 1 }] },
    { id: 2, comanda: "13", mesa: "13", created_at: new Date(2026, 10, 30, 12, 50).toISOString(), items: [{ price: 100, qty: 2 }, { price: 50, qty: 1, cancelado: true }] },
    { id: 3, comanda: "9", status: "closed", created_at: new Date(2026, 10, 30, 8).toISOString(), items: [{ price: 1, qty: 1 }] },
  ];
  it("mais antigas primeiro, sem as fechadas, com o valor sem os cancelados", () => {
    const l = comandasMaisAntigas(pending, AGORA.getTime());
    expect(l.map((c) => c.id)).toEqual([2, 1]);
    expect(l[0].rotulo).toBe("Comanda 13, Mesa 13");
    expect(l[0].total).toBe(200);
    expect(l[0].tempo.label).toBe("2h10min");
  });
  it("resumo das abertas", () => {
    expect(resumoComandasAbertas(pending)).toEqual({ quantidade: 2, total: 238 });
  });
});

describe("cancelamentosDoDia", () => {
  it("conta itens de vendas e comandas de hoje, e vendas canceladas à parte", () => {
    const hoje = new Date(2026, 10, 30, 11).toISOString();
    const ontem = new Date(2026, 10, 29, 11).toISOString();
    const r = cancelamentosDoDia(
      [
        { at: hoje, items: [{ cancelado: true, price: 10, qty: 2, canceladoPor: "Ana" }, { price: 5, qty: 1 }] },
        { at: ontem, items: [{ cancelado: true, price: 99, qty: 1 }] },
        { at: hoje, cancelada: true, total: 40 },
      ],
      [{ created_at: hoje, items: [{ cancelado: true, price: 8, qty: 1, canceladoPor: "Bruno" }] }],
      AGORA,
    );
    expect(r).toEqual({
      itens: 3, valor: 28, vendasCanceladas: 1, valorVendasCanceladas: 40,
      pessoas: [{ nome: "Ana", qtd: 2 }, { nome: "Bruno", qtd: 1 }], pessoasVendas: [],
    });
  });

  // Rodada 294 (g14): o aviso da venda cancelada diz quem cancelou, com o nome
  // que a venda guarda (`canceladaPor`), à parte de quem cancelou item.
  it("junta quem cancelou cada venda inteira, à parte de quem cancelou item", () => {
    const hoje = new Date(2026, 10, 30, 11).toISOString();
    const r = cancelamentosDoDia(
      [
        { at: hoje, cancelada: true, canceladaPor: "Gil Gerente", canceladaEm: hoje, total: 40 },
        { at: hoje, cancelada: true, canceladaPor: "Gil Gerente", canceladaEm: hoje, total: 9 },
        { at: hoje, cancelada: true, canceladaPor: "Ana Admin", canceladaEm: hoje, total: 10 },
        { at: hoje, cancelada: true, total: 5 },
        { at: hoje, items: [{ cancelado: true, price: 8, qty: 1, canceladoPor: "Bruno" }] },
      ],
      [],
      AGORA,
    );
    expect(r.vendasCanceladas).toBe(4);
    expect(r.pessoasVendas).toEqual([{ nome: "Gil Gerente", qtd: 2 }, { nome: "Ana Admin", qtd: 1 }]);
    expect(r.pessoas).toEqual([{ nome: "Bruno", qtd: 1 }]);
  });

  // O Histórico de ações mostra o cancelamento no dia em que ele foi feito; a
  // venda guarda esse dia em `canceladaEm` (montarVendaLegada). A conta lia
  // `cancelada_em`, que a venda do app não tem, e caía no dia da venda.
  it("conta a venda pelo dia do cancelamento: vendida ontem e cancelada hoje entra, vendida hoje e cancelada amanhã não", () => {
    const hoje = new Date(2026, 10, 30, 11).toISOString();
    const ontem = new Date(2026, 10, 29, 20).toISOString();
    const amanha = new Date(2026, 11, 1, 9).toISOString();
    const r = cancelamentosDoDia(
      [
        { at: ontem, cancelada: true, canceladaEm: hoje, canceladaPor: "Gil", total: 40 },
        { at: hoje, cancelada: true, canceladaEm: amanha, canceladaPor: "Gil", total: 9 },
      ],
      [],
      AGORA,
    );
    expect(r.vendasCanceladas).toBe(1);
    expect(r.valorVendasCanceladas).toBe(40);
  });
});

describe("estoqueEmAlerta e diasAte", () => {
  it("lista sem estoque e baixos", () => {
    const products = [{ id: 1, name: "Leite" }, { id: 2, name: "Café" }, { id: 3, name: "Pão", active: false }];
    expect(estoqueEmAlerta(products, { 1: 0, 2: 2, 3: 0 }, { 1: 5, 2: 5, 3: 5 })).toEqual(["Leite", "Café"]);
  });
  it("dias até a data", () => {
    expect(diasAte(new Date(2026, 11, 21, 15).toISOString(), AGORA)).toBe(21);
    expect(diasAte(null, AGORA)).toBeNull();
  });
});

import { cmvAcimaDoEsperado, custoDaFicha } from "./painel";

describe("CMV acima do esperado", () => {
  const fichas = [
    { produtoId: 1, rendimento: "1", ingredientes: [{ qtd: "1", custoUnit: "6" }] },          // custo 6
    { produtoId: 2, rendimento: "4", ingredientes: [{ qtd: "2", custoUnit: "10" }] },         // custo 5
    { produtoId: 3, rendimento: "1", ingredientes: [{ qtd: "1", custoUnit: "2" }] },          // custo 2
  ];
  const products = [
    { id: 1, name: "Latte", price: 12, category: "Cafés" },        // CMV 50%
    { id: 2, name: "Toast", price: 10, category: "Toasts" },       // CMV 50%... custo 5/10
    { id: 3, name: "Água", price: 8, category: "Drinks" },         // CMV 25%
    { id: 4, name: "Bolo", price: 9, category: "Sobremesas" },     // sem ficha
    { id: 5, name: "Leite", price: 0, category: "Insumo" },        // insumo, fora
    { id: 6, name: "Velho", price: 9, active: false },             // inativo, fora
  ];
  it("custo da ficha divide pelo rendimento", () => {
    expect(custoDaFicha(fichas[1])).toBe(5);
    expect(custoDaFicha(null)).toBeNull();
    expect(custoDaFicha({ ingredientes: [] })).toBeNull();
  });
  it("lista os acima do limite, piores primeiro, com markup, e conta os sem ficha", () => {
    const r = cmvAcimaDoEsperado(products, fichas, 35);
    expect(r.acima.map((x) => x.nome)).toEqual(["Latte", "Toast"]);
    expect(r.acima[0]).toMatchObject({ preco: 12, custo: 6, cmv: 50, markup: 2 });
    expect(r.semFicha).toBe(1);
    expect(r.limite).toBe(35);
  });
  it("limite maior tira quem está abaixo dele; limite inválido usa o padrão", () => {
    expect(cmvAcimaDoEsperado(products, fichas, 50).acima).toEqual([]);
    expect(cmvAcimaDoEsperado(products, fichas, 0).limite).toBe(35);
  });
});
