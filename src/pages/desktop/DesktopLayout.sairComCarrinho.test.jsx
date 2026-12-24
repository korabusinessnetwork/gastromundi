// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({
  emitirEvento: vi.fn(),
  buscarInsights: vi.fn(() => Promise.resolve({ data: [], error: null })),
  atualizarStatusInsight: vi.fn(() => Promise.resolve({ data: null, error: null })),
}));
vi.mock("@/features/jarvas/dados/jarvasAssistente", () => ({ perguntarAoJarvas: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento: vi.fn(() => Promise.resolve({ ok: true })) }));

import { setAppMock } from "@/test/mockApp";
import DesktopLayout from "./DesktopLayout";
import PDVPage from "./PDVPage";

/**
 * Rodada 293 (g18, QA de 24/12/2026): com X-Burger e Suco no carrinho da
 * comanda 33, o Voltar perguntava antes ("2 itens ainda não foram lançados"),
 * mas o Sair do menu ia direto para o login, e ao entrar de novo a comanda
 * estava Livre e os itens tinham sumido. O Sair faz a mesma pergunta do
 * Voltar: Lançar e sair, Sair sem lançar, Continuar no pedido.
 */

let logout, updatePending;

const comanda = { id: "ORDEM33", comanda: "33", mesa: "9", garcom: "Bruno", status: "open", items: [], total: 0, created_at: new Date().toISOString() };
const HAMBURGUER = { id: 1, name: "Hambúrguer", price: 30, category: "Lanches", active: true };

beforeEach(() => {
  vi.clearAllMocks();
  logout = vi.fn();
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
});

function montar() {
  setAppMock({
    caixaAberto: true, pending: [comanda], products: [HAMBURGUER], sales: [],
    currentUser: { id: 1, name: "Caixa", username: "caixa1", role: "caixa", permissions: { pdv: true } },
    logout, updatePending,
    addPending: vi.fn(() => Promise.resolve({ error: null })),
    removePending: vi.fn(() => Promise.resolve({ error: null })),
  });
  render(
    <MemoryRouter initialEntries={["/app/pdv"]}>
      <Routes>
        <Route path="/app" element={<DesktopLayout />}>
          <Route path="pdv" element={<PDVPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const clicar = async (alvo) => { await act(async () => { fireEvent.click(alvo); }); };
const sair = () => clicar(screen.getByRole("button", { name: "Sair" }));

async function entrarComUmItem() {
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "33" } });
  await clicar(screen.getByRole("button", { name: /Comanda 33/ }));
  await clicar(screen.getAllByText("Hambúrguer")[0]);
  expect(screen.getByText(/Adicionando \(1\)/)).toBeInTheDocument();
}

describe("Sair do menu com itens que ainda não foram lançados (g18)", () => {
  it("sem nada no carrinho, sai direto, como antes", async () => {
    montar();
    await sair();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("com item no carrinho, pergunta antes, com as três escolhas do Voltar, e não sai", async () => {
    montar();
    await entrarComUmItem();
    await sair();

    expect(logout).not.toHaveBeenCalled();
    const pergunta = screen.getByRole("alertdialog");
    expect(pergunta).toHaveTextContent("1 item ainda não foi lançado");
    expect(pergunta).toHaveTextContent("Comanda 33");
    expect(screen.getByRole("button", { name: "Lançar e sair" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sair sem lançar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar no pedido" })).toBeInTheDocument();
  });

  it("Continuar no pedido não sai e o item continua no carrinho", async () => {
    montar();
    await entrarComUmItem();
    await sair();
    await clicar(screen.getByRole("button", { name: "Continuar no pedido" }));

    expect(logout).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText(/Adicionando \(1\)/)).toBeInTheDocument();

    // Depois de desistir, o Voltar volta para a lista, e não tira do sistema.
    await clicar(screen.getByRole("button", { name: /Voltar/ }));
    await clicar(screen.getByRole("button", { name: "Sair sem lançar" }));
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument();
  });

  it("Sair sem lançar sai do sistema sem gravar nada", async () => {
    montar();
    await entrarComUmItem();
    await sair();
    await clicar(screen.getByRole("button", { name: "Sair sem lançar" }));

    expect(updatePending).not.toHaveBeenCalled();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("Lançar e sair grava os itens na comanda e depois sai", async () => {
    montar();
    await entrarComUmItem();
    await sair();
    await clicar(screen.getByRole("button", { name: "Lançar e sair" }));

    expect(updatePending).toHaveBeenCalledWith("ORDEM33", expect.objectContaining({ total: 30 }), expect.anything());
    expect(logout).toHaveBeenCalledTimes(1);
    expect(updatePending.mock.invocationCallOrder[0]).toBeLessThan(logout.mock.invocationCallOrder[0]);
  });

  // O aviso do PDV sai pelo notify do layout, e o teste o lê na tela.
  it("se o lançamento falha, não sai: o item fica no carrinho e a tela diz que nada foi salvo", async () => {
    updatePending = vi.fn(() => Promise.resolve({ error: { message: "falhou" } }));
    montar();
    await entrarComUmItem();
    await sair();
    await clicar(screen.getByRole("button", { name: "Lançar e sair" }));

    expect(logout).not.toHaveBeenCalled();
    expect(await screen.findByText("Erro ao lançar o pedido, nada foi salvo. Tente novamente.")).toBeInTheDocument();
    expect(screen.getByText(/Adicionando \(1\)/)).toBeInTheDocument();
  });

  it("depois de lançar e voltar para a lista, o Sair não pergunta mais", async () => {
    montar();
    await entrarComUmItem();
    await clicar(screen.getByRole("button", { name: /Lançar pedido/ }));
    expect(updatePending).toHaveBeenCalledTimes(1);

    await sair();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).toHaveBeenCalledTimes(1);
  });
});
