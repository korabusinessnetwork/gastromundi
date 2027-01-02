// @vitest-environment jsdom
//
// Rodada 310 (TD078): o banco devolve os mais vendidos já desempatados (receita,
// quantidade, nome e código do produto, migration 20270428). O Painel mostra os
// cinco primeiros dessa lista, na ordem dela, sem ordenar de novo.
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import MaisVendidos from "./MaisVendidos";

const nomes = (container) => [...container.querySelectorAll(".mais-vendidos__nome")].map((e) => e.textContent);
const produto = (produto_id, nome, unidades, receita) => ({ produto_id, nome, unidades, receita });

// Como o banco manda: Suco na frente, e cinco empatados em R$ 60,00 já na ordem do desempate.
const DO_BANCO = [
  produto(5, "Suco", 10, 100),
  produto(4, "Batata", 6, 60),
  produto(2, "Coxinha", 6, 60),
  produto(3, "Coxinha", 6, 60),
  produto(null, "Coxinha", 6, 60),
  produto(1, "Abacaxi", 3, 60),
  produto(6, "Pastel", 1, 5),
];

describe("MaisVendidos, a ordem é a do banco", () => {
  it("mostra os cinco primeiros da lista, na ordem dela, mesmo com receitas iguais", () => {
    const { container } = render(<MaisVendidos produtos={DO_BANCO} />);
    expect(nomes(container)).toEqual(["Suco", "Batata", "Coxinha", "Coxinha", "Coxinha"]);
    expect([...container.querySelectorAll(".mais-vendidos__qtd")].map((e) => e.textContent)).toEqual(["10 un", "6 un", "6 un", "6 un", "6 un"]);
  });

  it("não impõe ordem própria aos empatados: a lista em outra ordem sai na outra ordem", () => {
    const outra = [DO_BANCO[0], DO_BANCO[5], DO_BANCO[1], DO_BANCO[2], DO_BANCO[3]];
    const { container } = render(<MaisVendidos produtos={outra} />);
    expect(nomes(container)).toEqual(["Suco", "Abacaxi", "Batata", "Coxinha", "Coxinha"]);
  });

  // As listas falsas abaixo fogem de propósito da ordem que o banco mandaria (por
  // exemplo, "Bolo novo" antes de "Suco" com a mesma receita): se a tela reordenasse,
  // o teste pegaria. Integração da rodada 310, menor da revisão.
  it("trocando de período, com o mesmo produto em dois nomes, a tela segue a lista nova sem repetir nem sobrar linha", () => {
    const { container, rerender } = render(<MaisVendidos produtos={[produto(7, "Bolo velho", 2, 40), produto(7, "Bolo novo", 2, 40), produto(1, "Suco", 1, 10)]} />);
    expect(nomes(container)).toEqual(["Bolo velho", "Bolo novo", "Suco"]);
    rerender(<MaisVendidos produtos={[produto(7, "Bolo novo", 3, 60), produto(1, "Suco", 6, 60), produto(7, "Bolo velho", 1, 20)]} />);
    expect(nomes(container)).toEqual(["Bolo novo", "Suco", "Bolo velho"]);
  });
});
