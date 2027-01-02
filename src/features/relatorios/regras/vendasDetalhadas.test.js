// Rodada 294 (QA de 24/12/2026, g12): as linhas do Detalhado. A conta que
// importa: a coluna Subtotal de cada venda soma o total dela, e a coluna do
// total da venda tem o total uma vez só por venda.
import { describe, it, expect } from "vitest";
import { COLUNAS_DO_DETALHADO, linhasDoDetalhado } from "./vendasDetalhadas";
import { emReais } from "./celulasExportadas";

const AT = "2026-12-24T15:00:00.000Z";
const col = (nome) => COLUNAS_DO_DETALHADO.indexOf(nome);
const PRODUTO = col("Produto");
const QTD = col("Qtd");
const UNIT = col("Unit. (R$)");
const SUBTOTAL = col("Subtotal (R$)");
const TOTAL_DA_VENDA = col("Total da venda (R$)");

/** [produto, subtotal] de cada linha, para ler o teste de relance. */
const resumo = (linhas) => linhas.map((l) => [l[PRODUTO], l[SUBTOTAL]?.valor ?? null]);
const somaDoSubtotal = (linhas) => linhas.reduce((s, l) => s + (l[SUBTOTAL]?.valor ?? 0), 0);

describe("linhasDoDetalhado", () => {
  it("a venda do delivery traz a linha da taxa de entrega, e o total da venda só na primeira linha", () => {
    const linhas = linhasDoDetalhado([{
      comanda: "261224-002", origem: "delivery", cashier: "delivery", at: AT,
      items: [{ name: "X-Burguer", price: 7, qty: 1 }, { name: "Batata", price: 15, qty: 1 }],
      valorTaxa: 5, valorAjuste: 0, total: 27, pagamentos: [{ metodo: "pix", valor: 27 }],
    }]);

    expect(resumo(linhas)).toEqual([["X-Burguer", 7], ["Batata", 15], ["Taxa de entrega", 5]]);
    expect(linhas.map((l) => l[TOTAL_DA_VENDA])).toEqual([emReais(27), "", ""]);
    expect(linhas[2][QTD]).toBe("");
    expect(linhas[2][UNIT]).toBe("");
    expect(somaDoSubtotal(linhas)).toBe(27);
  });

  it("a venda do salão traz a taxa de serviço e o desconto, que entra negativo", () => {
    const linhas = linhasDoDetalhado([{
      comanda: "13", origem: "pdv", at: AT, items: [{ name: "Prato", price: 30, qty: 1 }, { name: "Suco", price: 7, qty: 1 }],
      taxaServico: true, valorTaxa: 3.7, valorAjuste: -5, total: 35.7,
    }]);

    expect(resumo(linhas)).toEqual([["Prato", 30], ["Suco", 7], ["Taxa de serviço", 3.7], ["Desconto", -5]]);
    expect(somaDoSubtotal(linhas)).toBeCloseTo(35.7, 2);
  });

  it("o acréscimo entra positivo, e o item cancelado aparece marcado, com subtotal zero", () => {
    const linhas = linhasDoDetalhado([{
      comanda: "14", at: AT,
      items: [{ name: "Sobremesa", price: 16, qty: 2 }, { name: "Cerveja", price: 10, qty: 1, cancelado: true }],
      valorTaxa: 0, valorAjuste: 2, total: 34,
    }]);

    expect(resumo(linhas)).toEqual([["Sobremesa", 32], ["Cerveja (cancelado)", 0], ["Acréscimo", 2]]);
    // A quantidade do item cancelado fica em branco: quem soma a coluna Qtd
    // conta só o que foi vendido (ajuste da integração da rodada 294).
    expect(linhas[0][QTD]).toBe(2);
    expect(linhas[1][QTD]).toBe("");
    expect(linhas[1][UNIT]).toEqual(emReais(10));
  });

  it("a quantidade fracionada que arredonda diferente fica numa linha à vista, e a venda continua somando o total", () => {
    // 2 x 0,333 kg a R$ 29,90: cada linha dá R$ 9,96, a conta da venda dá R$ 19,91.
    const linhas = linhasDoDetalhado([{
      comanda: "20", at: AT, items: [{ name: "Queijo", price: 29.9, qty: 0.333 }, { name: "Queijo", price: 29.9, qty: 0.333 }],
      total: 19.91,
    }]);

    expect(resumo(linhas)).toEqual([["Queijo", 9.96], ["Queijo", 9.96], ["Diferença para o total da venda", -0.01]]);
    expect(somaDoSubtotal(linhas)).toBeCloseTo(19.91, 2);
  });

  it("a venda sem itens guardados diz isso, como a tela, e não perde o total", () => {
    const linhas = linhasDoDetalhado([{ comanda: "7", at: AT, items: [], total: 30 }]);

    expect(resumo(linhas)).toEqual([["Sem itens registrados", null], ["Diferença para o total da venda", 30]]);
    expect(linhas[0][TOTAL_DA_VENDA]).toEqual(emReais(30));
  });

  it("a venda sem taxa e sem ajuste não ganha linha a mais", () => {
    const linhas = linhasDoDetalhado([{ comanda: "12", at: AT, items: [{ name: "Café", price: 5, qty: 3 }], valorTaxa: 0, valorAjuste: 0, total: 15 }]);
    expect(resumo(linhas)).toEqual([["Café", 15]]);
  });

  it("cada linha leva a comanda, a origem, o caixa, o método com o nome do estabelecimento e a hora", () => {
    const [linha] = linhasDoDetalhado([{
      comanda: "12", origem: "pdv", cashier: "Carla", at: AT,
      items: [{ name: "Café", price: 5, qty: 1 }], total: 5,
      pagamentos: [{ metodo: "custom_cielo_1", valor: 3 }, { metodo: "pix", valor: 2 }],
    }], { custom_cielo_1: "Cielo" });

    expect(linha.slice(0, 4)).toEqual(["12", "Frente de caixa", "Carla", "Cielo + Pix"]);
    expect(linha[col("Data/Hora")]).toMatch(/^24\/12\/26 /);
  });
});
