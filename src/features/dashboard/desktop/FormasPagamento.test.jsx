// @vitest-environment jsdom
//
// Rodada 310 (TD078): o banco devolve as formas de pagamento do maior total para o
// menor e, com o mesmo total, pelo id da forma (migration 20270428). O Painel
// ordena de novo pelo total, e a ordenação do JavaScript é estável: com o mesmo
// total, fica a ordem do banco.
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import FormasPagamento from "./FormasPagamento";

const nomes = (container) => [...container.querySelectorAll(".formas-pagamento__nome")].map((e) => e.textContent);

describe("FormasPagamento, a ordem dos empatados é a do banco", () => {
  it("o maior total primeiro, e os de total igual na ordem em que o banco mandou", () => {
    const { container } = render(
      <FormasPagamento porMetodo={[
        { metodo: "dinheiro", total: 105 }, { metodo: "credito", total: 100 }, { metodo: "debito", total: 100 }, { metodo: "pix", total: 100 },
      ]} />,
    );
    expect(nomes(container)).toEqual(["Dinheiro", "Crédito", "Débito", "Pix"]);
  });

  it("não impõe ordem própria aos empatados: a lista em outra ordem sai na outra ordem", () => {
    const { container } = render(
      <FormasPagamento porMetodo={[
        { metodo: "pix", total: 100 }, { metodo: "debito", total: 100 }, { metodo: "credito", total: 100 }, { metodo: "dinheiro", total: 105 },
      ]} />,
    );
    expect(nomes(container)).toEqual(["Dinheiro", "Pix", "Débito", "Crédito"]);
  });
});
