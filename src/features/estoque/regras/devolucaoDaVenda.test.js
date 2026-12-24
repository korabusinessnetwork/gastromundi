// Rodada 295: o que o cancelamento da venda fez com o estoque, lido da
// resposta do banco (cancelar_venda_devolvendo_estoque, migration 20270406).
import { describe, it, expect } from "vitest";
import { lerDevolucaoDaVenda, fraseDaDevolucao } from "./devolucaoDaVenda";

// O que a venda tirou, pela conta do app (estoqueDaVendaComNomes no CaixaProvider).
const DA_VENDA = [
  { produto_id: "1", nome: "Pastel", quantidade: 1, unidade: "un" },
  { produto_id: "2", nome: "Coca", quantidade: 2, unidade: "un" },
  { produto_id: "3", nome: "Queijo", quantidade: 0.45, unidade: "kg" },
];

describe("lerDevolucaoDaVenda", () => {
  it("o que o banco devolveu fica como devolvido, com o saldo de agora para a tela", () => {
    const r = lerDevolucaoDaVenda({
      baixas_da_venda: 3,
      devolvido: [{ produto_id: 2, nome: "Coca", quantidade: 2, saldo: 7, minimo: 1 }, { produto_id: 3, nome: "Queijo", quantidade: 0.45, saldo: 1.2, minimo: 0 }],
      nao_saiu: [{ produto_id: 1, nome: "Pastel", quantidade: 1 }],
      a_conferir: [], ja_devolvido: [], sem_baixa: [],
    }, DA_VENDA);
    expect(r.peloBanco).toBe(true);
    expect(r.devolvido).toEqual([
      { produto_id: "2", nome: "Coca", quantidade: 2, unidade: "un" },
      { produto_id: "3", nome: "Queijo", quantidade: 0.45, unidade: "kg" },
    ]);
    expect(r.saldos).toEqual([
      { produto_id: "2", quantidade: 7, minimo: 1 },
      { produto_id: "3", quantidade: 1.2, minimo: 0 },
    ]);
  });

  it("o defeito do QA: o que a venda não tirou do saldo não volta e não vira pendência", () => {
    const r = lerDevolucaoDaVenda({
      baixas_da_venda: 1, devolvido: [], nao_saiu: [{ produto_id: 1, nome: "Pastel", quantidade: 1 }],
      a_conferir: [], ja_devolvido: [], sem_baixa: [],
    }, [DA_VENDA[0]]);
    expect(r.naoSaiu).toEqual([{ produto_id: "1", nome: "Pastel", quantidade: 1, unidade: "un" }]);
    expect(r.devolvido).toEqual([]);
    expect(r.aConferir).toEqual([]);
    expect(r.saldos).toEqual([]);
  });

  it("a baixa de antes da atualização do banco vai para conferir, com a unidade do cadastro", () => {
    const r = lerDevolucaoDaVenda({
      baixas_da_venda: 1, devolvido: [], nao_saiu: [], ja_devolvido: [], sem_baixa: [],
      a_conferir: [{ produto_id: 3, nome: "Queijo", quantidade: 0.45 }],
    }, [DA_VENDA[2]]);
    expect(r.aConferir).toEqual([{ produto_id: "3", nome: "Queijo", quantidade: 0.45, unidade: "kg" }]);
  });

  it("produto da venda que o banco não achou (venda de antes desta versão) vai para conferir, com a conta do app", () => {
    const r = lerDevolucaoDaVenda({
      baixas_da_venda: 1,
      devolvido: [{ produto_id: 2, nome: "Coca", quantidade: 2, saldo: 7, minimo: 1 }],
      nao_saiu: [], a_conferir: [], ja_devolvido: [],
      sem_baixa: [{ produto_id: 1, nome: "Pastel" }],
    }, DA_VENDA);
    expect(r.aConferir).toEqual([
      { produto_id: "1", nome: "Pastel", quantidade: 1, unidade: "un" },
      { produto_id: "3", nome: "Queijo", quantidade: 0.45, unidade: "kg" },
    ]);
  });

  it("venda sem nenhuma baixa ligada: tudo para conferir, nada volta sozinho", () => {
    const r = lerDevolucaoDaVenda({ baixas_da_venda: 0, devolvido: [], nao_saiu: [], a_conferir: [], ja_devolvido: [], sem_baixa: [] }, DA_VENDA);
    expect(r.aConferir).toEqual(DA_VENDA);
    expect(r.devolvido).toEqual([]);
  });

  it("o que já tinha voltado não volta de novo nem vira pendência", () => {
    const r = lerDevolucaoDaVenda({
      baixas_da_venda: 1, devolvido: [], nao_saiu: [], a_conferir: [], sem_baixa: [],
      ja_devolvido: [{ produto_id: 2, nome: "Coca", quantidade: 2 }],
    }, [DA_VENDA[1]]);
    expect(r.jaDevolvido).toEqual([{ produto_id: "2", nome: "Coca", quantidade: 2, unidade: "un" }]);
    expect(r.aConferir).toEqual([]);
  });

  it.each([
    ["o banco sem a função nova", undefined],
    ["a resposta sem a parte do estoque", null],
    ["a devolução que falhou no banco", { falhou: true }],
    ["uma resposta estranha", ["x"]],
  ])("%s: nada volta sozinho, e todos os produtos da venda vão para conferir", (_caso, estoque) => {
    const r = lerDevolucaoDaVenda(estoque, DA_VENDA);
    expect(r.peloBanco).toBe(false);
    expect(r.aConferir).toEqual(DA_VENDA);
    expect(r.devolvido).toEqual([]);
    expect(r.saldos).toEqual([]);
  });

  it("listas que não vêm como lista e saldo que não é número não quebram a leitura", () => {
    const r = lerDevolucaoDaVenda({
      baixas_da_venda: 1, devolvido: [{ produto_id: 2, nome: "Coca", quantidade: 2, saldo: null, minimo: 1 }],
      nao_saiu: "x", a_conferir: null,
    }, [DA_VENDA[1]]);
    expect(r.devolvido).toHaveLength(1);
    expect(r.saldos).toEqual([]);
    expect(r.naoSaiu).toEqual([]);
  });

  it("sem nome no banco, usa o da venda; produto fora da venda sai com a unidade padrão", () => {
    const r = lerDevolucaoDaVenda({
      baixas_da_venda: 2, devolvido: [{ produto_id: 2, nome: null, quantidade: 2, saldo: 7, minimo: 1 }],
      nao_saiu: [{ produto_id: 9, nome: "Molho", quantidade: 1 }], a_conferir: [], ja_devolvido: [], sem_baixa: [],
    }, [DA_VENDA[1]]);
    expect(r.devolvido[0]).toMatchObject({ nome: "Coca", unidade: "un" });
    expect(r.naoSaiu[0]).toEqual({ produto_id: "9", nome: "Molho", quantidade: 1, unidade: "un" });
  });
});

