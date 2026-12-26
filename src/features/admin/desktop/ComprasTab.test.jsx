// @vitest-environment jsdom
//
// Rodada 330 (TD096): o valor de cada item da compra era o campo de número do
// navegador, que com a interface em inglês descartava a vírgula ("8,50" virava
// 850, e o total da compra saía cem vezes maior).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

import ComprasTab from "./ComprasTab";

let onSave;
beforeEach(() => {
  onSave = vi.fn(() => Promise.resolve({ error: null }));
});

function abrirComUmItem() {
  render(<ComprasTab compras={[]} semLeitura={false} fornecedores={[]} onSave={onSave} onDelete={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: /Registrar Compra/ }));
  fireEvent.change(screen.getByPlaceholderText("Nome do fornecedor"), { target: { value: "Atacadão" } });
  fireEvent.click(screen.getByRole("button", { name: /Adicionar item/ }));
  fireEvent.change(screen.getByPlaceholderText("Produto / insumo"), { target: { value: "Farinha" } });
  fireEvent.change(screen.getByPlaceholderText("Qtd"), { target: { value: "2" } });
}

describe("ComprasTab, valor do item com vírgula (rodada 330)", () => {
  it("\"8,50\" por unidade: o total é R$ 17,00 e o item fica gravado a 8,50", async () => {
    abrirComUmItem();
    fireEvent.change(screen.getByPlaceholderText("R$/un"), { target: { value: "8,50" } });
    expect(document.querySelector(".compras-tab__total-valor")).toHaveTextContent("17,00");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Salvar$/ })); });
    expect(onSave).toHaveBeenCalledTimes(1);
    const [, { depois }] = onSave.mock.calls[0];
    expect(depois.total).toBe(17);
    expect(depois.itens[0]).toMatchObject({ nome: "Farinha", qtd: "2", valorUnit: "8.5" });
  });

  it("valor que não é valor não grava a compra e diz por quê junto do campo", async () => {
    abrirComUmItem();
    fireEvent.change(screen.getByPlaceholderText("R$/un"), { target: { value: "8,5o" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números, com vírgula nos centavos. Exemplo: 8,50");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Salvar$/ })); });
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText("Confira o valor de um dos itens: o aviso está junto do campo.")).toBeInTheDocument();
  });
});
