// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, waitFor, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/**
 * Rodada 314, a tela do celular com o pedido sendo montado (o carrinho)
 * guardado no aparelho: ele volta depois de recarregar, com aviso, e as
 * perguntas de sair dizem que ele fica guardado para a mesma pessoa.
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
import { chaveDoCarrinho } from "@/features/comandas/dados/carrinhoGuardado";
import MobilePage from "./MobilePage";

const LOJA = "aaaaaaaa-0000-0000-0000-000000000001";
const ANA = { id: 1, name: "Ana Souza", username: "ana", role: "garcom", auth_id: "auth-ana", permissions: {} };
const CERVEJA = { id: 1, name: "Cerveja", price: 16, category: "Bebidas" };
const DONO = { tenant: LOJA, conta: ANA.auth_id };

let logout, addPending, updatePending;

function abrir(extra = {}) {
  guardarTokenDeTeste(tokenDe({ tenantId: LOJA, authId: ANA.auth_id }));
  setAppMock({
    caixaAberto: true, loading: false, pending: [], products: [CERVEJA], sales: [], currentUser: ANA,
    logout, addPending, updatePending, ...extra,
  });
  return render(<MemoryRouter><MobilePage /></MemoryRouter>);
}

async function abrirComCardapio(extra = {}) {
  const tela = abrir(extra);
  await waitFor(() => expect(screen.getByRole("button", { name: /Cerveja/ })).toBeEnabled());
  return tela;
}

const pegarCerveja = () => fireEvent.click(screen.getByRole("button", { name: /Cerveja/ }));
const sair = () => fireEvent.click(screen.getByRole("button", { name: "Sair" }));
const carrinho = () => screen.getByRole("button", { name: "Abrir carrinho do pedido" });

function digitarComanda(numero) {
  const teclado = screen.getByRole("group", { name: "Teclado numérico da comanda" });
  for (const d of numero) fireEvent.click(within(teclado).getByRole("button", { name: d }));
}

function abrirLancamento() {
  fireEvent.click(carrinho());
  fireEvent.click(screen.getByRole("button", { name: "Lançar pedido" }));
}

function deixarEmEspera(comanda) {
  pegarCerveja();
  abrirLancamento();
  digitarComanda(comanda);
  fireEvent.click(screen.getByRole("button", { name: /Deixar em espera/ }));
}

