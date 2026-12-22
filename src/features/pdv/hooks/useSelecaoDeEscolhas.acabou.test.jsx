// @vitest-environment jsdom
//
// Ajuste 1 da rodada 231: o aviso da cozinha chega na hora, com a janela de
// escolhas aberta. A opção saía da lista e continuava contando na seleção: a
// obrigatória parecia feita, e o item ia para o pedido sem sabor e a R$ 0,00.
// O computador e o celular usam o mesmo gancho, então os mesmos testes rodam
// nas duas telas.
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import SeletorEscolhas from "@/features/pdv/desktop/SeletorEscolhas";
import EscolhasSheet from "@/pages/mobile/sheets/escolhas/EscolhasSheet";

const AVISO = { id: "a1", acabou_por: "Bea", acabou_em: "2026-12-22T22:40:00Z", volta_em: null };
const CALABRESA = { id: 21, name: "Calabresa", price: 60, category: "Sabores", active: true };
const FRANGO = { id: 22, name: "Frango", price: 40, category: "Sabores", active: true };
const PORTUGUESA = { id: 23, name: "Portuguesa", price: 50, category: "Sabores", active: true };
const TODOS = [CALABRESA, FRANGO, PORTUGUESA];
const acabou = (...ids) => TODOS.map((p) => (ids.includes(p.id) ? { ...p, acabou: AVISO } : p));

const SABOR = {
  id: "g-sabor", nome: "Sabor", minimo: 1, maximo: 1, origem: "lista", regraPreco: "maior",
  itens: TODOS.map((p) => ({ produtoId: p.id, preco: 0 })),
};
const DOIS_SABORES = { ...SABOR, minimo: 2, maximo: 2 };

describe.each([
  ["computador", SeletorEscolhas, "onClose", "seletor-escolhas"],
  ["celular", EscolhasSheet, "onFechar", "escolhas-sheet"],
])("janela de escolhas do %s, com a opção acabando enquanto ela está aberta", (_onde, Janela, aoFechar, bloco) => {
  function abrir(grupo) {
    const onConfirmar = vi.fn();
    const tela = (products) => (
      <Janela titulo="Pizza grande" precoBase={0} grupos={grupo} products={products} onConfirmar={onConfirmar} {...{ [aoFechar]: vi.fn() }} />
    );
    const { rerender } = render(tela(TODOS));
    return { onConfirmar, chegarCatalogo: (products) => rerender(tela(products)) };
  }
  const opcao = (nome) => screen.getByRole("button", { name: new RegExp(`^(Somar um )?${nome}`) });
  const confirmar = () => screen.getByRole("button", { name: /Adicionar ao pedido|Faça as escolhas obrigatórias/ });
  const total = () => document.querySelector(`.${bloco}__total-valor`).textContent;
  const rodape = () => document.querySelector(`.${bloco}__rodape`);

  it("a obrigatória volta a faltar: o botão trava, a janela diz o que acabou, e a troca libera com o preço certo", () => {
    const { onConfirmar, chegarCatalogo } = abrir([SABOR]);
    fireEvent.click(opcao("Calabresa"));
    expect(confirmar()).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    chegarCatalogo(acabou(CALABRESA.id));
    expect(screen.getByRole("alert")).toHaveTextContent("Calabresa acabou e saiu das escolhas.");
    expect(confirmar()).toBeDisabled();
    expect(confirmar()).toHaveTextContent("Faça as escolhas obrigatórias");
    fireEvent.click(confirmar());
    expect(onConfirmar).not.toHaveBeenCalled();

    fireEvent.click(opcao("Frango"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(total()).toMatch(/40,00/);
    fireEvent.click(confirmar());
    expect(onConfirmar.mock.calls).toEqual([[[
      { produtoId: FRANGO.id, nome: "Frango", qtd: 1, preco: 40, grupoId: "g-sabor", regra: "maior" },
    ]]]);
  });

  it("a que acabou libera a vaga dela no grupo cheio, e o que já estava escolhido fica", () => {
    const { onConfirmar, chegarCatalogo } = abrir([DOIS_SABORES]);
    fireEvent.click(opcao("Calabresa"));
    fireEvent.click(opcao("Frango"));
    expect(opcao("Portuguesa")).toBeDisabled();

    chegarCatalogo(acabou(CALABRESA.id));
    expect(confirmar()).toBeDisabled();
    expect(opcao("Portuguesa")).toBeEnabled();
    fireEvent.click(opcao("Portuguesa"));
    fireEvent.click(confirmar());
    expect(onConfirmar.mock.calls[0][0].map((e) => [e.nome, e.qtd])).toEqual([["Frango", 1], ["Portuguesa", 1]]);
  });

  it("as duas acabando de uma vez, a janela diz as duas", () => {
    const { chegarCatalogo } = abrir([DOIS_SABORES]);
    fireEvent.click(opcao("Calabresa"));
    fireEvent.click(opcao("Frango"));
    chegarCatalogo(acabou(CALABRESA.id, FRANGO.id));
    expect(screen.getByRole("alert")).toHaveTextContent("Calabresa acabou e saiu das escolhas. Frango acabou e saiu das escolhas.");
  });

  it("no grupo opcional o item segue sem a opção que acabou, com o aviso na tela e o total sem ela", () => {
    const { onConfirmar, chegarCatalogo } = abrir([{ ...SABOR, nome: "Extras", minimo: 0, maximo: 0, regraPreco: "soma", itens: [{ produtoId: 21, preco: 5 }, { produtoId: 22, preco: 3 }] }]);
    fireEvent.click(opcao("Calabresa"));
    fireEvent.click(opcao("Frango"));
    chegarCatalogo(acabou(CALABRESA.id));
    expect(screen.getByRole("alert")).toHaveTextContent("Calabresa acabou e saiu das escolhas.");
    // O botão segue liberado, então quem está olhando para ele também lê.
    expect(rodape()).toHaveTextContent("Calabresa acabou e saiu das escolhas.");
    expect(total()).toMatch(/3,00/);
    fireEvent.click(confirmar());
    expect(onConfirmar.mock.calls[0][0].map((e) => e.nome)).toEqual(["Frango"]);
  });

  it("se a cozinha avisa que voltou antes da troca, a escolha volta e o aviso some", () => {
    const { chegarCatalogo } = abrir([SABOR]);
    fireEvent.click(opcao("Calabresa"));
    chegarCatalogo(acabou(CALABRESA.id));
    chegarCatalogo(TODOS);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(rodape()).not.toHaveTextContent(/saiu das escolhas/);
    expect(confirmar()).toBeEnabled();
    expect(total()).toMatch(/60,00/);
  });

  // Só no grupo de categoria: no de lista, a opção com o produto desligado pelo
  // dono continua oferecida no caixa e no celular, como antes da rodada 231.
  it("no grupo de categoria, vale igual para a opção que o dono desligou ou tirou do cadastro com a janela aberta", () => {
    const daCategoria = { ...SABOR, origem: "categoria", categoria: "Sabores", itens: [] };
    const { chegarCatalogo } = abrir([daCategoria]);
    fireEvent.click(opcao("Calabresa"));
    chegarCatalogo([{ ...CALABRESA, active: false }, FRANGO]);
    expect(confirmar()).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Calabresa não está mais à venda e saiu das escolhas.");
    chegarCatalogo([FRANGO]);
    expect(confirmar()).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Uma opção não está mais à venda e saiu das escolhas.");
  });
});
