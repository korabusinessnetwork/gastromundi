// @vitest-environment jsdom
// Rodada 310: a conferência entra na frente de tudo o que grava o carrinho, também do
// "Lançar e sair" da pergunta do Sair, e não muda nada para quem não tem pedido da mesa.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock };
});
const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});

import { setAppMock } from "@/test/mockApp";
import { usePdvComPedidoDaMesa } from "./usePdvComPedidoDaMesa";

const DA_MESA = [{ id: 1, name: "Chope", qty: 2, pedidoDaMesa: "ped1" }];
const resposta = (resultado) => ({ data: { resultado, comanda: "12", pedido: { id: "ped1", mesa: "5", pego_por: "Ana" } }, error: null });
const chamou = (nome) => mock.supabase.calls.filter((c) => c.rpc === nome && !c.method).length;
const montar = (extra = {}) => {
  const tela = {
    mode: "pedido", selected: { id: "o1" }, cartItems: [], products: [], abertas: [], salvando: false, isMob: false, showMesa: false,
    setCartItems: vi.fn(), setAbaAtiva: vi.fn(), emUsoPorOutro: () => false, notify: vi.fn(),
    handleLancar: vi.fn(() => "lançou"), handleFinalizar: vi.fn(), ...extra,
  };
  return { tela, ...renderHook((t) => usePdvComPedidoDaMesa(t), { initialProps: tela }) };
};
beforeEach(() => { mock.supabase.reset(); setAppMock(); });

describe("a conferência antes de lançar", () => {
  it("sem item de pedido da mesa, o lançamento é o de sempre, sem ida nenhuma ao banco", async () => {
    const { tela, result } = montar({ cartItems: [{ id: 1, name: "Chope", qty: 1 }] });
    let volta;
    await act(async () => { volta = await result.current.handleLancar(); });
    expect(volta).toBe("lançou");
    expect(tela.handleLancar).toHaveBeenCalledTimes(1);
    expect(mock.supabase.calls).toEqual([]);
    expect(result.current).not.toHaveProperty("lancarESair");
  });

  it.each(["handleLancar", "handleFinalizar", "lancarESair"])("%s: pega o pedido, faz o que sempre fez e avisa o banco", async (acao) => {
    mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("seu"));
    const { tela, result } = montar({ cartItems: DA_MESA, lancarESair: vi.fn() });
    await act(async () => { await result.current[acao](); });
    expect(tela[acao]).toHaveBeenCalledTimes(1);
    expect([chamou("pegar_pedido_da_mesa"), chamou("anotar_pedido_da_mesa")]).toEqual([1, 1]);
  });

  it.each(["handleLancar", "handleFinalizar", "lancarESair"])("%s: outro já lançou, então não grava, e só os itens do pedido saem do carrinho", async (acao) => {
    mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("anotado"));
    const { tela, result } = montar({ cartItems: [...DA_MESA, { id: 2, name: "Água" }], lancarESair: vi.fn() });
    await act(async () => { await result.current[acao](); });
    expect(tela[acao]).not.toHaveBeenCalled();
    expect(tela.setCartItems.mock.calls[0][0]([...DA_MESA, { id: 2, name: "Água" }])).toEqual([{ id: 2, name: "Água" }]);
    expect(tela.notify).toHaveBeenCalledWith("O pedido da Mesa 5 já está na Comanda 12. Os itens dele saíram do carrinho.", "err");
  });

  it("com a internet pendurada, a conferência desiste em cinco segundos e o lançamento segue", async () => {
    vi.useFakeTimers();
    try {
      mock.supabase.rpc.mockImplementationOnce(() => new Promise(() => {}));
      const { tela, result } = montar({ cartItems: DA_MESA });
      act(() => { result.current.handleLancar(); });
      expect(result.current.salvando).toBe(true);
      await act(async () => { await vi.advanceTimersByTimeAsync(4_999); });
      expect(tela.handleLancar).not.toHaveBeenCalled();
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(tela.handleLancar).toHaveBeenCalledTimes(1);
      expect(result.current.salvando).toBe(false);
    } finally { vi.useRealTimers(); }
  });
});
