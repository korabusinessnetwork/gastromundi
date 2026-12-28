import { describe, it, expect } from "vitest";
import { vaiParaOHistorico } from "./historicoDoOperador";

// Rodada 297 (g28): o histórico de operadores (operator_logs) é de um
// estabelecimento, e o banco recusa a linha sem estabelecimento (403). A conta
// da plataforma não tem estabelecimento: o login e a saída dela mandavam uma
// linha que nunca entra.
describe("quem vai para o histórico de operadores (rodada 297)", () => {
  const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

  it("quem trabalha num estabelecimento vai", () => {
    for (const role of ["admin", "gerente", "caixa", "garcom"]) {
      expect(vaiParaOHistorico({ role, estabelecimento: A })).toBe(true);
    }
  });

  it("a conta da plataforma não vai, nem com um estabelecimento à mão", () => {
    expect(vaiParaOHistorico({ role: "plataforma", estabelecimento: null })).toBe(false);
    expect(vaiParaOHistorico({ role: "plataforma", estabelecimento: A })).toBe(false);
  });

  it("sem estabelecimento na sessão, ninguém vai: o banco recusaria", () => {
    expect(vaiParaOHistorico({ role: "gerente", estabelecimento: null })).toBe(false);
    expect(vaiParaOHistorico({ role: "gerente" })).toBe(false);
  });
});
