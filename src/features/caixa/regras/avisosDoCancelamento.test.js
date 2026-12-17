import { describe, it, expect } from "vitest";
import { avisosDoCancelamento } from "./avisosDoCancelamento";

describe("avisosDoCancelamento", () => {
  it("nada pendente: lista vazia, a janela fecha sozinha", () => {
    expect(avisosDoCancelamento({ notaAutorizada: false, pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [] } })).toEqual([]);
    expect(avisosDoCancelamento({})).toEqual([]);
  });

  it("nota autorizada, nota que não deu para conferir, Financeiro e estoque viram um aviso cada", () => {
    expect(avisosDoCancelamento({ notaAutorizada: true })[0]).toMatch(/^Esta venda tem nota fiscal emitida/);
    expect(avisosDoCancelamento({ notaAutorizada: null })[0]).toMatch(/^Não deu para conferir se esta venda tinha nota fiscal/);
    const todos = avisosDoCancelamento({
      notaAutorizada: null,
      pendencias: { financeiroNaoCancelado: true, estoqueNaoDevolvido: [{ nome: "Coxinha" }, { produto_id: 9 }] },
    });
    expect(todos).toHaveLength(3);
    expect(todos[2]).toBe("Estes produtos não voltaram ao estoque: Coxinha, produto 9. Dê entrada deles em Estoque.");
  });
});
