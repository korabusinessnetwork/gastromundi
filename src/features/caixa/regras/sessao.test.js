// R-14: uma regra só para "vendas desta sessão de caixa", usada pelo PDV,
// pelo Painel, pelo Delivery e pelo fechamento.
import { describe, it, expect } from "vitest";
import { FORMAS_ESTRANHAS, vendaComForma } from "@/test/formasEstranhas";
import { inicioSessao, vendasDaSessao, dinheiroDasVendasDaSessao, TOLERANCIA_RELOGIO_MS } from "./sessao";

describe("vendasDaSessao", () => {
  const ABERTURA = "2026-12-13T12:00:00Z";
  const vendas = [
    { id: 1, at: "2026-12-13T11:59:00Z", total: 10 },
    { id: 2, at: "2026-12-13T12:30:00Z", total: 20 },
    { id: 3, at: "2026-12-13T13:00:00Z", total: 30, cancelada: true },
    null,
  ];

  it("só as vendas a partir da abertura, sem as canceladas", () => {
    expect(vendasDaSessao(vendas, ABERTURA).map((v) => v.id)).toEqual([2]);
  });

  it("abertura ilegível cai no começo do dia, sem descartar tudo", () => {
    const agora = Date.parse("2026-12-13T15:00:00Z");
    expect(inicioSessao("lixo", agora)).toBeLessThan(Date.parse("2026-12-13T12:00:00Z"));
    expect(vendasDaSessao(vendas, "lixo", agora).map((v) => v.id)).toEqual([1, 2]);
  });
});

// Ajuste da revisão de segurança da rodada 213 (B-01): a parcela das vendas no
// dinheiro da gaveta, a mesma conta da registrar_movimento_caixa (20270215).
// A registrar_venda_completa aceita a hora que o aparelho manda e pagamentos
// maiores que o total: sem os dois limites, uma venda de total 0 datada em 2099
// com R$ 1.000.000,00 em dinheiro contava na gaveta de toda sessão dali em diante.
describe("dinheiroDasVendasDaSessao", () => {
  const ABERTURA = "2026-12-19T08:00:00.000Z";
  const AGORA = Date.parse("2026-12-19T12:00:00.000Z");
  const minutos = (n) => new Date(AGORA + n * 60 * 1000).toISOString();

  it("a tolerância do relógio do aparelho é de 10 minutos, a mesma do banco", () => {
    expect(TOLERANCIA_RELOGIO_MS).toBe(10 * 60 * 1000);
  });

  it("a venda normal em dinheiro, o troco já descontado, a parte em dinheiro da dividida e a do delivery contam; a cancelada e a de antes da abertura não", () => {
    const vendas = [
      { id: "troco", total: 30, at: "2026-12-19T09:00:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 30, recebido: 50, troco: 20 }] },
      { id: "cancelada", total: 40, at: "2026-12-19T09:30:00.000Z", cancelada: true, pagamentos: [{ metodo: "dinheiro", valor: 40 }] },
      { id: "delivery", total: 25, at: "2026-12-19T10:00:00.000Z", origem: "delivery", pagamentos: [{ metodo: "dinheiro", valor: 25 }] },
      { id: "pix", total: 60, at: "2026-12-19T10:10:00.000Z", pagamentos: [{ metodo: "pix", valor: 60 }] },
      { id: "dividida", total: 30, at: "2026-12-19T10:20:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 10 }, { metodo: "credito", valor: 20 }] },
      { id: "antes", total: 70, at: "2026-12-19T07:00:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 70 }] },
    ];
    expect(dinheiroDasVendasDaSessao(vendas, ABERTURA, AGORA)).toBe(65);
  });

  // TD073 (rodada 291): só a forma "dinheiro" é dinheiro, como no banco.
  it.each(FORMAS_ESTRANHAS)("a forma $caso não conta como dinheiro da gaveta, e o dinheiro da mesma venda conta", ({ id }) => {
    expect(dinheiroDasVendasDaSessao([vendaComForma(id, { at: "2026-12-19T09:00:00.000Z" })], ABERTURA, AGORA)).toBe(50);
  });

  it("a venda de total 0 datada em 2099 com R$ 1.000.000,00 em dinheiro não abre espaço na gaveta", () => {
    const vendas = [
      { id: "futuro", total: 0, at: "2099-01-01T12:00:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 1000000 }] },
    ];
    expect(dinheiroDasVendasDaSessao(vendas, ABERTURA, AGORA)).toBe(0);
  });

  it("a venda datada no futuro não conta nem com o total cheio; até 10 minutos à frente conta (relógio do aparelho adiantado)", () => {
    expect(dinheiroDasVendasDaSessao([
      { id: "futuro-cheia", total: 1000000, at: "2099-01-01T12:00:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 1000000 }] },
    ], ABERTURA, AGORA)).toBe(0);
    expect(dinheiroDasVendasDaSessao([
      { id: "relogio", total: 25, at: minutos(5), pagamentos: [{ metodo: "dinheiro", valor: 25 }] },
      { id: "no-limite", total: 7, at: minutos(10), pagamentos: [{ metodo: "dinheiro", valor: 7 }] },
      { id: "adiantada", total: 40, at: minutos(11), pagamentos: [{ metodo: "dinheiro", valor: 40 }] },
    ], ABERTURA, AGORA)).toBe(32);
  });

  it("de cada venda, conta no máximo o total dela, somando os pagamentos em dinheiro da venda", () => {
    expect(dinheiroDasVendasDaSessao([
      { id: "acima", total: 10, at: "2026-12-19T09:00:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 50 }] },
    ], ABERTURA, AGORA)).toBe(10);
    // Dois pagamentos em dinheiro de 20 numa venda de 30: 30, e não 40.
    expect(dinheiroDasVendasDaSessao([
      { id: "dois", total: 30, at: "2026-12-19T09:00:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 20 }, { metodo: "dinheiro", valor: 20 }] },
    ], ABERTURA, AGORA)).toBe(30);
    expect(dinheiroDasVendasDaSessao([
      { id: "zero", total: 0, at: "2026-12-19T09:00:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 500 }] },
    ], ABERTURA, AGORA)).toBe(0);
  });

  it("a venda sem pagamento em dinheiro não mexe na gaveta, nem com o total negativo", () => {
    expect(dinheiroDasVendasDaSessao([
      { id: "negativa", total: -5, at: "2026-12-19T09:00:00.000Z", pagamentos: [{ metodo: "pix", valor: -5 }] },
    ], ABERTURA, AGORA)).toBe(0);
  });
});
