// @vitest-environment jsdom
// Rodada 322: a Ficha Técnica diz quanto cobrar, enquanto a pessoa edita os ingredientes.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => (await import("@/test/mockApp")).ganchosDoMock);
const { sb } = vi.hoisted(() => ({ sb: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  sb.current = createMockSupabase();
  return { supabase: sb.current };
});

import "@/lib/supabase";
import { setAppMock } from "@/test/mockApp";
import { instalarBancoDaConfig } from "@/test/bancoDaConfig";
import FichasTecnicasTab from "./FichasTecnicasTab";

const PRATO = { id: 10, name: "X-Burger", category: "Lanches", price: 25, active: true, unidade_estoque: "un" };
const QUEIJO = { id: 1, name: "Queijo Prato", category: "Insumo", unidade_estoque: "un" };
const ficha = (extra = {}) => ({
  id: "f1", produtoId: 10, nome: "X-Burger", categoria: "Lanches", rendimento: "1", preparo: "",
  ingredientes: [
    { produtoId: null, nome: "Carne", qtd: "1", unidade: "un", custoUnit: "8" },
    { produtoId: 1, nome: "Queijo", qtd: "2", unidade: "un", custoUnit: "2" },
  ],
  ...extra,
});

let banco;
const largura = window.innerWidth;
const abrir = async (f = ficha(), produtos = [PRATO, QUEIJO]) => {
  await act(async () => { render(<FichasTecnicasTab fichas={[f]} products={produtos} estoque={{}} onSave={vi.fn()} onDelete={vi.fn()} />); });
  await act(async () => { fireEvent.click(document.querySelector(".fichas-tab__card-acoes button")); });
};
const quadro = () => document.querySelector(".preco-ficha");
// A quantidade é o campo de número; o custo, o campo de dinheiro (rodada 330).
const campo = (indice, tipo) => {
  const linha = document.querySelectorAll(`.fichas-tab__ing-grade--item`)[indice];
  return tipo === "qtd" ? linha.querySelector("input[type=number]") : linha.querySelector("input[inputmode=decimal]");
};

beforeEach(() => {
  sb.current.reset();
  setAppMock({});
  banco = instalarBancoDaConfig(sb.current);
  banco.t1.cmv_maximo = 40;
  sb.current.setRpcResult("assinatura_atual_ativa", { data: true, error: null });
});
afterEach(() => { window.innerWidth = largura; });

describe("Ficha Técnica, preço sugerido", () => {
  it("mostra o preço de hoje, quanto dele vai em ingrediente e quanto cobrar, com o custo máximo da loja", async () => {
    await abrir();
    // Custo 12; 12 / 0,40 = 30,00.
    expect(quadro()).toHaveTextContent("Preço de hojeR$ 25,00");
    expect(quadro()).toHaveTextContent("De cada R$ 10,00, R$ 4,80 vão em ingrediente.");
    expect(quadro()).toHaveTextContent("Passa do custo máximo da loja: R$ 4,00 de cada R$ 10,00.");
    expect(quadro()).toHaveTextContent("Preço sugeridoR$ 30,00R$ 5,00 a mais que hoje");
    expect(quadro()).toHaveTextContent("aluguel, salário, gás, imposto e taxa da maquininha não entram na conta.");
  });

  it("muda enquanto a pessoa edita os ingredientes e o rendimento", async () => {
    await abrir();
    fireEvent.change(campo(0, "custo"), { target: { value: "9" } });
    // Custo 13; 13 / 0,40 = 32,50.
    expect(quadro()).toHaveTextContent("Preço sugeridoR$ 32,50");
    fireEvent.change(campo(1, "qtd"), { target: { value: "" } });
    expect(quadro()).toHaveTextContent("Ainda não dá para sugerir o preço. Falta na ficha técnica: quantidade de Queijo Prato.");
    expect(quadro()).not.toHaveTextContent("Preço sugeridoR$");
    fireEvent.change(campo(1, "qtd"), { target: { value: "2" } });
    fireEvent.change(screen.getByPlaceholderText("1"), { target: { value: "2" } });
    // 6,50 por porção cabe em 25,00: não manda baixar o preço, só diz até onde dá.
    expect(quadro()).toHaveTextContent("Pelo custo, não precisa mudar o preço. Dá para cobrar a partir de R$ 16,50.");
  });

  it("rendendo mais de uma porção, diz que o preço é o de cada uma, e onde corrigir na própria janela", async () => {
    await abrir();
    expect(quadro()).not.toHaveTextContent("rende");
    fireEvent.change(screen.getByPlaceholderText("1"), { target: { value: "8" } });
    expect(quadro()).toHaveTextContent(
      "A ficha técnica rende 8 porções: o custo e o preço são de uma só. Se você vende a receita inteira, como uma pizza, o rendimento certo é 1: nesse caso, corrija no campo Rendimento, no começo desta janela.",
    );
  });

  it("sem conseguir ler o custo máximo, não inventa o de fábrica: avisa e deixa tentar de novo", async () => {
    banco.vencerLogin();
    await abrir();
    expect(quadro()).toHaveTextContent("Não deu para calcular o preço sugerido agora.");
    expect(quadro()).not.toHaveTextContent("R$");
    banco.entrar("t1");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" })); });
    expect(quadro()).toHaveTextContent("Preço sugeridoR$ 30,00");
  });

  it("prato desabilitado e item de produção não recebem sugestão, e a tela diz por quê", async () => {
    await abrir(ficha(), [{ ...PRATO, active: false }, QUEIJO]);
    expect(quadro()).toHaveTextContent("Este produto está desabilitado. O preço sugerido aparece quando ele voltar a vender.");
  });

  it("item de produção não vai para a venda", async () => {
    await abrir(ficha(), [{ ...PRATO, category: "Produção" }, QUEIJO]);
    expect(quadro()).toHaveTextContent("Item de uso interno não vai para a venda, então não tem preço sugerido.");
  });

  it("sem o produto da ficha no cadastro, não há com o que comparar, e o quadro não aparece", async () => {
    await abrir(ficha(), [QUEIJO]);
    expect(quadro()).toBeNull();
  });

  it("na tela estreita, o custo que a tela diz que falta tem onde ser digitado", async () => {
    window.innerWidth = 390;
    await abrir(ficha({ ingredientes: [{ produtoId: null, nome: "Carne", qtd: "1", unidade: "kg", custoUnit: "" }] }));
    expect(quadro()).toHaveTextContent("custo de Carne");
    fireEvent.change(screen.getByLabelText("Custo de 1 kg (R$)"), { target: { value: "12" } });
    expect(quadro()).toHaveTextContent("Preço sugeridoR$ 30,00");
  });
});
