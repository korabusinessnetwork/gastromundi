// Ajuste da revisão da rodada 333 (B-01): a planilha de estoque da função de
// servidor importar-dados grava em lotes de um upsert só, e o upsert de várias
// linhas trava o estoque na ordem em que elas vêm. Na ordem da planilha, a
// importação e a devolução do cancelamento (que trava na ordem do produto)
// caíam em impasse. A ordem do produto sai daqui, testada, e a função de
// servidor monta os lotes com ela.
import { describe, it, expect } from "vitest";
import { emOrdemDoProduto, planejarImportacaoEstoque } from "./plano.js";

describe("emOrdemDoProduto (a ordem em que a planilha de estoque grava)", () => {
  it("põe as linhas na ordem do produto, a mesma da devolução do cancelamento", () => {
    const definir = [
      { produto_id: 30, nome: "Molho", quantidade: 5, minimo: 1 },
      { produto_id: 4, nome: "Coca", quantidade: 2, minimo: 1 },
      { produto_id: 12, nome: "Batata", quantidade: 8, minimo: 1 },
    ];
    expect(emOrdemDoProduto(definir).map((d) => d.produto_id)).toEqual([4, 12, 30]);
  });

  it("compara o número do produto, não o texto: o 9 vem antes do 10", () => {
    const definir = [
      { produto_id: "10", quantidade: 1 },
      { produto_id: "9", quantidade: 1 },
      { produto_id: 100, quantidade: 1 },
      { produto_id: 11, quantidade: 1 },
    ];
    expect(emOrdemDoProduto(definir).map((d) => String(d.produto_id))).toEqual(["9", "10", "11", "100"]);
  });

  it("o mesmo produto em duas linhas fica na ordem da planilha", () => {
    const definir = [
      { produto_id: 7, quantidade: 1 },
      { produto_id: 3, quantidade: 1 },
      { produto_id: 7, quantidade: 2 },
    ];
    expect(emOrdemDoProduto(definir).map((d) => [d.produto_id, d.quantidade])).toEqual([[3, 1], [7, 1], [7, 2]]);
  });

  it("não mexe na lista do plano, que é a que a tela mostra na ordem da planilha", () => {
    const definir = [{ produto_id: 2, quantidade: 1 }, { produto_id: 1, quantidade: 1 }];
    const copia = JSON.parse(JSON.stringify(definir));
    emOrdemDoProduto(definir);
    expect(definir).toEqual(copia);
  });

  it("lista vazia ou ausente vira lista vazia", () => {
    expect(emOrdemDoProduto([])).toEqual([]);
    expect(emOrdemDoProduto(undefined)).toEqual([]);
  });

  it("vale para o plano montado da planilha: os lotes saem na ordem do produto", () => {
    const plano = planejarImportacaoEstoque(
      [
        { linha: 2, produto: "Molho", quantidade: 5, minimo: 1 },
        { linha: 3, produto: "Coca", quantidade: 2, minimo: 1 },
      ],
      [{ id: 20202, name: "Molho" }, { id: 20201, name: "Coca" }],
      [],
    );
    expect(plano.definir.map((d) => d.produto_id)).toEqual([20202, 20201]);
    expect(emOrdemDoProduto(plano.definir).map((d) => d.produto_id)).toEqual([20201, 20202]);
  });
});
