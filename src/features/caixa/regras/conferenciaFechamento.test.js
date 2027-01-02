import { describe, it, expect } from "vitest";
import { conferirFechamento, LIMITE_SEM_JUSTIFICATIVA } from "./conferenciaFechamento";

// Rodada 1.3 da revisão (R-05). O CAIXA.md: "Fechamento exige contagem
// informada; divergência acima do limite tolerado exige justificativa". O
// campo vinha preenchido com o valor do sistema, e quem confirmava sem contar
// fechava sempre como conferido.
describe("conferirFechamento", () => {
  const meios = ["dinheiro", "pix"];

  it("forma ainda não contada impede fechar e é nomeada", () => {
    const r = conferirFechamento({ meios, conferido: { dinheiro: "100" }, diferenca: 0, observacao: "" });
    expect(r).toEqual({ faltamContar: ["pix"], ilegiveis: [], precisaJustificar: false, podeFechar: false });
  });

  it("campo apagado conta como não contado: zero precisa ser digitado", () => {
    const r = conferirFechamento({ meios, conferido: { dinheiro: "100", pix: "" }, diferenca: 0, observacao: "" });
    expect(r.faltamContar).toEqual(["pix"]);
    expect(conferirFechamento({ meios, conferido: { dinheiro: "100", pix: "0" }, diferenca: 0, observacao: "" }).podeFechar).toBe(true);
  });

  // Rodada 330: o campo de dinheiro entrega NaN para o texto que não dá para ler.
  it("forma com valor ilegível (NaN) impede fechar e é nomeada; os números e o null seguem como antes", () => {
    const r = conferirFechamento({ meios, conferido: { dinheiro: 100, pix: Number.NaN }, diferenca: 0, observacao: "" });
    expect(r).toEqual({ faltamContar: [], ilegiveis: ["pix"], precisaJustificar: false, podeFechar: false });
    expect(conferirFechamento({ meios, conferido: { dinheiro: 100, pix: null }, diferenca: 0, observacao: "" }).faltamContar).toEqual(["pix"]);
    expect(conferirFechamento({ meios, conferido: { dinheiro: 100, pix: 0 }, diferenca: 0, observacao: "" }).podeFechar).toBe(true);
  });

  it("diferença acima do limite exige justificativa", () => {
    const conferido = { dinheiro: "90", pix: "0" };
    expect(conferirFechamento({ meios, conferido, diferenca: -10, observacao: "  " }))
      .toEqual({ faltamContar: [], ilegiveis: [], precisaJustificar: true, podeFechar: false });
    expect(conferirFechamento({ meios, conferido, diferenca: -10, observacao: "troco dado a mais" }).podeFechar).toBe(true);
  });

  it("diferença dentro do limite fecha sem justificativa", () => {
    const conferido = { dinheiro: "99.5", pix: "0" };
    expect(conferirFechamento({ meios, conferido, diferenca: -LIMITE_SEM_JUSTIFICATIVA, observacao: "" }).podeFechar).toBe(true);
  });

  // TD073 (rodada 291): "constructor" é o que todo objeto do JavaScript já tem,
  // e a forma aparecia como contada sem ninguém digitar nada.
  it.each(["constructor", "__proto__", "toString"])("a forma %s sem valor digitado também falta contar", (id) => {
    const r = conferirFechamento({ meios: ["dinheiro", id], conferido: { dinheiro: "10" }, diferenca: 0, observacao: "" });
    expect(r.faltamContar).toEqual([id]);
  });
});
