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
          <Route path="clientes" element={<p>Tela de clientes</p>} />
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

// Ajuste da revisão da rodada 293 (ponto 1) e segundo ajuste (o menor da
// segunda revisão). O Sair tocado durante um lançamento abria a pergunta com o
// "Sair sem lançar" ativo, que tirava do sistema com o envio ainda em andamento:
// sem internet, o pedido caía na fila do aparelho sem ninguém no sistema. Agora
// é a regra do celular (rodada 281): no meio do lançamento, o Sair não sai nem
// pergunta, e o aviso pede para esperar.
const ESPERE_O_LANCAMENTO = "O pedido está sendo lançado. Espere terminar para sair.";
const ESPERE_PARA_VOLTAR = "O pedido está sendo lançado. Espere terminar para voltar.";

describe("o Sair no meio de um lançamento (segundo ajuste da revisão)", () => {
  let soltar;
  const segurarLancamento = (resposta) => {
    updatePending = vi.fn(() => new Promise((resolver) => { soltar = () => resolver(resposta); }));
  };
  const lancarSemEsperar = () => clicar(screen.getByRole("button", { name: /Lançar pedido/ }));
  const terminarLancamento = () => act(async () => { soltar(); });

  it("o Sair no meio do Lançar pedido não pergunta nem sai: o aviso pede para esperar, e nada tira do sistema antes de o lançamento voltar", async () => {
    segurarLancamento({ error: null });
    montar();
    await entrarComUmItem();
    await lancarSemEsperar();
    await sair();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sair sem lançar" })).toBeNull();
    expect(screen.getByText(ESPERE_O_LANCAMENTO)).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();

    // A saída não fica guardada para depois: quem pediu para sair vê o aviso e
    // toca de novo quando o lançamento terminar, já sem nada no carrinho.
    await terminarLancamento();
    expect(updatePending).toHaveBeenCalledTimes(1);
    expect(logout).not.toHaveBeenCalled();
    await sair();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("o lançamento que falha: o item fica, e o Sair seguinte pergunta com as escolhas liberadas", async () => {
    segurarLancamento({ error: { message: "falhou" } });
    montar();
    await entrarComUmItem();
    await lancarSemEsperar();
    await sair();

    await terminarLancamento();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByText(/Adicionando \(1\)/)).toBeInTheDocument();
    await sair();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("1 item ainda não foi lançado");
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Comanda 33");
    expect(screen.getByRole("button", { name: "Lançar e sair" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Sair sem lançar" })).toBeEnabled();
  });

  // Ajuste da revisão do segundo ajuste (ponto 1). O Voltar no meio do
  // lançamento abria a pergunta "1 item ainda não foi lançado", com "Se você
  // sair agora sem lançar, eles somem do pedido." e as duas saídas travadas:
  // uma frase falsa, porque o pedido já está indo para a cozinha. Vale a regra
  // do Sair: o aviso pede para esperar, e a pergunta não abre.
  it("o Voltar no meio do Lançar pedido não abre a pergunta: o aviso pede para esperar, e a tela volta para a lista quando o lançamento termina", async () => {
    segurarLancamento({ error: null });
    montar();
    await entrarComUmItem();
    await lancarSemEsperar();
    await clicar(screen.getByRole("button", { name: /Voltar/ }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByText("Se você sair agora sem lançar, eles somem do pedido.")).toBeNull();
    expect(screen.getByText(ESPERE_PARA_VOLTAR)).toBeInTheDocument();

    await terminarLancamento();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument();
    expect(screen.getByText(/Pedido lançado!/)).toBeInTheDocument();
  });

  // O mesmo ponto 1, pelo único caminho que sobrava: a pergunta já aberta e o
  // "Lançar pedido" alcançado por trás dela (o teclado chega nele). A pergunta
  // fecha quando o lançamento começa, em vez de ficar dizendo que os itens
  // somem com eles já indo para a cozinha.
  it("a pergunta aberta e o Lançar pedido tocado por trás dela: a pergunta fecha quando o lançamento começa, e ninguém sai do sistema", async () => {
    segurarLancamento({ error: null });
    montar();
    await entrarComUmItem();
    await sair();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await lancarSemEsperar();
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await terminarLancamento();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByText(/Pedido lançado!/)).toBeInTheDocument();
  });

  // Ajuste da revisão do segundo ajuste (ponto 2). Sem internet, o pedido do
  // lançamento em que o Sair foi recusado ia para a fila deste computador, e a
  // tela dizia só "Pedido lançado!": a frase de esperar dava a entender que,
  // terminado o lançamento, sair era seguro. Agora o aviso fixo diz onde o
  // pedido está e para continuar no sistema, o mesmo do "Lançar e sair".
  it.each([
    ["Lançar pedido", lancarSemEsperar],
    ["Lançar e sair da pergunta do Voltar", async () => {
      await clicar(screen.getByRole("button", { name: /Voltar/ }));
      await clicar(screen.getByRole("button", { name: "Lançar e sair" }));
    }],
  ])("sem internet, o Sair recusado no meio do %s: o pedido foi para a fila, e o aviso fixo diz que ficou guardado, sem o Pedido lançado!", async (_caso, lancarDoJeito) => {
    segurarLancamento({ error: null, offline: true });
    montar({ redeOnline: false });
    await entrarComUmItem();
    await lancarDoJeito();
    await sair();
    expect(screen.getByText(ESPERE_O_LANCAMENTO)).toBeInTheDocument();

    await terminarLancamento();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(textoDeGuardadosSemInternet(1));
    expect(screen.queryByText(/Pedido lançado!/)).toBeNull();
  });

  it("com internet, o Sair recusado no meio do Lançar pedido não muda o fim: Pedido lançado!, sem aviso fixo", async () => {
    segurarLancamento({ error: null });
    montar();
    await entrarComUmItem();
    await lancarSemEsperar();
    await sair();

    await terminarLancamento();
    expect(screen.getByText(/Pedido lançado!/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

// Segundo ajuste da revisão da rodada 293 (o importante). O "Lançar e sair"
// guardava a saída antes de esperar o lançamento e a chamava na volta, mesmo
// que a pessoa já tivesse saído por outro caminho. A saída que o layout passa
// é a da sessão de agora: uma resposta lenta tiraria do sistema quem entrou
// depois neste computador. A saída pedida só vale enquanto o fluxo que a pediu
// está vivo, e acontece uma vez só.
describe("a saída do Lançar e sair acontece uma vez só (segundo ajuste da revisão)", () => {
  let soltar;
  const segurarLancamento = (resposta) => {
    updatePending = vi.fn(() => new Promise((resolver) => { soltar = () => resolver(resposta); }));
  };
  const terminarLancamento = () => act(async () => { soltar(); });
  const lancarESairSemEsperar = async () => {
    await sair();
    await clicar(screen.getByRole("button", { name: "Lançar e sair" }));
  };

  it("Lançar e sair e depois o Sair: nenhuma escolha de sair aparece, e a saída acontece uma vez só quando o lançamento volta", async () => {
    segurarLancamento({ error: null });
    montar();
    await entrarComUmItem();
    await lancarESairSemEsperar();
    await sair();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sair sem lançar" })).toBeNull();
    expect(screen.getByText(ESPERE_O_LANCAMENTO)).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();

    await terminarLancamento();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  // Ajuste da revisão do segundo ajuste (ponto 1, a sonda S1): o Voltar no
  // meio do "Lançar e sair" também não abre a pergunta. A saída já pedida segue
  // o caminho dela: sai uma vez, na volta do lançamento gravado.
  it("Lançar e sair e depois o Voltar: a pergunta não abre, o aviso pede para esperar, e a saída acontece uma vez só quando o lançamento volta", async () => {
    segurarLancamento({ error: null });
    montar();
    await entrarComUmItem();
    await lancarESairSemEsperar();
    await clicar(screen.getByRole("button", { name: /Voltar/ }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText(ESPERE_PARA_VOLTAR)).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();

    await terminarLancamento();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  // Rodada 334 (TD086): estes dois testes cobravam o Sair que saía na hora fora
  // da tela de vender, com o lançamento correndo (o logout antes de ele voltar).
  // Agora a guarda de envio do layout segura o Sair e a troca de tela pelo menu
  // até o lançamento voltar, e a saída continua acontecendo uma vez só.
  it("Lançar e sair, depois o menu e o Sair: os dois esperam, e a saída acontece uma vez só, quando o lançamento volta", async () => {
    segurarLancamento({ error: null });
    montar({ currentUser: { id: 1, name: "Caixa", username: "caixa1", role: "caixa", permissions: { pdv: true, clientes: true } } });
    await entrarComUmItem();
    await lancarESairSemEsperar();
    await clicar(screen.getByRole("link", { name: /Clientes/ }));
    expect(screen.queryByText("Tela de clientes")).toBeNull();
    await sair();
    expect(logout).not.toHaveBeenCalled();

    await terminarLancamento();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("Lançar e sair, depois a tela conectando ao caixa e o Sair: o Sair espera, a saída pedida desiste, e o toque seguinte sai uma vez", async () => {
    segurarLancamento({ error: null });
    const tela = montar();
    await entrarComUmItem();
    await lancarESairSemEsperar();
    tela.mudar({ loading: true });
    expect(screen.getByText(/Conectando ao caixa/)).toBeInTheDocument();
    await sair();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByText(ESPERE_O_LANCAMENTO)).toBeInTheDocument();

    await terminarLancamento();
    expect(logout).not.toHaveBeenCalled();
    await sair();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("a tela de vender sai no meio do Lançar e sair: a saída pedida desiste, e ninguém sai quando o lançamento volta", async () => {
    segurarLancamento({ error: null });
    const tela = montar();
    await entrarComUmItem();
    await lancarESairSemEsperar();
    tela.mudar({ caixaAberto: false });

    await terminarLancamento();
    expect(logout).not.toHaveBeenCalled();
  });

  it("sem internet, o Lançar e sair com o Sair tocado no meio: não sai, e o aviso diz onde o pedido está", async () => {
    segurarLancamento({ error: null, offline: true });
    montar({ redeOnline: false });
    await entrarComUmItem();
    await lancarESairSemEsperar();
    await sair();
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await terminarLancamento();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(textoDeGuardadosSemInternet(1));
  });
});

// Ajuste da revisão da rodada 293: quando a comanda some com a pergunta aberta, ela
// fecha e a tela diz o que houve. Rodada 348: o item continua no carrinho, em vez de
// sumir com a comanda, e o Sair pergunta de novo.
describe("a pergunta com a comanda encerrada em outro aparelho (ajuste da revisão)", () => {
  it("a pergunta fecha, o aviso diz o que houve, o item continua no carrinho, e ninguém sai", async () => {
    const tela = montar();
    await entrarComUmItem();
    await sair();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    // Era a única: a tela pergunta ao banco antes de afirmar que ela fechou (ajuste 3 da revisão).
    await act(async () => tela.mudar({ pending: [] }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText(/^A Comanda 33 foi fechada em outro aparelho.*Ele continua no carrinho/)).toBeInTheDocument();
    expect(screen.getByText(/Adicionando \(1\)/)).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();

    await sair();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("1 item ainda não foi lançado");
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

// Integração da rodada 293 (revisão do terceiro ajuste). O "Finalizar comanda"
// grava o carrinho na comanda antes de abrir a conta, e essa gravação não
// contava como lançamento: no meio dela, o Sair abria a pergunta "eles somem do
// pedido" com o "Sair sem lançar" livre (a pessoa saía do sistema antes de a
// gravação voltar), e o Voltar seguido do "Sair sem lançar" fazia a tela dizer
// "undefined foi encerrada em outro dispositivo." quando a gravação voltava.
describe("o Sair e o Voltar no meio do Finalizar comanda (integração da rodada 293)", () => {
  let soltar;
  const segurarGravacao = (resposta) => {
    updatePending = vi.fn(() => new Promise((resolver) => { soltar = () => resolver(resposta); }));
  };
  const finalizarSemEsperar = async () => {
    await clicar(screen.getByRole("button", { name: /Finalizar comanda/ }));
    await clicar(screen.getByRole("button", { name: "Sim, finalizar" }));
  };
  const terminarGravacao = () => act(async () => { soltar(); });

  it("o Sair no meio da gravação não pergunta nem sai: o aviso pede para esperar, e a conta abre quando a gravação volta", async () => {
    segurarGravacao({ error: null });
    montar();
    await entrarComUmItem();
    await finalizarSemEsperar();
    await sair();
    expect(screen.queryByRole("button", { name: "Sair sem lançar" })).toBeNull();
    expect(screen.getByText(ESPERE_O_LANCAMENTO)).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();

    await terminarGravacao();
    expect(updatePending).toHaveBeenCalledTimes(1);
    expect(logout).not.toHaveBeenCalled();
    expect(screen.queryByText(/foi encerrada em outro dispositivo/)).toBeNull();
    expect(screen.getAllByText("Finalizar comanda").length).toBeGreaterThan(0);
  });

  it("o Voltar no meio da gravação não abre a pergunta: o aviso pede para esperar, e a conta abre quando a gravação volta", async () => {
    segurarGravacao({ error: null });
    montar();
    await entrarComUmItem();
    await finalizarSemEsperar();
    await clicar(screen.getByRole("button", { name: /Voltar/ }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText(ESPERE_PARA_VOLTAR)).toBeInTheDocument();

    await terminarGravacao();
    expect(screen.queryByText(/undefined/)).toBeNull();
    expect(screen.queryByText(/foi encerrada em outro dispositivo/)).toBeNull();
    expect(screen.getAllByText("Finalizar comanda").length).toBeGreaterThan(0);
  });

  // Revisão da integração: o Finalizar marcava o lançamento só para o Sair e o
  // Voltar, e o Lançar pedido continuava tocável no meio dele. Saíam duas
  // gravações do mesmo carrinho (o item dobrava na comanda), e a que voltasse
  // primeiro soltava a guarda da outra, deixando o Sair tirar do sistema no
  // meio do lançamento.
  it("no meio da gravação do Finalizar, o Lançar pedido fica travado com Salvando, e o carrinho é gravado uma vez só", async () => {
    segurarGravacao({ error: null });
    montar();
    await entrarComUmItem();
    await finalizarSemEsperar();
    expect(screen.queryByRole("button", { name: /Lançar pedido/ })).toBeNull();
    const salvando = screen.getByRole("button", { name: "Salvando..." });
    expect(salvando).toBeDisabled();
    await clicar(salvando);
    expect(updatePending).toHaveBeenCalledTimes(1);

    await terminarGravacao();
    expect(updatePending).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText("Finalizar comanda").length).toBeGreaterThan(0);
  });

  it("no meio do Lançar pedido, o Finalizar comanda fica travado", async () => {
    segurarGravacao({ error: null });
    montar();
    await entrarComUmItem();
    await clicar(screen.getByRole("button", { name: /Lançar pedido/ }));
    expect(screen.getByRole("button", { name: /Finalizar comanda/ })).toBeDisabled();
    await terminarGravacao();
    expect(updatePending).toHaveBeenCalledTimes(1);
  });

  it("o Sim, finalizar confirmado com o lançamento no ar não some calado: a tela pede para esperar e nada é gravado de novo", async () => {
    segurarGravacao({ error: null });
    montar();
    await entrarComUmItem();
    await clicar(screen.getByRole("button", { name: /Finalizar comanda/ }));
    // O Lançar pedido tocado por trás da confirmação, que já estava aberta.
    await clicar(screen.getByRole("button", { name: /Lançar pedido/ }));
    await clicar(screen.getByRole("button", { name: "Sim, finalizar" }));
    expect(screen.getByText("O pedido está sendo lançado. Espere terminar para fechar a conta.")).toBeInTheDocument();
    expect(updatePending).toHaveBeenCalledTimes(1);
    await terminarGravacao();
    expect(updatePending).toHaveBeenCalledTimes(1);
  });

  it("a gravação que falha: o item fica, a conta não abre, e o Sair seguinte pergunta com as escolhas liberadas", async () => {
    segurarGravacao({ error: { message: "falhou" } });
    montar();
    await entrarComUmItem();
    await finalizarSemEsperar();
    await terminarGravacao();
    expect(screen.getByText(/Adicionando \(1\)/)).toBeInTheDocument();
    await sair();
    expect(screen.getByRole("button", { name: "Sair sem lançar" })).toBeEnabled();
    expect(logout).not.toHaveBeenCalled();
  });
});
