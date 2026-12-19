import { describe, it, expect } from "vitest";
import { lerQuantidade, quantidadeParaGravar } from "./saldoDoSubproduto";

// Rodada 214 (TD048 item 1): a quantidade em estoque do subproduto só vai ao
// banco quando muda, porque mudar o saldo pede a senha de um gerente ou admin.
describe("lerQuantidade", () => {
  it("aceita vírgula e trata o campo vazio como zero, como a janela sempre fez", () => {
    expect(lerQuantidade("2,5")).toBe(2.5);
    expect(lerQuantidade("")).toBe(0);
    expect(lerQuantidade(undefined)).toBe(0);
    expect(lerQuantidade("abc")).toBeNaN();
  });
});

describe("quantidadeParaGravar", () => {
  it("sem controlar estoque, não manda quantidade", () => {
    expect(quantidadeParaGravar({ controlaEstoque: false, texto: "10", deAntes: 6 })).toBeNull();
  });

  it("a quantidade que não mudou não vai (salvar o nome não pede senha)", () => {
    expect(quantidadeParaGravar({ controlaEstoque: true, texto: "6", deAntes: 6 })).toBeNull();
    expect(quantidadeParaGravar({ controlaEstoque: true, texto: "6,0", deAntes: 6 })).toBeNull();
  });

  it("o subproduto novo com zero ou vazio não manda quantidade", () => {
    expect(quantidadeParaGravar({ controlaEstoque: true, texto: "", deAntes: 0 })).toBeNull();
    expect(quantidadeParaGravar({ controlaEstoque: true, texto: "0", deAntes: 0 })).toBeNull();
  });

  it("a quantidade que mudou vai com o número novo, zerar inclusive", () => {
    expect(quantidadeParaGravar({ controlaEstoque: true, texto: "10", deAntes: 6 })).toBe(10);
    expect(quantidadeParaGravar({ controlaEstoque: true, texto: "0", deAntes: 6 })).toBe(0);
  });

  it("o número inválido vai como está, para a validação da janela recusar", () => {
    expect(quantidadeParaGravar({ controlaEstoque: true, texto: "abc", deAntes: 6 })).toBeNaN();
  });
});
