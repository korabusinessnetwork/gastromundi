// @vitest-environment jsdom
// Rodada 320: a conferência entra na frente de tudo o que grava o carrinho, também do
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
    expect(tela.notify).toHaveBeenCalledWith("O pedido da Mesa 5 já está na Comanda 12. Os itens dele saíram do carrinho, e o que você pôs a mais ficou.", "err");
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

  const POR_LER = { fixo: true, chave: "pedido-da-mesa:ped1" };
  const O_DELA = { fixo: true, chave: "pedido-da-mesa:ped1:a-mais" };
  const PAROU = (fim) => `O lançamento parou, porque você saiu da comanda antes de ele terminar. ${fim}`;
  const A_MAIS = " O que você pôs a mais também não foi lançado: ponha de novo.";
  // Tocar em Frente de Caixa no menu não desmonta a tela: ela volta para a lista e esvazia o carrinho.
  const SAIDAS = [
    ["foi para outra tela", (m) => m.unmount()],
    ["tocou em Frente de Caixa no menu", (m) => m.rerender({ ...m.tela, mode: "grid", selected: null, cartItems: [] })],
  ];
  // Segundo ajuste da revisão da rodada 340: numa frase só, "continua na lista" ficava na tela depois de outro lançar o
  // pedido, para não levar junto o que é da pessoa. São duas: uma do que é dela, e uma do pedido, que sai com ele.
  it.each(SAIDAS)("%s com a conferência no ar: lê que parou, e que o que pôs a mais não foi", async (_como, sair) => {
    let responder;
    mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    const m = montar({ cartItems: [...DA_MESA, { id: 2, name: "Água", qty: 1 }] });
    act(() => { m.result.current.handleLancar(); });
    sair(m);
    await act(async () => { responder(resposta("seu")); });
    expect(m.tela.handleLancar).not.toHaveBeenCalled();
    expect(m.tela.notify.mock.calls).toEqual([
      [PAROU("O que você pôs a mais não foi lançado: ponha de novo."), "err", O_DELA],
      ["O pedido da mesa também não foi lançado, e continua na lista.", "err", POR_LER],
    ]);
  });

  it.each(SAIDAS)("%s, com algo a mais, e o pedido já não é daqui: uma frase só, porque nada nela deixa de valer", async (_como, sair) => {
    let responder;
    mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    const m = montar({ cartItems: [...DA_MESA, { id: 2, name: "Água", qty: 1 }] });
    act(() => { m.result.current.handleLancar(); });
    sair(m);
    await act(async () => { responder(resposta("anotado")); });
    expect(m.tela.notify.mock.calls).toEqual([[PAROU("O pedido da Mesa 5 já está na Comanda 12.") + A_MAIS, "err", POR_LER]]);
  });

  it.each(SAIDAS)("%s, e o banco responde que o pedido já não é daqui: a pessoa também lê, com o motivo", async (_como, sair) => {
    let responder;
    mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    const m = montar({ cartItems: DA_MESA });
    act(() => { m.result.current.handleLancar(); });
    sair(m);
    await act(async () => { responder(resposta("anotado")); });
    expect(m.tela.notify.mock.calls).toEqual([[PAROU("O pedido da Mesa 5 já está na Comanda 12."), "err", POR_LER]]);
  });

  it("quem escolheu Sair sem lançar não lê nada: foi o que pediu", async () => {
    let responder;
    mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    const m = montar({ cartItems: DA_MESA, handleBack: vi.fn() });
    act(() => { m.result.current.handleLancar(); });
    act(() => { m.result.current.handleBack(); });
    m.rerender({ ...m.tela, mode: "grid", selected: null, cartItems: [] });
    await act(async () => { responder(resposta("seu")); });
    expect(m.tela.handleBack).toHaveBeenCalledTimes(1);
    expect(m.tela.notify).not.toHaveBeenCalled();
    expect(m.tela.handleLancar).not.toHaveBeenCalled();
  });

  // Revisão de segurança do ajuste: sair pelo menu desmonta a Frente de Caixa com a conferência no ar.
  it("saiu da tela antes de a resposta chegar: não lança, e um aviso que espera a pessoa diz que o pedido continua na lista", async () => {
    let responder;
    mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("seu"));
    const { tela, result, unmount } = montar({ cartItems: DA_MESA });
    mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    act(() => { result.current.handleLancar(); });
    unmount();
    await act(async () => { responder(resposta("seu")); });
    expect(tela.handleLancar).not.toHaveBeenCalled();
    expect(tela.notify.mock.calls).toEqual([[PAROU("O pedido da mesa continua na lista."), "err", POR_LER]]);
    // Quem volta e lança de novo, lança uma vez.
    const outra = montar({ cartItems: DA_MESA });
    await act(async () => { await outra.result.current.handleLancar(); });
    expect(outra.tela.handleLancar).toHaveBeenCalledTimes(1);
  });

  it("saiu da tela com a gravação no ar: ela termina, e a tela nova não grava o mesmo pedido", async () => {
    let gravar;
    mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("seu"));
    const primeira = montar({ cartItems: DA_MESA, handleLancar: vi.fn(() => new Promise((r) => { gravar = r; })) });
    await act(async () => { primeira.result.current.handleLancar(); });
    expect(primeira.tela.handleLancar).toHaveBeenCalledTimes(1);
    primeira.unmount();
    const segunda = montar({ cartItems: DA_MESA, selected: { id: "outra" } });
    await act(async () => { await segunda.result.current.handleFinalizar(); });
    expect(segunda.tela.handleFinalizar).not.toHaveBeenCalled();
    expect(segunda.tela.notify).toHaveBeenCalledWith("O pedido da mesa já está sendo lançado. Espere um instante.", "err");
    await act(async () => { gravar({ error: null }); });
    await act(async () => { await segunda.result.current.handleFinalizar(); });
    expect(segunda.tela.handleFinalizar).toHaveBeenCalledTimes(1);
  });

  // Ajuste 1 da revisão: a prova já está na tela, e não pode depender de a rede responder.
  const JA_LANCADO = [{ id: "o9", comanda: "12", mesa: "5", items: [{ uid: "x", id: 1, name: "Chope", qty: 2, pedidoDaMesa: "ped1" }] }];
  const JA_ESTA = "O pedido da mesa já está na Comanda 12. Os itens dele saíram do carrinho.";
  it.each([
    ["a rede caiu", { message: "Failed to fetch" }],
    ["o banco demorou", { code: "57014", message: "canceling statement due to statement timeout" }],
    ["o banco recusou", { code: "42501", message: "Seu usuário não pode pedir a conta." }],
  ])("%s, e a marca já está numa comanda da tela: não lança", async (_quando, erro) => {
    setAppMock({ pending: JA_LANCADO });
    mock.supabase.setRpcError("pegar_pedido_da_mesa", erro);
    const { tela, result } = montar({ cartItems: DA_MESA });
    await act(async () => { await result.current.handleLancar(); });
    expect(tela.handleLancar).not.toHaveBeenCalled();
    expect(tela.setCartItems.mock.calls[0][0](DA_MESA)).toEqual([]);
    expect(tela.notify).toHaveBeenCalledWith(JA_ESTA, "err");
  });

  it("com a marca já na tela, a resposta é na hora: nem pergunta ao banco", async () => {
    setAppMock({ pending: JA_LANCADO });
    mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("seu"));
    const { tela, result } = montar({ cartItems: DA_MESA });
    await act(async () => { await result.current.handleLancar(); });
    expect(chamou("pegar_pedido_da_mesa")).toBe(0);
    expect(tela.handleLancar).not.toHaveBeenCalled();
    expect(tela.notify).toHaveBeenCalledWith(JA_ESTA, "err");
  });

  it("sem internet, também não", async () => {
    setAppMock({ pending: JA_LANCADO, redeOnline: false });
    const { tela, result } = montar({ cartItems: DA_MESA });
    await act(async () => { await result.current.handleFinalizar(); });
    expect(tela.handleFinalizar).not.toHaveBeenCalled();
    expect(tela.notify).toHaveBeenCalledWith(JA_ESTA, "err");
    expect(chamou("pegar_pedido_da_mesa")).toBe(0);
  });

  it("a comanda do outro chega enquanto a conferência espera, e o prazo estoura: vale a tela de agora", async () => {
    vi.useFakeTimers();
    try {
      mock.supabase.rpc.mockImplementationOnce(() => new Promise(() => {}));
      const { tela, result, rerender } = montar({ cartItems: DA_MESA });
      act(() => { result.current.handleLancar(); });
      setAppMock({ pending: JA_LANCADO });
      rerender({ ...tela });
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      expect(tela.handleLancar).not.toHaveBeenCalled();
      expect(tela.notify).toHaveBeenCalledWith(JA_ESTA, "err");
      expect(result.current.salvando).toBe(false);
    } finally { vi.useRealTimers(); }
  });

  // Ajuste da revisão: o "seu" pode ter saído do banco antes de a comanda do outro ser gravada.
  it("o banco disse que o pedido é daqui, e a comanda do outro chegou à tela antes da resposta: não lança", async () => {
    let responder;
    mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    const { tela, result, rerender } = montar({ cartItems: DA_MESA });
    act(() => { result.current.handleLancar(); });
    setAppMock({ pending: JA_LANCADO });
    rerender({ ...tela });
    await act(async () => { responder(resposta("seu")); });
    expect(tela.handleLancar).not.toHaveBeenCalled();
    expect(tela.notify).toHaveBeenCalledWith(JA_ESTA, "err");
  });

  describe("a resposta que chega depois de a pessoa mudar de lugar", () => {
    const presa = () => {
      let responder;
      mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
      return (r) => responder(r);
    };

    it.each(["handleLancar", "handleFinalizar", "lancarESair"])("%s: em outra comanda, não faz nada", async (acao) => {
      const responder = presa();
      const { tela, result, rerender } = montar({ cartItems: DA_MESA, lancarESair: vi.fn() });
      act(() => { result.current[acao](); });
      rerender({ ...tela, selected: { id: "o9" }, cartItems: [{ id: 7, name: "Água", qty: 1 }] });
      await act(async () => { responder(resposta("seu")); });
      expect(tela[acao]).not.toHaveBeenCalled();
      expect(chamou("anotar_pedido_da_mesa")).toBe(0);
      expect(result.current.salvando).toBe(false);
    });

    it("a espera é da comanda de antes: na outra o botão não fica preso, e o lançamento dela confere e segue", async () => {
      const responder = presa();
      const { tela, result, rerender } = montar({ cartItems: DA_MESA });
      act(() => { result.current.handleLancar(); });
      expect(result.current.salvando).toBe(true);
      rerender({ ...tela, selected: { id: "o9" }, cartItems: [{ id: 1, name: "Chope", qty: 1, pedidoDaMesa: "ped2" }] });
      expect(result.current.salvando).toBe(false);
      mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("seu"));
      await act(async () => { await result.current.handleLancar(); });
      expect(tela.handleLancar).toHaveBeenCalledTimes(1);
      await act(async () => { responder(resposta("seu")); });
      expect(tela.handleLancar).toHaveBeenCalledTimes(1);
    });

    it("na mesma comanda, mas sem os itens daquele pedido, também não; com eles, lança o que está na tela", async () => {
      for (const [cartItems, vezes] of [[[{ id: 7, name: "Água", qty: 1 }], 0], [[...DA_MESA, { id: 7, name: "Água", qty: 1 }], 1]]) {
        const responder = presa();
        const { tela, result, rerender } = montar({ cartItems: DA_MESA });
        act(() => { result.current.handleLancar(); });
        rerender({ ...tela, cartItems });
        await act(async () => { responder(resposta("seu")); });
        expect(tela.handleLancar).toHaveBeenCalledTimes(vezes);
      }
    });
  });

  it("enquanto grava, outro toque não confere nem lança de novo: a marca na tela ainda é deste lançamento", async () => {
    mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("seu"));
    let gravou;
    const { tela, result, rerender } = montar({ cartItems: DA_MESA, handleLancar: vi.fn(() => new Promise((r) => { gravou = r; })) });
    await act(async () => { result.current.handleLancar(); });
    setAppMock({ pending: JA_LANCADO });
    rerender({ ...tela });
    await act(async () => { result.current.handleFinalizar(); });
    expect(tela.notify).not.toHaveBeenCalled();
    expect(tela.setCartItems).not.toHaveBeenCalled();
    expect(tela.handleFinalizar).not.toHaveBeenCalled();
    await act(async () => { gravou(); });
    expect(result.current.salvando).toBe(false);
  });
});