describe("fraseDaDevolucao", () => {
  it("diz o que voltou, o que não tinha saído, o que já tinha voltado e o que conferir", () => {
    expect(fraseDaDevolucao({
      devolvido: [{ produto_id: "2", nome: "Coca", quantidade: 2, unidade: "un" }],
      naoSaiu: [{ produto_id: "1", nome: "Pastel", quantidade: 1, unidade: "un" }],
      jaDevolvido: [{ produto_id: "4", nome: "Suco", quantidade: 1, unidade: "un" }],
      aConferir: [{ produto_id: "3", nome: "Queijo", quantidade: 0.45, unidade: "kg" }],
    })).toBe(
      "Voltou ao estoque: 2 un de Coca. Não voltou porque a venda não tinha tirado do estoque: 1 un de Pastel. "
      + "Já tinha voltado antes: 1 un de Suco. Conferir no estoque: 0,45 kg de Queijo.",
    );
  });

  it("vazia quando não há nada a dizer", () => {
    expect(fraseDaDevolucao({ devolvido: [], naoSaiu: [], jaDevolvido: [], aConferir: [] })).toBe("");
    expect(fraseDaDevolucao(undefined)).toBe("");
  });

  it("não usa travessão", () => {
    const frase = fraseDaDevolucao({ devolvido: [{ produto_id: "2", nome: "Coca", quantidade: 2, unidade: "un" }], naoSaiu: [], jaDevolvido: [], aConferir: [] });
    expect(frase).not.toContain("\u2014");
  });
});
