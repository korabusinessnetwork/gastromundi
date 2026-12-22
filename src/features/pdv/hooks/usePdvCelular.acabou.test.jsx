// @vitest-environment jsdom
// Rodada 231: o PDV rápido do celular pergunta à regra central (produtoVendavel),
// então o prato que a cozinha avisou que acabou não é oferecido nem entra no
// carrinho. Mostrar o prato travado, como na aba Pedido, é da tela dele.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("./useFinalizarPagamento", () => ({ useFinalizarPagamento: () => ({ finalizarPagamento: vi.fn() }) }));

import { setAppMock } from "@/test/mockApp";
import { usePdvCelular } from "./usePdvCelular";

const SUCO = { id: 2, name: "Suco", price: 9, category: "Bebidas" };
const PUDIM = { id: 3, name: "Pudim", price: 14, category: "Sobremesas", acabou: { id: "a1", acabou_por: "Bea", acabou_em: "2026-12-22T22:40:00Z", volta_em: null } };

beforeEach(() => {
  window.localStorage.clear();
  setAppMock({
    caixaAberto: true, products: [SUCO, PUDIM], redeOnline: true,
    currentUser: { id: 1, username: "caixa1", name: "Caixa", role: "caixa", permissions: { pdv: true } },
  });
});

describe("PDV rápido do celular, prato que a cozinha avisou que acabou", () => {
  it("não é oferecido nem entra no carrinho", async () => {
    const { result } = renderHook(() => usePdvCelular({ onVoltar: vi.fn() }));
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("ok"));
    expect(result.current.produtosFiltrados.map((p) => p.name)).toEqual(["Suco"]);
    act(() => result.current.adicionar(PUDIM));
    act(() => result.current.adicionar(SUCO));
    expect(result.current.carrinho.map((i) => i.id)).toEqual([SUCO.id]);
  });
});
