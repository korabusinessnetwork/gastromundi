// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, waitFor, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/**
 * Rodada 293 (g18, QA de 24/12/2026): no celular, o Sair perguntava só quando
 * havia pedido em espera. Com itens no carrinho e nada em espera, saía direto,
 * e o pedido sumia sem aviso. Agora faz a mesma pergunta do Voltar do
 * computador: Lançar e sair, Sair sem lançar, Continuar no pedido.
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
import MobilePage from "./MobilePage";

const LOJA = "aaaaaaaa-0000-0000-0000-000000000001";
const ANA = { id: 1, name: "Ana Souza", username: "ana", role: "garcom", auth_id: "auth-ana", permissions: {} };
const CERVEJA = { id: 1, name: "Cerveja", price: 16, category: "Bebidas" };

let logout, addPending, updatePending;

async function abrir(extra = {}) {
  guardarTokenDeTeste(tokenDe({ tenantId: LOJA, authId: ANA.auth_id }));
  setAppMock({
    caixaAberto: true, loading: false, pending: [], products: [CERVEJA], sales: [], currentUser: ANA,
    logout, addPending, updatePending, ...extra,
  });
  render(<MemoryRouter><MobilePage /></MemoryRouter>);
  await waitFor(() => expect(screen.getByRole("button", { name: /Cerveja/ })).toBeEnabled());
}

const pegarCerveja = () => fireEvent.click(screen.getByRole("button", { name: /Cerveja/ }));
const sair = () => fireEvent.click(screen.getByRole("button", { name: "Sair" }));
const pergunta = () => screen.getByRole("alertdialog", { name: "1 item ainda não foi lançado" });

function digitarComanda(numero) {
  const teclado = screen.getByRole("group", { name: "Teclado numérico da comanda" });
  for (const d of numero) fireEvent.click(within(teclado).getByRole("button", { name: d }));
}

function deixarEmEspera(comanda) {
  pegarCerveja();
  fireEvent.click(screen.getByRole("button", { name: "Abrir carrinho do pedido" }));
  fireEvent.click(screen.getByRole("button", { name: "Lançar pedido" }));
  digitarComanda(comanda);
  fireEvent.click(screen.getByRole("button", { name: /Deixar em espera/ }));
}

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

