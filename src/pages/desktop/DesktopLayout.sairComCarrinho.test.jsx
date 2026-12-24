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
import { textoDeGuardadosSemInternet } from "@/features/comandas/regras/esperasGuardadas";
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

function montar(extra = {}) {
  const base = {
    caixaAberto: true, pending: [comanda], products: [HAMBURGUER], sales: [],
    currentUser: { id: 1, name: "Caixa", username: "caixa1", role: "caixa", permissions: { pdv: true } },
    logout, updatePending,
    addPending: vi.fn(() => Promise.resolve({ error: null })),
    removePending: vi.fn(() => Promise.resolve({ error: null })),
    ...extra,
  };
  setAppMock(base);
  const arvore = () => (
    <MemoryRouter initialEntries={["/app/pdv"]}>
      <Routes>
        <Route path="/app" element={<DesktopLayout />}>
          <Route path="pdv" element={<PDVPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
  const tela = render(arvore());
  // O contexto muda (o caixa fecha ou reabre) e a tela desenha de novo.
  return { mudar: (mudancas) => act(() => { setAppMock({ ...base, ...mudancas }); tela.rerender(arvore()); }) };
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

// Ajuste da revisão da rodada 293 (A-1 da revisão de segurança). A guarda do
// Sair olhava só o carrinho, mas a pergunta só aparece na tela de vender. Com o
// caixa fechado (ou a tela conectando ao caixa) e item no carrinho, o Sair não
// fazia nada, e a pergunta guardada aparecia sozinha quando o caixa reabria,
// tirando do sistema quem tinha acabado de abrir.
describe("o Sair fora da tela de vender (ajuste da revisão, A-1)", () => {
  it.each([
    ["o caixa fecha", { caixaAberto: false }, /Caixa fechado/],
    ["a tela volta a conectar ao caixa", { loading: true }, /Conectando ao caixa/],
  ])("%s com item no carrinho: o Sair sai direto, sem pergunta", async (_caso, mudancas, naTela) => {
    const tela = montar();
    await entrarComUmItem();
    tela.mudar(mudancas);
    expect(screen.getByText(naTela)).toBeInTheDocument();

    await sair();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("o Sair tocado com o caixa fechado não deixa pergunta para quando o caixa reabrir", async () => {
    const tela = montar();
    await entrarComUmItem();
    tela.mudar({ caixaAberto: false });
    await sair();
    tela.mudar({ caixaAberto: true });

    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("a pergunta aberta sai quando o caixa fecha e não volta sozinha quando ele reabre", async () => {
    const tela = montar();
    await entrarComUmItem();
    await sair();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    tela.mudar({ caixaAberto: false });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    tela.mudar({ caixaAberto: true });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).not.toHaveBeenCalled();

    // De volta à venda, o item continua no carrinho, e o Sair pergunta de novo.
    expect(screen.getByText(/Adicionando \(1\)/)).toBeInTheDocument();
    await sair();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("1 item ainda não foi lançado");
  });
});

// Ajuste da revisão da rodada 293 (ponto 1). O Sair tocado durante um
// lançamento abria a pergunta, e ela ficava aberta depois que o lançamento
// terminava, com "0 itens ainda não foram lançados" e sem o nome da comanda; o
// "Lançar e sair" fechava a janela e não saía.
describe("o Sair no meio de um lançamento (ajuste da revisão)", () => {
  let soltar;
  const segurarLancamento = (resposta) => {
    updatePending = vi.fn(() => new Promise((resolver) => { soltar = () => resolver(resposta); }));
  };
  const lancarSemEsperar = () => clicar(screen.getByRole("button", { name: /Lançar pedido/ }));
  const terminarLancamento = () => act(async () => { soltar(); });

  it("a pergunta espera o lançamento e, gravado o pedido, sai sem perguntar de novo", async () => {
    segurarLancamento({ error: null });
    montar();
    await entrarComUmItem();
    await lancarSemEsperar();
    await sair();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("1 item ainda não foi lançado");
    expect(screen.getByRole("button", { name: "Lançar e sair" })).toBeDisabled();
    expect(logout).not.toHaveBeenCalled();

    await terminarLancamento();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(updatePending).toHaveBeenCalledTimes(1);
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("o lançamento que falha deixa a pergunta aberta, com o item e o Lançar e sair liberado", async () => {
    segurarLancamento({ error: { message: "falhou" } });
    montar();
    await entrarComUmItem();
    await lancarSemEsperar();
    await sair();

    await terminarLancamento();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("1 item ainda não foi lançado");
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Comanda 33");
    expect(screen.getByRole("button", { name: "Lançar e sair" })).toBeEnabled();
  });

  it("o Voltar no meio do lançamento: a pergunta some quando ele termina, e ninguém sai do sistema", async () => {
    segurarLancamento({ error: null });
    montar();
    await entrarComUmItem();
    await lancarSemEsperar();
    await clicar(screen.getByRole("button", { name: /Voltar/ }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("1 item ainda não foi lançado");

    await terminarLancamento();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument();
  });

  it("o Sair tocado de novo enquanto o Lançar e sair grava: a tela sai uma vez só, sem pergunta sobrando", async () => {
    segurarLancamento({ error: null });
    montar();
    await entrarComUmItem();
    await sair();
    await clicar(screen.getByRole("button", { name: "Lançar e sair" }));
    await sair();
    expect(screen.getByRole("button", { name: "Lançar e sair" })).toBeDisabled();

    await terminarLancamento();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("sem internet, o lançamento vai para a fila: não sai, e o aviso diz onde o pedido está", async () => {
    segurarLancamento({ error: null, offline: true });
    montar({ redeOnline: false });
    await entrarComUmItem();
    await lancarSemEsperar();
    await sair();

    await terminarLancamento();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(textoDeGuardadosSemInternet(1));
  });
});

// Ajuste da revisão da rodada 293: a pergunta é sobre o carrinho. Quando ele
// esvazia por outro motivo com ela aberta, ela fecha e a tela diz o que houve.
describe("a pergunta com o carrinho esvaziado por outro aparelho (ajuste da revisão)", () => {
  it("a comanda encerrada em outro aparelho com a pergunta aberta: a pergunta fecha, o aviso diz o que houve, e ninguém sai", async () => {
    const tela = montar();
    await entrarComUmItem();
    await sair();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    tela.mudar({ pending: [] });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText("Comanda 33 foi encerrada em outro dispositivo.")).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });
});

// Ajuste da revisão da rodada 293 (A-2 da revisão de segurança). Sem internet,
// o "Lançar e sair" do computador saía com o pedido só na fila deste aparelho,
// que só sobe com alguém no sistema. Vale a regra da rodada 281, a do celular:
// não sai, e o aviso diz onde o pedido está e para continuar no sistema.
describe("o Lançar e sair sem internet no computador (ajuste da revisão, A-2)", () => {
  it("o pedido foi para a fila do computador: não sai, e o aviso diz para continuar no sistema", async () => {
    updatePending = vi.fn(() => Promise.resolve({ error: null, offline: true }));
    montar({ redeOnline: false });
    await entrarComUmItem();
    await sair();
    await clicar(screen.getByRole("button", { name: "Lançar e sair" }));

    expect(updatePending).toHaveBeenCalledTimes(1);
    expect(logout).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(textoDeGuardadosSemInternet(1));
    expect(screen.queryByText(/Pedido lançado/)).toBeNull();

    // O carrinho já foi para a fila: o Sair de depois sai, como antes.
    await sair();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("a comanda aberta agora, que foi para a fila, também segura a saída", async () => {
    const addPending = vi.fn(() => Promise.resolve({ error: null, offline: true }));
    montar({ modoPdv: "balcao", pending: [], addPending, redeOnline: false });
    fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "33" } });
    await clicar(screen.getByRole("button", { name: /Abrir Comanda 33/ }));
    await clicar(screen.getAllByText("Hambúrguer")[0]);
    await sair();
    await clicar(screen.getByRole("button", { name: "Lançar e sair" }));

    expect(addPending).toHaveBeenCalledTimes(1);
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(textoDeGuardadosSemInternet(1));
  });
});
