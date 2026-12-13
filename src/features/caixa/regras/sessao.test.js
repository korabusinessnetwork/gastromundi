// R-14: uma regra só para "vendas desta sessão de caixa", usada pelo PDV,
// pelo Painel, pelo Delivery e pelo fechamento.
import { describe, it, expect } from "vitest";
import { inicioSessao, vendasDaSessao } from "./sessao";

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
