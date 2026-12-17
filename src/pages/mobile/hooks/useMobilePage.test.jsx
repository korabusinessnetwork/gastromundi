// @vitest-environment jsdom
//
// Rodada 192 (varredura de 2026-12-17, C7): o gerente pausava um prato que
// acabou e o garçom continuava vendo e lançando o prato na aba Pedido do
// celular. Insumo e item de produção também apareciam na grade, como se
// fossem itens de cardápio. Estes testes prendem a grade do garçom à mesma
// regra de venda do resto do sistema.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { setAppMock } from "@/test/mockApp";
import { useMobilePage } from "./useMobilePage";

const BURGUER = { id: 1, name: "X-Burguer", price: 30, category: "Lanches", active: true };
const SUCO = { id: 2, name: "Suco", price: 9, category: "Bebidas" };
const PUDIM_PAUSADO = { id: 3, name: "Pudim", price: 12, category: "Sobremesas", active: false };
const FARINHA = { id: 4, name: "Farinha", price: 0, category: "Insumo", active: true };
const MOLHO = { id: 5, name: "Molho da casa", price: 0, category: "Produção", active: true };

const wrapper = ({ children }) => <MemoryRouter>{children}</MemoryRouter>;
const montar = () => renderHook(() => useMobilePage(), { wrapper });

beforeEach(() => {
  setAppMock({
    caixaAberto: true,
    products: [BURGUER, SUCO, PUDIM_PAUSADO, FARINHA, MOLHO],
    currentUser: { id: 7, username: "garcom1", name: "Garçom", role: "garcom" },
    redeOnline: true,
  });
});

describe("grade de produtos do garçom no celular", () => {
  it("mostra só o que está à venda: some o pausado, o insumo e o item de produção", () => {
    const { result } = montar();
    expect(result.current.filtrados.map((p) => p.id)).toEqual([BURGUER.id, SUCO.id]);
  });

  it("não oferece categoria que só tem pausado, insumo ou produção", () => {
    const { result } = montar();
    expect(result.current.categorias).toEqual(["Todos", "Lanches", "Bebidas"]);
  });

  it("escolhendo a categoria do prato pausado, a grade fica vazia", () => {
    const { result } = montar();
    act(() => result.current.setCatAtiva("Sobremesas"));
    expect(result.current.filtrados).toEqual([]);
  });

  it("produto pausado, insumo e item de produção não entram no carrinho", () => {
    const { result } = montar();
    act(() => result.current.handleAddProduct(PUDIM_PAUSADO));
    act(() => result.current.handleAddProduct(FARINHA));
    act(() => result.current.handleAddProduct(MOLHO));
    expect(result.current.cartItems).toEqual([]);
  });

  it("o produto à venda continua entrando no carrinho", () => {
    const { result } = montar();
    act(() => result.current.handleAddProduct(BURGUER));
    act(() => result.current.handleAddProduct(BURGUER));
    expect(result.current.cartItems).toHaveLength(1);
    expect(result.current.cartItems[0]).toMatchObject({ id: BURGUER.id, qty: 2 });
  });
});
