// @vitest-environment jsdom
// Rodada 233: escolher um ingrediente do estoque já traz o custo da última compra.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import "@/lib/supabase";
import FichasTecnicasTab from "./FichasTecnicasTab";

const PIZZA = { id: 10, name: "Pizza Margherita", category: "Pizzas", unidade_estoque: "un" };
const QUEIJO = { id: 1, name: "Queijo Mussarela", category: "Insumo", unidade_estoque: "kg", unidade_consumo: "g", fator_consumo_estoque: 0.001 };
const PRESUNTO = { id: 2, name: "Presunto", category: "Insumo", unidade_estoque: "kg", unidade_consumo: "fatia", fator_consumo_estoque: 1 };

const compra = (id, extra = {}) => ({
  product_id: id, nota_fiscal_id: "nf1", quantidade: 10, preco_unitario: 42,
  data_entrada: "2026-12-12", created_at: "2026-12-12T15:00:00Z", ...extra,
});

let onSave;
const montar = () => render(
  <FichasTecnicasTab fichas={[]} products={[PIZZA, QUEIJO, PRESUNTO]} estoque={{}} onSave={onSave} onDelete={vi.fn()} />,
);
const responderCompras = (entradas) => mockSupabase.current.setTableHandler("products", () => ({ data: [{ id: 0, estoque_entradas: entradas }], error: null }));

/** Abre a ficha nova da pizza e escolhe o ingrediente na lista do estoque. */
async function escolher(nome) {
  montar();
  fireEvent.click(screen.getByRole("button", { name: /nova ficha/i }));
  fireEvent.focus(screen.getAllByPlaceholderText("Buscar produto...")[0]);
  fireEvent.mouseDown(screen.getAllByRole("button", { name: /Pizza Margherita/ })[0]);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: new RegExp(nome) })); });
}
const campoCusto = () => screen.getByPlaceholderText("0,00");
const campoUnidade = () => screen.getByPlaceholderText("un");

beforeEach(() => {
  mockSupabase.current.reset();
  onSave = vi.fn(() => Promise.resolve({ error: null }));
});

describe("FichasTecnicasTab, custo da última compra", () => {
  it("o custo já vem na unidade da ficha, com o preço e a data da compra à vista", async () => {
    responderCompras([compra(1), compra(1, { nota_fiscal_id: "nf0", preco_unitario: 38, data_entrada: "2026-11-02" })]);
    await escolher("Queijo Mussarela");
    await waitFor(() => expect(campoCusto()).toHaveValue(0.042));
    expect(screen.getByText(/última compra em 12\/12\/2026: R\$ 42,00 por kg/i)).toBeInTheDocument();
  });

  it("o custo continua editável, e o digitado é o que fica gravado, sem campo novo na ficha", async () => {
    responderCompras([compra(1)]);
    await escolher("Queijo Mussarela");
    await waitFor(() => expect(campoCusto()).toHaveValue(0.042));
    fireEvent.change(campoCusto(), { target: { value: "0.05" } });
    // Mudar a unidade não pode trocar o que a pessoa digitou.
    fireEvent.change(campoUnidade(), { target: { value: "kg" } });
    expect(campoCusto()).toHaveValue(0.05);

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^salvar$/i })); });
    const [, lista] = onSave.mock.calls[0];
    expect(lista[0].ingredientes).toEqual([{ produtoId: 1, nome: "Queijo Mussarela", qtd: "", unidade: "kg", custoUnit: "0.05" }]);
  });

  it("mudar a unidade recalcula o custo que o sistema preencheu, e esvazia quando não converte", async () => {
    responderCompras([compra(1)]);
    await escolher("Queijo Mussarela");
    await waitFor(() => expect(campoCusto()).toHaveValue(0.042));
    fireEvent.change(campoUnidade(), { target: { value: "fatia" } });
    expect(campoCusto()).toHaveValue(null);
    fireEvent.change(campoUnidade(), { target: { value: "kg" } });
    expect(campoCusto()).toHaveValue(42);
  });

  it("unidade que não converte com certeza deixa o custo vazio e pede para digitar", async () => {
    responderCompras([compra(2)]);
    await escolher("Presunto");
    expect(await screen.findByText(/última compra em 12\/12\/2026: R\$ 42,00 por kg.*digite o custo de 1 fatia/i)).toBeInTheDocument();
    expect(campoCusto()).toHaveValue(null);
  });

  it("produto que nunca foi comprado por nota fica como antes, sem recado", async () => {
    responderCompras([]);
    await escolher("Queijo Mussarela");
    expect(campoCusto()).toHaveValue(null);
    expect(screen.queryByText(/última compra/i)).not.toBeInTheDocument();
  });

  it("falha ao ler a compra avisa e deixa digitar", async () => {
    mockSupabase.current.setTableError("products", { message: "sem rede" });
    await escolher("Queijo Mussarela");
    expect(await screen.findByText(/não deu para buscar a última compra. digite o custo/i)).toBeInTheDocument();
    expect(campoCusto()).toHaveValue(null);
  });

  it("o que a pessoa digitou antes de a resposta chegar não é trocado", async () => {
    let responder;
    const espera = new Promise((r) => { responder = r; });
    mockSupabase.current.setTableHandler("products", () => espera);
    await escolher("Queijo Mussarela");
    fireEvent.change(campoCusto(), { target: { value: "0.07" } });
    await act(async () => { responder({ data: [{ id: 1, estoque_entradas: [compra(1)] }], error: null }); await espera; });
    await screen.findByText(/última compra em/i);
    expect(campoCusto()).toHaveValue(0.07);
  });
});
