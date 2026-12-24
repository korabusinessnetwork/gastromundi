// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, waitFor, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/**
 * Rodada 281 (TD069), a tela do celular com o pedido em espera guardado no
 * aparelho: a espera volta depois de recarregar, e sair com espera pergunta
 * antes, dizendo quantas são e que elas ficam guardadas para a mesma pessoa.
 */

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));
vi.mock("@/features/comandas/dados/comandas", async (original) => ({
  ...(await original()),
  buscarComandaAbertaPorNumero: () => Promise.resolve({ data: null, error: null }),
}));

import { setAppMock } from "@/test/mockApp";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";
import { chaveDasEsperas, guardarEsperas } from "@/features/comandas/dados/esperasGuardadas";
import MobilePage from "./MobilePage";

const LOJA = "aaaaaaaa-0000-0000-0000-000000000001";
const ANA = { id: 1, name: "Ana Souza", username: "ana", role: "garcom", auth_id: "auth-ana", permissions: {} };
const CERVEJA = { id: 1, name: "Cerveja", price: 16, category: "Bebidas" };
const DONO = { tenant: LOJA, conta: ANA.auth_id };

let logout;

function abrir(extra = {}) {
  guardarTokenDeTeste(tokenDe({ tenantId: LOJA, authId: ANA.auth_id }));
  setAppMock({ caixaAberto: true, loading: false, pending: [], products: [CERVEJA], sales: [], currentUser: ANA, logout, ...extra });
  return render(<MemoryRouter><MobilePage /></MemoryRouter>);
}

async function abrirComCardapio(extra = {}) {
  const tela = abrir(extra);
  await waitFor(() => expect(screen.getByRole("button", { name: /Cerveja/ })).toBeEnabled());
  return tela;
}

function deixarEmEspera(comanda) {
  fireEvent.click(screen.getByRole("button", { name: /Cerveja/ }));
  fireEvent.click(screen.getByRole("button", { name: "Abrir carrinho do pedido" }));
  fireEvent.click(screen.getByRole("button", { name: "Lançar pedido" }));
  const teclado = screen.getByRole("group", { name: "Teclado numérico da comanda" });
  for (const d of comanda) fireEvent.click(within(teclado).getByRole("button", { name: d }));
  fireEvent.click(screen.getByRole("button", { name: /Deixar em espera/ }));
}

