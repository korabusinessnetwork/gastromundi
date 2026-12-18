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

  // Ajuste da revisão da rodada 205: a venda que o banco já tinha cancelado (a
  // resposta se perdeu depois de gravar, ou outro aparelho cancelou antes) não
  // é falha. A janela diz isso e pede para conferir o estoque, que o app não
  // devolve de novo sozinho.
  it("venda que já estava cancelada: diz isso primeiro e pede para conferir o estoque", () => {
    const avisos = avisosDoCancelamento({
      error: { code: "ja_cancelada", message: "Esta venda já foi cancelada." },
      notaAutorizada: false,
      pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [], estoqueAConferir: true },
    });
    expect(avisos).toEqual([
      "Esta venda já foi cancelada.",
      "Confira o estoque dos produtos desta venda: o sistema não sabe se ele já voltou. Se não voltou, dê entrada deles em Estoque.",
    ]);
  });

  it("venda que já estava cancelada com nota emitida: avisa da nota também", () => {
    const avisos = avisosDoCancelamento({
      error: { code: "ja_cancelada", message: "Esta venda já foi cancelada." },
      notaAutorizada: true,
      pendencias: { estoqueAConferir: true },
    });
    expect(avisos).toHaveLength(3);
    expect(avisos[0]).toBe("Esta venda já foi cancelada.");
    expect(avisos[1]).toMatch(/^Esta venda tem nota fiscal emitida/);
  });

  it("outra recusa não vira aviso da janela de venda cancelada", () => {
    expect(avisosDoCancelamento({ error: { code: "42501", message: "Seu usuário não pode cancelar vendas." } })).toEqual([]);
  });
});
