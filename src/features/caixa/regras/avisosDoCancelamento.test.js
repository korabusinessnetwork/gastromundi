import { describe, it, expect } from "vitest";
import { avisosDoCancelamento, listaDoEstoque } from "./avisosDoCancelamento";

describe("avisosDoCancelamento", () => {
  it("nada pendente: lista vazia, a janela fecha sozinha", () => {
    expect(avisosDoCancelamento({ notaAutorizada: false, pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [] } })).toEqual([]);
    expect(avisosDoCancelamento({})).toEqual([]);
  });

  // C-4 do raio-x da nota fiscal: a nota de contingência ainda vai ser
  // autorizada pela SEFAZ, e quem cancela a venda precisa saber disso.
  it("nota de contingência esperando a SEFAZ vira aviso, com o prazo do cancelamento", () => {
    const [aviso] = avisosDoCancelamento({ notaAutorizada: "pendente" });
    expect(aviso).toMatch(/^A nota fiscal desta venda está esperando a SEFAZ/);
    expect(aviso).toMatch(/cancele a nota/);
    expect(aviso).toMatch(/30 minutos/);
    expect(aviso).not.toContain("—");
  });

  it("nota autorizada, nota que não deu para conferir, Financeiro e estoque viram um aviso cada", () => {
    expect(avisosDoCancelamento({ notaAutorizada: true })[0]).toMatch(/^Esta venda tem nota fiscal emitida/);
    expect(avisosDoCancelamento({ notaAutorizada: null })[0]).toMatch(/^Não deu para conferir se esta venda tinha nota fiscal/);
    const todos = avisosDoCancelamento({
      notaAutorizada: null,
      pendencias: { financeiroNaoCancelado: true, estoqueNaoDevolvido: [{ nome: "Coxinha", quantidade: 2, unidade: "un" }, { produto_id: 9, quantidade: 0.5, unidade: "kg" }] },
    });
    expect(todos).toHaveLength(3);
    expect(todos[2]).toBe("Estes produtos não voltaram ao estoque: 2 un de Coxinha, 0,5 kg de produto 9. Dê entrada deles no Estoque, nessas quantidades e nas mesmas unidades.");
  });

  // Terceira revisão da rodada 205: depois do "Entendi" a venda cancelada some
  // de todas as telas, e só o nome não diz quanto dar de entrada. Cada produto
  // vem com a quantidade e a unidade do estoque, a fração com vírgula, e a
  // frase concorda com o tamanho da lista.
  it("estoque que não voltou: um produto só fica no singular, com a quantidade e a unidade", () => {
    const avisos = avisosDoCancelamento({
      notaAutorizada: false,
      pendencias: { estoqueNaoDevolvido: [{ produto_id: "4", nome: "Queijo", quantidade: 1.25, unidade: "kg" }] },
    });
    expect(avisos).toEqual(["Este produto não voltou ao estoque: 1,25 kg de Queijo. Dê entrada dele no Estoque, nessa quantidade e na mesma unidade."]);
  });

  // Quarta volta da rodada 205: "nessas quantidades" só quando todos têm
  // quantidade; com um sem quantidade a frase pede só a entrada.
  it("produto sem unidade conta em unidades, e sem quantidade aparece só pelo nome", () => {
    const avisos = avisosDoCancelamento({
      notaAutorizada: false,
      pendencias: { estoqueNaoDevolvido: [{ produto_id: "1", nome: "Coxinha", quantidade: 3 }, { produto_id: "2", nome: "Pastel" }] },
    });
    expect(avisos).toEqual(["Estes produtos não voltaram ao estoque: 3 un de Coxinha, Pastel. Dê entrada deles no Estoque."]);
  });

  // Ajuste da revisão da rodada 205: a venda que o banco já tinha cancelado (a
  // resposta se perdeu depois de gravar, ou outro aparelho cancelou antes) não
  // é falha. A janela diz isso e pede para conferir o estoque, que o app não
  // devolve de novo sozinho. Segunda revisão: o aviso diz QUAIS produtos,
  // porque depois do "Entendi" a venda cancelada some das telas, e sem os nomes
  // ninguém sabe o que conferir. Terceira revisão: com a quantidade e a
  // unidade de cada um, e a instrução do que fazer na tela de Estoque.
  it("venda que já estava cancelada: diz isso primeiro e pede para conferir o estoque, com a quantidade de cada produto", () => {
    const avisos = avisosDoCancelamento({
      error: { code: "ja_cancelada", message: "Esta venda já foi cancelada." },
      notaAutorizada: false,
      pendencias: {
        financeiroNaoCancelado: false,
        estoqueNaoDevolvido: [],
        estoqueAConferir: [{ produto_id: "1", nome: "Coxinha", quantidade: 2, unidade: "un" }, { produto_id: "2", nome: "Refrigerante", quantidade: 1, unidade: "un" }],
      },
    });
    expect(avisos).toEqual([
      "Esta venda já foi cancelada.",
      "Estes produtos podem não ter voltado ao estoque: 2 un de Coxinha, 1 un de Refrigerante. Conte cada um na prateleira e compare com o saldo no Estoque: se a contagem passar do saldo em cerca da quantidade da lista, dê entrada dela, na mesma unidade.",
    ]);
  });

  it("um produto só na conferência do estoque fica no singular, com a fração por vírgula", () => {
    const avisos = avisosDoCancelamento({
      error: { code: "ja_cancelada", message: "Esta venda já foi cancelada." },
      notaAutorizada: false,
      pendencias: { estoqueAConferir: [{ produto_id: "4", nome: "Queijo", quantidade: 0.45, unidade: "kg" }] },
    });
    expect(avisos[1]).toBe("Este produto pode não ter voltado ao estoque: 0,45 kg de Queijo. Conte o que tem na prateleira e compare com o saldo no Estoque: se a contagem passar do saldo em cerca dessa quantidade, dê entrada dela, na mesma unidade.");
  });

  it("produto sem nome na conferência do estoque aparece pelo código, como no estoque que não voltou", () => {
    const avisos = avisosDoCancelamento({
      error: { code: "ja_cancelada", message: "Esta venda já foi cancelada." },
      notaAutorizada: false,
      pendencias: { estoqueAConferir: [{ produto_id: 9, nome: null, quantidade: 1, unidade: "un" }] },
    });
    expect(avisos[1]).toBe("Este produto pode não ter voltado ao estoque: 1 un de produto 9. Conte o que tem na prateleira e compare com o saldo no Estoque: se a contagem passar do saldo em cerca dessa quantidade, dê entrada dela, na mesma unidade.");
  });

  it("venda já cancelada sem produto de estoque: não pede para conferir nada", () => {
    const avisos = avisosDoCancelamento({
      error: { code: "ja_cancelada", message: "Esta venda já foi cancelada." },
      notaAutorizada: false,
      pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [], estoqueAConferir: [] },
    });
    expect(avisos).toEqual(["Esta venda já foi cancelada."]);
  });

  it("venda que já estava cancelada com nota emitida: avisa da nota também", () => {
    const avisos = avisosDoCancelamento({
      error: { code: "ja_cancelada", message: "Esta venda já foi cancelada." },
      notaAutorizada: true,
      pendencias: { estoqueAConferir: [{ produto_id: "1", nome: "Coxinha", quantidade: 1, unidade: "un" }] },
    });
    expect(avisos).toHaveLength(3);
    expect(avisos[0]).toBe("Esta venda já foi cancelada.");
    expect(avisos[1]).toMatch(/^Esta venda tem nota fiscal emitida/);
    expect(avisos[2]).toMatch(/Coxinha/);
  });

  // Quarta volta da rodada 205: o cargo Caixa não abre o Estoque, e quem mais
  // cancela venda é o caixa. Sem acesso ao Estoque, a frase pede para anotar e
  // avisar o gerente, em vez de mandar fazer algo que a tela não deixa.
  it("sem acesso ao Estoque, o estoque que não voltou pede para anotar e avisar o gerente", () => {
    const um = avisosDoCancelamento(
      { notaAutorizada: false, pendencias: { estoqueNaoDevolvido: [{ produto_id: "4", nome: "Queijo", quantidade: 1.25, unidade: "kg" }] } },
      { podeAbrirEstoque: false },
    );
    expect(um).toEqual(["Este produto não voltou ao estoque: 1,25 kg de Queijo. Anote e peça ao gerente para dar entrada dele no Estoque, nessa quantidade e na mesma unidade."]);
    const varios = avisosDoCancelamento(
      { notaAutorizada: false, pendencias: { estoqueNaoDevolvido: [{ produto_id: "1", nome: "Coxinha", quantidade: 2, unidade: "un" }, { produto_id: "2", nome: "Pastel" }] } },
      { podeAbrirEstoque: false },
    );
    expect(varios).toEqual(["Estes produtos não voltaram ao estoque: 2 un de Coxinha, Pastel. Anote e peça ao gerente para dar entrada deles no Estoque."]);
  });

  it("sem acesso ao Estoque, a venda já cancelada pede para anotar e o gerente conferir", () => {
    const avisos = avisosDoCancelamento(
      {
        error: { code: "ja_cancelada", message: "Esta venda já foi cancelada." },
        notaAutorizada: false,
        pendencias: { estoqueAConferir: [{ produto_id: "1", nome: "Coxinha", quantidade: 2, unidade: "un" }, { produto_id: "2", nome: "Refrigerante", quantidade: 1, unidade: "un" }] },
      },
      { podeAbrirEstoque: false },
    );
    expect(avisos).toEqual([
      "Esta venda já foi cancelada.",
      "Estes produtos podem não ter voltado ao estoque: 2 un de Coxinha, 1 un de Refrigerante. Anote e mostre ao gerente: ele conta cada um na prateleira e, se a contagem passar do saldo no Estoque em cerca da quantidade da lista, dá entrada dela, na mesma unidade.",
    ]);
    const um = avisosDoCancelamento(
      { error: { code: "ja_cancelada" }, notaAutorizada: false, pendencias: { estoqueAConferir: [{ produto_id: "4", nome: "Queijo", quantidade: 0.45, unidade: "kg" }] } },
      { podeAbrirEstoque: false },
    );
    expect(um[1]).toBe("Este produto pode não ter voltado ao estoque: 0,45 kg de Queijo. Anote e mostre ao gerente: ele conta o que tem na prateleira e, se a contagem passar do saldo no Estoque em cerca dessa quantidade, dá entrada dela, na mesma unidade.");
  });

  it("produto com quantidade zero não entra na frase do estoque", () => {
    const avisos = avisosDoCancelamento({
      notaAutorizada: false,
      pendencias: { estoqueNaoDevolvido: [{ produto_id: "1", nome: "Vodka", quantidade: 0, unidade: "ml" }] },
    });
    expect(avisos).toEqual([]);
  });

  // Revisão final da rodada 205: produto a peso ou em dose quase nunca bate
  // certinho com o saldo; a frase manda comparar a diferença com a quantidade,
  // e sem quantidade manda dar entrada da diferença.
  it("venda já cancelada com produto sem quantidade: dá entrada da diferença", () => {
    const avisos = avisosDoCancelamento({
      error: { code: "ja_cancelada" }, notaAutorizada: false,
      pendencias: { estoqueAConferir: [{ produto_id: "2", nome: "Pastel" }] },
    });
    expect(avisos[1]).toBe("Este produto pode não ter voltado ao estoque: Pastel. Conte o que tem na prateleira e compare com o saldo no Estoque: se a contagem passar do saldo, dê entrada da diferença.");
    const caixa = avisosDoCancelamento({
      error: { code: "ja_cancelada" }, notaAutorizada: false,
      pendencias: { estoqueAConferir: [{ produto_id: "2", nome: "Pastel" }, { produto_id: "1", nome: "Coxinha", quantidade: 1, unidade: "un" }] },
    }, { podeAbrirEstoque: false });
    expect(caixa[1]).toBe("Estes produtos podem não ter voltado ao estoque: Pastel, 1 un de Coxinha. Anote e mostre ao gerente: ele conta cada um na prateleira e, se a contagem passar do saldo no Estoque, dá entrada da diferença.");
  });

  // Revisão final: sem o Estoque no plano ninguém abre a tela, nem o gerente.
  // O aviso do estoque não aparece, em vez de mandar a uma tela fechada.
  it("sem o Estoque no plano, nenhum aviso do estoque", () => {
    const avisos = avisosDoCancelamento({
      error: { code: "ja_cancelada" }, notaAutorizada: false,
      pendencias: {
        estoqueNaoDevolvido: [{ produto_id: "1", nome: "Coxinha", quantidade: 2, unidade: "un" }],
        estoqueAConferir: [{ produto_id: "1", nome: "Coxinha", quantidade: 2, unidade: "un" }],
      },
    }, { podeAbrirEstoque: false, estoqueNoPlano: false });
    expect(avisos).toEqual(["Esta venda já foi cancelada."]);
  });

  it("a lista do estoque para a atividade é a mesma do aviso, e vazia sem produto", () => {
    expect(listaDoEstoque([{ produto_id: "1", nome: "Coxinha", quantidade: 2, unidade: "un" }, { produto_id: "4", nome: "Queijo", quantidade: 0.45, unidade: "kg" }]))
      .toBe("2 un de Coxinha, 0,45 kg de Queijo");
    expect(listaDoEstoque([])).toBe("");
    expect(listaDoEstoque(undefined)).toBe("");
  });

  it("outra recusa não vira aviso da janela de venda cancelada", () => {
    expect(avisosDoCancelamento({ error: { code: "42501", message: "Seu usuário não pode cancelar vendas." } })).toEqual([]);
  });
});
