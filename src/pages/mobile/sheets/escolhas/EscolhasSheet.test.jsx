// @vitest-environment jsdom
//
// Rodada 195 (varredura de 2026-12-17, C8): a folha onde o garçom faz as
// escolhas de um produto (sabor, ponto, tamanho) no celular. Ela usa a mesma
// seleção e a mesma conta do seletor do computador; aqui fica provado que a
// obrigatória trava o confirmar e que o total inclui as escolhas.
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import EscolhasSheet from "./EscolhasSheet";

const PRODUTOS = [
  { id: 11, name: "Coca", price: 6, category: "Opções" },
  { id: 12, name: "Fanta", price: 6, category: "Opções" },
  { id: 21, name: "Calabresa", price: 40, category: "Sabores" },
  { id: 22, name: "Portuguesa", price: 60, category: "Sabores" },
  { id: 31, name: "Cheddar", price: 0, category: "Adicionais" },
];

const SABOR_REFRI = {
  id: "g-refri", nome: "Qual refrigerante?", minimo: 1, maximo: 1, origem: "lista", regraPreco: "soma",
  itens: [{ produtoId: 11, preco: 2 }, { produtoId: 12, preco: 0 }],
};

function montar({ grupos = [SABOR_REFRI], precoBase = 6, onConfirmar = vi.fn(), onFechar = vi.fn() } = {}) {
  render(
    <EscolhasSheet
      titulo="Refrigerante"
      precoBase={precoBase}
      grupos={grupos}
      products={PRODUTOS}
      onConfirmar={onConfirmar}
      onFechar={onFechar}
    />,
  );
  return { onConfirmar, onFechar };
}

const confirmar = () => screen.getByRole("button", { name: /Adicionar ao pedido|Faça as escolhas obrigatórias/ });
// Mesma forma do teste do seletor do computador: o total pela classe.
const total = () => document.querySelector(".escolhas-sheet__total-valor").textContent;

describe("EscolhasSheet, escolhas do produto no celular", () => {
  it("abre como janela com o nome do produto e as opções do grupo", () => {
    montar();
    expect(screen.getByRole("dialog", { name: "Refrigerante" })).toBeInTheDocument();
    expect(screen.getByText("Qual refrigerante?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Coca/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Fanta/ })).toBeInTheDocument();
  });

  it("a escolha obrigatória trava o confirmar até ser feita", () => {
    const { onConfirmar } = montar();
    expect(confirmar()).toBeDisabled();
    expect(confirmar()).toHaveTextContent("Faça as escolhas obrigatórias");
    fireEvent.click(confirmar());
    expect(onConfirmar).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Coca/ }));
    expect(confirmar()).toBeEnabled();
    expect(confirmar()).toHaveTextContent("Adicionar ao pedido");
  });

  it("confirmar devolve as escolhas no formato do carrinho, com grupo e regra", () => {
    const { onConfirmar } = montar();
    fireEvent.click(screen.getByRole("button", { name: /Coca/ }));
    fireEvent.click(confirmar());
    expect(onConfirmar).toHaveBeenCalledWith([
      { produtoId: 11, nome: "Coca", qtd: 1, preco: 2, grupoId: "g-refri", regra: "soma" },
    ]);
  });

  it("o total inclui o acréscimo da escolha", () => {
    montar();
    expect(total()).toMatch(/6,00/);
    fireEvent.click(screen.getByRole("button", { name: /Coca/ }));
    expect(total()).toMatch(/8,00/);
  });

  it("grupo que cobra a mais cara não soma os sabores", () => {
    const SABORES = {
      id: "g-sabor", nome: "Sabores", minimo: 1, maximo: 2, origem: "lista", regraPreco: "maior",
      itens: [{ produtoId: 21, preco: 0 }, { produtoId: 22, preco: 0 }],
    };
    montar({ grupos: [SABORES], precoBase: 0 });
    fireEvent.click(screen.getByRole("button", { name: /Calabresa/ }));
    fireEvent.click(screen.getByRole("button", { name: /Portuguesa/ }));
    expect(total()).toMatch(/60,00/);
    expect(screen.getByText(/Cobrar a mais cara/)).toBeInTheDocument();
  });

  it("grupo que aceita mais de uma unidade deixa repetir e tirar", () => {
    const ADICIONAIS = {
      id: "g-add", nome: "Adicionais", minimo: 0, maximo: 3, origem: "lista", regraPreco: "soma",
      itens: [{ produtoId: 31, preco: 3 }],
    };
    const { onConfirmar } = montar({ grupos: [ADICIONAIS], precoBase: 20 });
    // Opcional: dá para confirmar sem escolher nada.
    expect(confirmar()).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Somar um Cheddar" }));
    fireEvent.click(screen.getByRole("button", { name: "Somar um Cheddar" }));
    expect(total()).toMatch(/26,00/);
    fireEvent.click(screen.getByRole("button", { name: "Tirar um Cheddar" }));
    expect(total()).toMatch(/23,00/);
    fireEvent.click(confirmar());
    expect(onConfirmar.mock.calls[0][0]).toEqual([
      { produtoId: 31, nome: "Cheddar", qtd: 1, preco: 3, grupoId: "g-add", regra: "soma" },
    ]);
  });

  it("fechar não confirma nada", () => {
    const { onConfirmar, onFechar } = montar();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(onFechar).toHaveBeenCalledTimes(1);
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  // Rodada 350: a mesma folha monta de novo o item travado, e diz o que vai acontecer com ele.
  describe("no lugar de um item do pedido", () => {
    const trocar = (props = {}) => {
      const onConfirmar = vi.fn();
      const tela = (extra = {}) => (
        <EscolhasSheet titulo="Refrigerante" precoBase={6} grupos={[SABOR_REFRI]} products={PRODUTOS} onConfirmar={onConfirmar} onFechar={() => {}}
          nota="Entra no lugar de 2× Refrigerante (Coca)." qtd={2} textoConfirmar="Trocar no pedido" {...props} {...extra} />
      );
      const { rerender } = render(tela());
      return { onConfirmar, com: (extra) => rerender(tela(extra)) };
    };

    it("diz o que sai, o total é o da quantidade dele, e o botão diz que troca", () => {
      const { onConfirmar } = trocar();
      expect(screen.getByText("Entra no lugar de 2× Refrigerante (Coca).")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /Coca/ }));
      expect(screen.getByText("Total de 2")).toBeInTheDocument();
      expect(total()).toMatch(/16,00/);
      fireEvent.click(screen.getByRole("button", { name: "Trocar no pedido" }));
      expect(onConfirmar).toHaveBeenCalledTimes(1);
    });

    it("com um impedimento, ela o diz e não deixa confirmar; sem ele, deixa, com o que já estava escolhido", () => {
      const { onConfirmar, com } = trocar();
      fireEvent.click(screen.getByRole("button", { name: /Fanta/ }));
      com({ impedimento: "Refrigerante acabou." });
      expect(screen.getByRole("alert")).toHaveTextContent("Refrigerante acabou.");
      expect(screen.getByRole("button", { name: "Trocar no pedido" })).toBeDisabled();
      com({ impedimento: "" });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Trocar no pedido" }));
      expect(onConfirmar).toHaveBeenCalledTimes(1);
    });
  });
});