const guardarCarrinho = (qty = 1) => window.localStorage.setItem(chaveDoCarrinho(DONO), JSON.stringify({
  __tenant: LOJA, __conta: ANA.auth_id, salvoEm: Date.now(),
  carrinho: { guardadoEm: Date.now(), itens: [{ id: CERVEJA.id, name: "Cerveja", price: 16, qty }] },
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  logout = vi.fn();
  addPending = vi.fn(() => Promise.resolve({ error: null }));
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("MobilePage, o pedido sendo montado guardado no celular", () => {
  it("o pedido continua no carrinho depois de recarregar a página, com o aviso", async () => {
    const primeira = await abrirComCardapio();
    pegarCerveja();
    pegarCerveja();
    expect(carrinho()).toHaveTextContent("2 itens");
    primeira.unmount();

    await abrirComCardapio();
    expect(carrinho()).toHaveTextContent("2 itens");
    expect(screen.getByRole("status")).toHaveTextContent("O pedido que você estava montando voltou. Confira e lance, ou limpe o carrinho.");
    fireEvent.click(carrinho());
    const folha = screen.getByRole("dialog", { name: "Carrinho" });
    expect(within(folha).getByText("Cerveja")).toBeInTheDocument();
  });

  it("lançar o pedido tira o carrinho do aparelho: recarregar não traz de novo", async () => {
    const primeira = await abrirComCardapio();
    pegarCerveja();
    expect(window.localStorage.getItem(chaveDoCarrinho(DONO))).not.toBeNull();
    abrirLancamento();
    digitarComanda("12");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Criar e Lançar" })); });
    expect(addPending).toHaveBeenCalledTimes(1);
    primeira.unmount();

    await abrirComCardapio();
    expect(carrinho()).toBeDisabled();
    expect(screen.queryByText("O pedido que você estava montando voltou.")).toBeNull();
  });

  it("Sair com o carrinho: a pergunta diz que ele fica guardado, e Sair sem lançar sai e ele volta para a mesma pessoa", async () => {
    const primeira = await abrirComCardapio();
    pegarCerveja();
    sair();
    const pergunta = screen.getByRole("alertdialog", { name: "1 item ainda não foi lançado" });
    expect(pergunta).toHaveTextContent(
      "Se você sair sem lançar, ele fica guardado neste celular só para você e volta quando você entrar de novo, por até 2 horas.",
    );
    expect(pergunta).not.toHaveTextContent("somem do pedido");
    fireEvent.click(within(pergunta).getByRole("button", { name: "Sair sem lançar" }));
    expect(logout).toHaveBeenCalledTimes(1);
    primeira.unmount();

    await abrirComCardapio();
    expect(carrinho()).toHaveTextContent("1 item");
  });

  it("Sair sem lançar com pedido em espera: a pergunta de sair conta as esperas e diz que há um pedido sendo montado", async () => {
    await abrirComCardapio();
    deixarEmEspera("7");
    pegarCerveja();
    sair();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Sair sem lançar" }));

    expect(logout).not.toHaveBeenCalled();
    const pergunta = screen.getByRole("alertdialog", { name: "Sair com 1 pedido em espera e um sendo montado?" });
    expect(pergunta).toHaveTextContent(
      "Eles ainda não foram para a cozinha. Ficam guardados neste celular só para você e voltam quando você entrar de novo, por até 2 horas.",
    );
    fireEvent.click(within(pergunta).getByRole("button", { name: "Sair mesmo assim" }));
    expect(logout).toHaveBeenCalledTimes(1);
    expect(JSON.parse(window.localStorage.getItem(chaveDoCarrinho(DONO))).carrinho.itens).toHaveLength(1);
  });

  it("no aviso de caixa fechado, Sair com o pedido sendo montado pergunta, sem oferecer revisar", async () => {
    guardarCarrinho(2);
    abrir({ caixaAberto: false });
    fireEvent.click(await screen.findByRole("button", { name: "Sair" }));

    const pergunta = screen.getByRole("alertdialog", { name: "Sair com um pedido sendo montado?" });
    expect(pergunta).toHaveTextContent(
      "Ele ainda não foi para a cozinha. Fica guardado neste celular só para você e volta quando você entrar de novo, por até 2 horas.",
    );
    expect(within(pergunta).queryByRole("button", { name: /Revisar e enviar/ })).toBeNull();
    expect(logout).not.toHaveBeenCalled();
    fireEvent.click(within(pergunta).getByRole("button", { name: "Sair mesmo assim" }));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("sem conseguir guardar o carrinho, a tela avisa e a pergunta de sair não promete que ele fica", async () => {
    await abrirComCardapio();
    const setItemOriginal = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (chave, valor) {
      if (String(chave).startsWith("kora.carrinho")) throw new DOMException("cheio", "QuotaExceededError");
      return setItemOriginal.call(this, chave, valor);
    });
    pegarCerveja();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Não deu para guardar neste celular o pedido que você está montando. Lance antes de sair ou recarregar.",
    );
    sair();
    const pergunta = screen.getByRole("alertdialog", { name: "1 item ainda não foi lançado" });
    expect(pergunta).toHaveTextContent("Não deu para guardar neste celular: se você sair sem lançar, ele pode se perder.");
    expect(pergunta).not.toHaveTextContent("fica guardado");
  });

  // Ajuste da revisão (segurança A-1), a sonda do verificador: o carrinho levado para a
  // página do Wi-Fi do caixa voltava só com "voltou", e lançar mandava em dobro.
  it("o carrinho levado para a página do Wi-Fi do caixa volta dizendo isso, e o lançamento mostra a linha fixa", async () => {
    const primeira = await abrirComCardapio({ redeOnline: false, ponteEndereco: "http://192.168.0.10:8787/palm.html" });
    pegarCerveja();
    pegarCerveja();
    fireEvent.click(screen.getByRole("button", { name: "Sem internet, lançar pelo Wi-Fi do caixa" }));
    primeira.unmount();

    await abrirComCardapio();
    expect(carrinho()).toHaveTextContent("2 itens");
    expect(screen.getByRole("status")).toHaveTextContent(
      "O pedido que você estava montando voltou. Ele foi levado para a página do Wi-Fi do caixa e pode já ter sido lançado por lá. "
      + "Confira se ele já está na comanda: se não estiver, lance; se estiver, limpe o carrinho.",
    );
    const LINHA = "Este pedido pode já ter sido lançado pela página do Wi-Fi do caixa. Confira na comanda antes de lançar.";
    fireEvent.click(carrinho());
    expect(within(screen.getByRole("dialog", { name: "Carrinho" })).getByText(LINHA)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Lançar pedido" }));
    expect(within(screen.getByRole("dialog", { name: "Lançar Pedido" })).getByText(LINHA)).toBeInTheDocument();
  });
});
