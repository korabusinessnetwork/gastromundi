// @vitest-environment jsdom
//
// Refatoração 4.7: o ticket médio passou a ser uma conta só (`ticketMedio`, em
// lib/vendas.js) para os relatórios do computador, este resumo do celular e a
// tela do garçom. O módulo não tinha teste.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

const { buscarRelatorioVendas } = vi.hoisted(() => ({ buscarRelatorioVendas: vi.fn() }));
vi.mock("@/features/relatorios/dados/relatorios", async (importOriginal) => ({
  ...(await importOriginal()),
  buscarRelatorioVendas,
}));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import RelatoriosModulo from "./RelatoriosModulo";

beforeEach(() => {
  vi.clearAllMocks();
  buscarRelatorioVendas.mockResolvedValue({
    data: { faturamento: 150, numero_vendas: 3, top_produtos: [] },
    error: null,
  });
});

describe("RelatoriosModulo, resumo de vendas", () => {
  it("R$ 150 em 3 vendas mostra ticket médio de R$ 50", async () => {
    render(<RelatoriosModulo onVoltar={vi.fn()} />);
    const ticket = await screen.findByText(/Ticket médio/i);
    expect(ticket.closest("div").textContent).toMatch(/50[,.]00/);
  });
});

// Rodada 310 (TD078): o banco manda os mais vendidos já desempatados (migration
// 20270428); o celular mostra os dez primeiros na ordem da lista, sem ordenar de
// novo. O mesmo produto pode vir em duas linhas, uma por nome (produto renomeado), e
// o item sem produto não tem código: trocar de período mostra a lista nova inteira,
// sem linha repetida, fora de ordem ou da lista anterior (a lista some enquanto
// carrega).
// As listas falsas abaixo fogem de propósito da ordem que o banco mandaria (por
// exemplo, "Bolo novo" antes de "Suco" com a mesma receita): se a tela reordenasse,
// o teste pegaria. Integração da rodada 310, menor da revisão.
describe("RelatoriosModulo, mais vendidos na ordem do banco", () => {
  const nomes = () => [...document.querySelectorAll("section[aria-label='Produtos mais vendidos'] .mod-linha > span")].map((e) => e.textContent);
  const top = (lista) => ({ data: { faturamento: 150, numero_vendas: 3, top_produtos: lista }, error: null });

  it("mostra os dez primeiros, na ordem da lista", async () => {
    const muitos = Array.from({ length: 12 }, (_, i) => ({ produto_id: 100 + i, nome: `Item ${i + 1}`, unidades: 1, receita: 10 }));
    buscarRelatorioVendas.mockResolvedValue(top(muitos));
    render(<RelatoriosModulo onVoltar={vi.fn()} />);
    await waitFor(() => expect(nomes()).toEqual(muitos.slice(0, 10).map((p) => p.nome)));
  });

  it("trocando de período, segue a lista nova", async () => {
    buscarRelatorioVendas.mockResolvedValue(top([
      { produto_id: 1, nome: "Suco", unidades: 6, receita: 60 },
      { produto_id: 7, nome: "Bolo velho", unidades: 2, receita: 40 },
      { produto_id: 7, nome: "Bolo novo", unidades: 2, receita: 40 },
      { produto_id: null, nome: "Avulso", unidades: 1, receita: 30 },
    ]));
    render(<RelatoriosModulo onVoltar={vi.fn()} />);
    await waitFor(() => expect(nomes()).toEqual(["Suco", "Bolo velho", "Bolo novo", "Avulso"]));

    buscarRelatorioVendas.mockResolvedValue(top([
      { produto_id: 7, nome: "Bolo novo", unidades: 3, receita: 60 },
      { produto_id: 1, nome: "Suco", unidades: 6, receita: 60 },
      { produto_id: 7, nome: "Bolo velho", unidades: 1, receita: 20 },
      { produto_id: 3, nome: "Pastel", unidades: 1, receita: 5 },
    ]));
    fireEvent.click(screen.getByRole("tab", { name: "Semana" }));
    await waitFor(() => expect(nomes()).toEqual(["Bolo novo", "Suco", "Bolo velho", "Pastel"]));
  });
});