describe("MobilePage, Sair com itens que ainda não foram lançados (g18)", () => {
  it("pergunta antes, com as três escolhas do Voltar, e não sai", async () => {
    await abrir();
    pegarCerveja();
    sair();

    expect(logout).not.toHaveBeenCalled();
    const janela = pergunta();
    // Rodada 314: o carrinho fica guardado no celular, e a pergunta diz isso em
    // vez de "eles somem do pedido".
    expect(janela).toHaveTextContent(
      "Se você sair sem lançar, ele fica guardado neste celular só para você e volta quando você entrar de novo, por até 2 horas.",
    );
    expect(within(janela).getByRole("button", { name: "Lançar e sair" })).toBeInTheDocument();
    expect(within(janela).getByRole("button", { name: "Sair sem lançar" })).toBeInTheDocument();
    expect(within(janela).getByRole("button", { name: "Continuar no pedido" })).toBeInTheDocument();
  });

  it("Continuar no pedido não sai e o item continua no carrinho", async () => {
    await abrir();
    pegarCerveja();
    sair();
    fireEvent.click(within(pergunta()).getByRole("button", { name: "Continuar no pedido" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Abrir carrinho do pedido" })).toHaveTextContent("1 item");
  });

  it("Sair sem lançar sai sem gravar nada no banco", async () => {
    await abrir();
    pegarCerveja();
    sair();
    fireEvent.click(within(pergunta()).getByRole("button", { name: "Sair sem lançar" }));

    expect(addPending).not.toHaveBeenCalled();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("Sair sem lançar, com pedido em espera, ainda pergunta pela espera antes de sair", async () => {
    await abrir();
    deixarEmEspera("7");
    pegarCerveja();
    sair();
    fireEvent.click(within(pergunta()).getByRole("button", { name: "Sair sem lançar" }));

    expect(logout).not.toHaveBeenCalled();
    // Rodada 314: o carrinho continua guardado, e a pergunta das esperas diz que
    // há um pedido sendo montado.
    expect(screen.getByRole("alertdialog", { name: "Sair com 1 pedido em espera e um sendo montado?" })).toBeInTheDocument();
  });

  it("Lançar e sair abre o lançamento, grava o pedido e sai com o aviso", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await abrir();
    pegarCerveja();
    sair();
    fireEvent.click(within(pergunta()).getByRole("button", { name: "Lançar e sair" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Lançar Pedido" })).toBeInTheDocument();
    digitarComanda("12");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Criar e Lançar" })); });

    // O celular abre a comanda e grava os itens nela, em dois passos.
    expect(addPending).toHaveBeenCalledWith(expect.objectContaining({ comanda: "12" }));
    expect(updatePending).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ total: 16 }), expect.anything());
    expect(await screen.findByText("1 pedido enviado. Saindo do sistema.")).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(2000); });
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("Lançar e sair, e o lançamento fechado sem lançar: não sai, e lançar depois também não tira do sistema", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await abrir();
    pegarCerveja();
    sair();
    fireEvent.click(within(pergunta()).getByRole("button", { name: "Lançar e sair" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Lançar Pedido" })).getByRole("button", { name: "Fechar" }));
    expect(logout).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Abrir carrinho do pedido" }));
    fireEvent.click(screen.getByRole("button", { name: "Lançar pedido" }));
    digitarComanda("12");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Criar e Lançar" })); });
    expect(addPending).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(logout).not.toHaveBeenCalled();
  });

  it("Lançar e sair que dá erro não sai: o lançamento fica aberto com o erro", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    addPending = vi.fn(() => Promise.resolve({ error: { message: "rede caiu" } }));
    await abrir();
    pegarCerveja();
    sair();
    fireEvent.click(within(pergunta()).getByRole("button", { name: "Lançar e sair" }));
    digitarComanda("12");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Criar e Lançar" })); });

    expect(await screen.findByText("Erro ao lançar. Tente de novo.")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(logout).not.toHaveBeenCalled();
  });

  // A regra da rodada 281: o pedido que foi para a fila do aparelho só sobe com
  // alguém no sistema. Sair agora deixaria a cozinha sem ele.
  it("sem internet, Lançar e sair não sai: a tela diz que o pedido ficou guardado para enviar", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    addPending = vi.fn(() => Promise.resolve({ error: null, offline: true }));
    await abrir({ redeOnline: false });
    pegarCerveja();
    sair();
    fireEvent.click(within(pergunta()).getByRole("button", { name: "Lançar e sair" }));
    digitarComanda("12");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Criar e Lançar" })); });

    const aviso = "Sem internet, 1 pedido ficou guardado para enviar e vai para a cozinha quando ela voltar. Continue no sistema até lá.";
    expect(await screen.findByText(aviso)).toBeInTheDocument();
    // O aviso fica o tempo dele (6 segundos), sem ser apagado pelo de sucesso.
    // O aviso guarda o texto ao sumir: o que diz se ele está na tela é a classe.
    // Em dois passos: o apagar do aviso agenda o sumiço, que só corre no passo seguinte.
    act(() => { vi.advanceTimersByTime(3500); });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByText(aviso)).toHaveClass("toast--visible");
    act(() => { vi.advanceTimersByTime(6000); });
    expect(logout).not.toHaveBeenCalled();
  });

  it("Lançar e sair, com pedido em espera, junta o carrinho às esperas e sai quando todos forem enviados", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await abrir();
    deixarEmEspera("7");
    pegarCerveja();
    sair();
    fireEvent.click(within(pergunta()).getByRole("button", { name: "Lançar e sair" }));
    digitarComanda("12");
    fireEvent.click(screen.getByRole("button", { name: "Revisar e lançar todos (2)" }));

    const folha = screen.getByRole("dialog", { name: "Pedidos em espera" });
    fireEvent.click(within(folha).getByRole("button", { name: /Enviar todos/ }));
    expect(await screen.findByText("2 pedidos enviados. Saindo do sistema.")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2000); });
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("sem nada no carrinho e sem espera, Sair continua saindo direto", async () => {
    await abrir();
    sair();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(logout).toHaveBeenCalledTimes(1);
  });
});