const guardarUma = (comanda = "7") => guardarEsperas(DONO, [
  { comanda, mesa: "", apelido: "", items: [{ ...CERVEJA, qty: 1 }], guardadaEm: Date.now() },
]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  logout = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("MobilePage, o pedido em espera guardado no celular", () => {
  it("a espera continua na barra depois de recarregar a página", async () => {
    const primeira = await abrirComCardapio();
    deixarEmEspera("7");
    expect(screen.getByRole("button", { name: /1 pedido em espera/ })).toBeInTheDocument();
    primeira.unmount();

    await abrirComCardapio();
    expect(screen.getByRole("button", { name: /1 pedido em espera/ })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1 pedido em espera voltou. Revise e envie.");
    fireEvent.click(screen.getByRole("button", { name: /1 pedido em espera/ }));
    const folha = screen.getByRole("dialog", { name: "Pedidos em espera" });
    expect(within(folha).getByText("1× Cerveja")).toBeInTheDocument();
    expect(within(folha).getByText("Guardados neste celular por até 2 horas.")).toBeInTheDocument();
  });

  // Ajuste 1 da revisão: o aviso saía na montagem, com a tela ainda no
  // carregando (a Guarda não desenha o aviso), e apagava antes de ela abrir.
  it("o aviso das esperas que voltaram aparece quando a tela termina de carregar", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    guardarEsperas(DONO, [
      { comanda: "7", mesa: "", apelido: "", items: [{ ...CERVEJA, qty: 1 }], guardadaEm: Date.now() - 3 * 60 * 60 * 1000 },
    ]);
    const tela = abrir({ loading: true });
    act(() => { vi.advanceTimersByTime(6000); });

    setAppMock({ caixaAberto: true, loading: false, pending: [], products: [CERVEJA], sales: [], currentUser: ANA, logout });
    tela.rerender(<MemoryRouter><MobilePage /></MemoryRouter>);
    expect(await screen.findByText("1 pedido em espera tinha mais de 2 horas e foi descartado.")).toBeInTheDocument();
  });

  it("o botão de sem internet sai da página com a espera já guardada", async () => {
    await abrirComCardapio();
    deixarEmEspera("7");
    expect(JSON.parse(window.localStorage.getItem(chaveDasEsperas(DONO))).esperas).toHaveLength(1);
  });

  it("sair com espera pergunta antes, diz quantas são e que ficam guardadas para a mesma pessoa", async () => {
    await abrirComCardapio();
    deixarEmEspera("7");
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));

    const pergunta = screen.getByRole("alertdialog", { name: "Sair com 1 pedido em espera?" });
    expect(pergunta).toHaveTextContent("Ele ainda não foi para a cozinha.");
    expect(pergunta).toHaveTextContent("Fica guardado neste celular só para você e volta quando você entrar de novo, por até 2 horas.");
    expect(logout).not.toHaveBeenCalled();

    fireEvent.click(within(pergunta).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Sair mesmo assim" }));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("na pergunta de sair, Revisar e enviar abre a lista de esperas", async () => {
    await abrirComCardapio();
    deixarEmEspera("7");
    deixarEmEspera("9");
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    const pergunta = screen.getByRole("alertdialog", { name: "Sair com 2 pedidos em espera?" });
    expect(pergunta).toHaveTextContent("Eles ainda não foram para a cozinha.");
    // Fechada, a folha de esperas fica escondida (aria-hidden) e não é achada.
    expect(screen.queryByRole("dialog", { name: "Pedidos em espera" })).not.toBeInTheDocument();
    fireEvent.click(within(pergunta).getByRole("button", { name: "Revisar e enviar" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Pedidos em espera" })).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("sem espera, Sair sai direto, sem pergunta", async () => {
    await abrirComCardapio();
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("no aviso de caixa fechado, Sair com espera guardada também pergunta", async () => {
    guardarUma("7");
    abrir({ caixaAberto: false });
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    const pergunta = screen.getByRole("alertdialog", { name: "Sair com 1 pedido em espera?" });
    // Com o caixa fechado, a lista de esperas não abre: não há como revisar agora.
    expect(within(pergunta).queryByRole("button", { name: "Revisar e enviar" })).not.toBeInTheDocument();
    fireEvent.click(within(pergunta).getByRole("button", { name: "Sair mesmo assim" }));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("sem conseguir guardar no celular, a pergunta de sair não promete que a espera fica", async () => {
    const setItemOriginal = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (chave, valor) {
      if (String(chave).startsWith("kora.esperas")) throw new DOMException("cheio", "QuotaExceededError");
      return setItemOriginal.call(this, chave, valor);
    });
    await abrirComCardapio();
    deixarEmEspera("7");
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    const pergunta = screen.getByRole("alertdialog", { name: "Sair com 1 pedido em espera?" });
    expect(pergunta).toHaveTextContent("Não deu para guardar neste celular: se você sair, ele pode se perder.");
    expect(pergunta).not.toHaveTextContent("Fica guardado");
    fireEvent.click(within(pergunta).getByRole("button", { name: "Revisar e enviar" }));
    const folha = screen.getByRole("dialog", { name: "Pedidos em espera" });
    expect(within(folha).getByText("Não deu para guardar estes pedidos neste celular. Envie antes de sair ou recarregar."))
      .toBeInTheDocument();
    expect(within(folha).queryByText("Guardados neste celular por até 2 horas.")).not.toBeInTheDocument();
  });

  // Ajuste 2 da revisão (A-2): "Revisar e enviar" terminava na aba Comandas,
  // longe do botão de sair, e a pessoa que pediu para sair não achava como.
  it("na pergunta de sair, Revisar e enviar manda os pedidos e termina a saída, com o aviso de que foram enviados", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await abrirComCardapio();
    deixarEmEspera("7");
    deixarEmEspera("9");
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Revisar e enviar" }));
    const folha = screen.getByRole("dialog", { name: "Pedidos em espera" });
    fireEvent.click(within(folha).getByRole("button", { name: /Enviar todos/ }));
    expect(await screen.findByText("2 pedidos enviados. Saindo do sistema.")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2000); });
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("na pergunta de sair, Revisar e enviar: se algum pedido não vai, a lista fica aberta com o aviso e o celular não sai", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const addPending = vi.fn(() => Promise.resolve({ error: { message: "rede caiu" } }));
    await abrirComCardapio({ addPending });
    deixarEmEspera("7");
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Revisar e enviar" }));
    const folha = screen.getByRole("dialog", { name: "Pedidos em espera" });
    fireEvent.click(within(folha).getByRole("button", { name: /Enviar todos/ }));
    expect(await within(folha).findByText("Erro ao enviar. Tente de novo.")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Pedidos em espera" })).toBeInTheDocument();
  });

  // Ajuste 2 da revisão (B-1): sair no meio do Enviar todos deixava no aparelho
  // o que o envio continuava mandando, e voltava para ser enviado de novo.
  it("com o envio em andamento, Sair pede para esperar, sem pergunta e sem sair, também no aviso de caixa fechado", async () => {
    let liberar;
    const addPending = vi.fn(() => new Promise((r) => { liberar = () => r({ error: null }); }));
    const tela = await abrirComCardapio({ addPending });
    deixarEmEspera("7");
    fireEvent.click(screen.getByRole("button", { name: /1 pedido em espera/ }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Pedidos em espera" })).getByRole("button", { name: /Enviar todos/ }));
    await waitFor(() => expect(addPending).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Fechar pedidos em espera" }));

    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Os pedidos estão sendo enviados. Espere terminar para sair.");
    expect(logout).not.toHaveBeenCalled();

    // O caixa fecha em outro aparelho no meio do envio: o aviso de caixa fechado toma a tela.
    setAppMock({ caixaAberto: false, loading: false, pending: [], products: [CERVEJA], sales: [], currentUser: ANA, logout, addPending });
    tela.rerender(<MemoryRouter><MobilePage /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(await screen.findByRole("status")).toHaveTextContent("Os pedidos estão sendo enviados. Espere terminar para sair.");
    expect(logout).not.toHaveBeenCalled();
    await act(async () => { liberar(); });
  });
});
