// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useNavigate } from "react-router-dom";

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
 * Rodada 334 (TD086, resíduo da rodada 293). Só a tela de vender sabia que um
 * lançamento estava correndo. Com o caixa fechado ou a tela conectando ao caixa
 * no meio dele, ou a pessoa em outra tela, o Sair saía na hora e o lançamento
 * gravava depois; sem internet, o pedido ficava na fila do computador até alguém
 * entrar nele. Agora o layout tem a guarda de envio: enquanto um lançamento corre,
 * o Sair e a troca de tela pelo menu esperam, com a frase do Voltar da rodada 293.
 * Sem internet, o Sair com pedido guardado neste computador pergunta antes, com o
 * caminho da rodada 281 (continuar no sistema até a internet voltar). O menu com
 * item no carrinho faz a pergunta do Voltar.
 */

const ESPERE_PARA_SAIR = "O pedido está sendo lançado. Espere terminar para sair.";
const ESPERE_PARA_TROCAR_DE_TELA = "O pedido está sendo lançado. Espere terminar para trocar de tela.";

let logout, updatePending, soltar, navegarPorFora;

const comanda = { id: "ORDEM33", comanda: "33", mesa: "9", garcom: "Bruno", status: "open", items: [], total: 0, created_at: new Date().toISOString() };
const HAMBURGUER = { id: 1, name: "Hambúrguer", price: 30, category: "Lanches", active: true };
const CAIXA = { id: 1, name: "Caixa", username: "caixa1", role: "caixa", permissions: { pdv: true, clientes: true } };

beforeEach(() => {
  vi.clearAllMocks();
  logout = vi.fn();
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
});

// Um caminho até outra tela que não passa pelo menu, como a ação de um aviso do
// Jarvas ou o Voltar do navegador.
function PorFora() {
  navegarPorFora = useNavigate();
  return null;
}

function montar(extra = {}) {
  const base = {
    caixaAberto: true, pending: [comanda], products: [HAMBURGUER], sales: [],
    currentUser: CAIXA,
    logout, updatePending,
    addPending: vi.fn(() => Promise.resolve({ error: null })),
    removePending: vi.fn(() => Promise.resolve({ error: null })),
    ...extra,
  };
  setAppMock(base);
  let atual = base;
  const arvore = () => (
    <MemoryRouter initialEntries={["/app/pdv"]}>
      <PorFora />
      <Routes>
        <Route path="/app" element={<DesktopLayout />}>
          <Route path="pdv" element={<PDVPage />} />
          <Route path="clientes" element={<p>Tela de clientes</p>} />
          <Route path="relatorio" element={<p>Tela do relatório</p>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
  const tela = render(arvore());
  return {
    mudar: (mudancas) => act(() => { atual = { ...atual, ...mudancas }; setAppMock(atual); tela.rerender(arvore()); }),
  };
}

const clicar = async (alvo) => { await act(async () => { fireEvent.click(alvo); }); };
const sair = () => clicar(screen.getByRole("button", { name: "Sair" }));
const menu = (nome) => clicar(screen.getByRole("link", { name: new RegExp(nome) }));
const segurarLancamento = (resposta) => {
  updatePending = vi.fn(() => new Promise((resolver) => { soltar = () => resolver(resposta); }));
};
const terminarLancamento = () => act(async () => { soltar(); });
const lancarPedido = () => clicar(screen.getByRole("button", { name: /Lançar pedido/ }));
const finalizarComanda = async () => {
  await clicar(screen.getByRole("button", { name: /Finalizar comanda/ }));
  await clicar(screen.getByRole("button", { name: "Sim, finalizar" }));
};

async function entrarComUmItem() {
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "33" } });
  await clicar(screen.getByRole("button", { name: /Comanda 33/ }));
  await clicar(screen.getAllByText("Hambúrguer")[0]);
  expect(screen.getByText(/Adicionando \(1\)/)).toBeInTheDocument();
}

describe("o Sair espera o lançamento fora da tela de vender (rodada 334, TD086)", () => {
  it.each([
    ["Lançar pedido", "o caixa fecha", lancarPedido, { caixaAberto: false }, /Caixa fechado/],
    ["Lançar pedido", "a tela volta a conectar ao caixa", lancarPedido, { loading: true }, /Conectando ao caixa/],
    ["Finalizar comanda", "o caixa fecha", finalizarComanda, { caixaAberto: false }, /Caixa fechado/],
  ])("no meio do %s, %s: o Sair não sai, pede para esperar, e o toque seguinte sai depois que o lançamento volta", async (_botao, _caso, comecar, mudancas, naTela) => {
    segurarLancamento({ error: null });
    const tela = montar();
    await entrarComUmItem();
    await comecar();
    tela.mudar(mudancas);
    expect(screen.getByText(naTela)).toBeInTheDocument();

    await sair();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByText(ESPERE_PARA_SAIR)).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();

    // A saída não fica guardada: o lançamento volta e ninguém sai sozinho.
    await terminarLancamento();
    expect(updatePending).toHaveBeenCalledTimes(1);
    expect(logout).not.toHaveBeenCalled();
    await sair();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("em outra tela, aberta por fora do menu com o lançamento correndo: o Sair espera", async () => {
    segurarLancamento({ error: null });
    montar();
    await entrarComUmItem();
    await lancarPedido();
    await act(async () => { navegarPorFora("/app/clientes"); });
    expect(screen.getByText("Tela de clientes")).toBeInTheDocument();

    await sair();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByText(ESPERE_PARA_SAIR)).toBeInTheDocument();

    await terminarLancamento();
    expect(logout).not.toHaveBeenCalled();
    await sair();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("em outra tela, sem internet: o lançamento que vai para a fila termina com o aviso fixo do pedido guardado, e ninguém sai", async () => {
    segurarLancamento({ error: null, offline: true });
    montar({ redeOnline: false });
    await entrarComUmItem();
    await lancarPedido();
    await act(async () => { navegarPorFora("/app/clientes"); });
    await sair();
    expect(logout).not.toHaveBeenCalled();

    await terminarLancamento();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(textoDeGuardadosSemInternet(1));
  });

  it("o caixa fecha no meio, sem internet: o fim do lançamento diz que o pedido ficou guardado, sem Pedido lançado!", async () => {
    segurarLancamento({ error: null, offline: true });
    const tela = montar({ redeOnline: false });
    await entrarComUmItem();
    await lancarPedido();
    tela.mudar({ caixaAberto: false });
    await sair();

    await terminarLancamento();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(textoDeGuardadosSemInternet(1));
    expect(screen.queryByText(/Pedido lançado!/)).toBeNull();
  });
});

describe("a troca de tela pelo menu espera o lançamento (rodada 334)", () => {
  it("no meio do lançamento, o menu não troca de tela e pede para esperar; terminado, troca na hora", async () => {
    segurarLancamento({ error: null });
    montar();
    await entrarComUmItem();
    await lancarPedido();
    await menu("Clientes");
    expect(screen.queryByText("Tela de clientes")).toBeNull();
    expect(screen.getByText(ESPERE_PARA_TROCAR_DE_TELA)).toBeInTheDocument();

    await terminarLancamento();
    expect(screen.queryByText("Tela de clientes")).toBeNull();
    await menu("Clientes");
    expect(screen.getByText("Tela de clientes")).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("o caixa fecha no meio do lançamento: o menu também espera", async () => {
    segurarLancamento({ error: null });
    const tela = montar();
    await entrarComUmItem();
    await lancarPedido();
    tela.mudar({ caixaAberto: false });
    await menu("Clientes");
    expect(screen.queryByText("Tela de clientes")).toBeNull();
    expect(screen.getByText(ESPERE_PARA_TROCAR_DE_TELA)).toBeInTheDocument();
    await terminarLancamento();
  });

  it("o Relatório com cadeado no meio do lançamento não abre a senha: pede para esperar", async () => {
    segurarLancamento({ error: null });
    montar();
    await entrarComUmItem();
    await lancarPedido();
    await clicar(screen.getByRole("button", { name: /Relatório/ }));
    expect(screen.queryByText("Acesso Restrito")).toBeNull();
    expect(screen.getByText(ESPERE_PARA_TROCAR_DE_TELA)).toBeInTheDocument();
    await terminarLancamento();
  });

  it("a tela estreita: o menu da gaveta fecha a gaveta e pede para esperar", async () => {
    const largura = window.innerWidth;
    try {
      segurarLancamento({ error: null });
      montar();
      await entrarComUmItem();
      await lancarPedido();
      // A janela estreita no meio do lançamento: o menu vira a gaveta.
      window.innerWidth = 600;
      await act(async () => {
        window.dispatchEvent(new Event("resize"));
        await new Promise((pronto) => setTimeout(pronto, 50));
      });
      await clicar(screen.getByRole("button", { name: "Abrir menu" }));
      await menu("Clientes");
      expect(screen.queryByText("Tela de clientes")).toBeNull();
      expect(screen.queryByRole("link", { name: /Clientes/ })).toBeNull();
      expect(screen.getByText(ESPERE_PARA_TROCAR_DE_TELA)).toBeInTheDocument();
      await terminarLancamento();
    } finally {
      window.innerWidth = largura;
    }
  });
});

describe("o menu com itens que ainda não foram lançados pergunta como o Voltar (rodada 334)", () => {
  it("pergunta antes, com as três escolhas, e Continuar no pedido fica com o item", async () => {
    montar();
    await entrarComUmItem();
    await menu("Clientes");

    expect(screen.queryByText("Tela de clientes")).toBeNull();
    const pergunta = screen.getByRole("alertdialog");
    expect(pergunta).toHaveTextContent("1 item ainda não foi lançado");
    expect(pergunta).toHaveTextContent("Comanda 33");
    expect(screen.getByRole("button", { name: "Lançar e sair" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sair sem lançar" })).toBeInTheDocument();

    await clicar(screen.getByRole("button", { name: "Continuar no pedido" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText(/Adicionando \(1\)/)).toBeInTheDocument();
    expect(screen.queryByText("Tela de clientes")).toBeNull();
  });

  it("Sair sem lançar troca de tela sem gravar e sem tirar do sistema", async () => {
    montar();
    await entrarComUmItem();
    await menu("Clientes");
    await clicar(screen.getByRole("button", { name: "Sair sem lançar" }));

    expect(updatePending).not.toHaveBeenCalled();
    expect(screen.getByText("Tela de clientes")).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("Lançar e sair grava e depois troca de tela, sem tirar do sistema", async () => {
    montar();
    await entrarComUmItem();
    await menu("Clientes");
    await clicar(screen.getByRole("button", { name: "Lançar e sair" }));

    expect(updatePending).toHaveBeenCalledWith("ORDEM33", expect.objectContaining({ total: 30 }), expect.anything());
    expect(screen.getByText("Tela de clientes")).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("sem internet, Lançar e sair pelo menu troca de tela: o pedido foi para a fila, e a pessoa continua no sistema", async () => {
    updatePending = vi.fn(() => Promise.resolve({ error: null, offline: true }));
    montar({ redeOnline: false });
    await entrarComUmItem();
    await menu("Clientes");
    await clicar(screen.getByRole("button", { name: "Lançar e sair" }));

    expect(updatePending).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Tela de clientes")).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("o lançamento que falha não troca de tela: o item fica e a tela diz que nada foi salvo", async () => {
    updatePending = vi.fn(() => Promise.resolve({ error: { message: "falhou" } }));
    montar();
    await entrarComUmItem();
    await menu("Clientes");
    await clicar(screen.getByRole("button", { name: "Lançar e sair" }));

    expect(screen.queryByText("Tela de clientes")).toBeNull();
    expect(await screen.findByText("Erro ao lançar o pedido, nada foi salvo. Tente novamente.")).toBeInTheDocument();
    expect(screen.getByText(/Adicionando \(1\)/)).toBeInTheDocument();
  });

  it("Frente de Caixa tocada de novo com item no carrinho também pergunta, em vez de apagar o carrinho calada", async () => {
    montar();
    await entrarComUmItem();
    await menu("Frente de Caixa");
    expect(screen.getByRole("alertdialog")).toHaveTextContent("1 item ainda não foi lançado");
    await clicar(screen.getByRole("button", { name: "Continuar no pedido" }));
    expect(screen.getByText(/Adicionando \(1\)/)).toBeInTheDocument();
  });

  it("o Relatório com cadeado e item no carrinho pergunta antes; Lançar e sair grava e abre a senha", async () => {
    montar();
    await entrarComUmItem();
    await clicar(screen.getByRole("button", { name: /Relatório/ }));
    expect(screen.queryByText("Acesso Restrito")).toBeNull();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("1 item ainda não foi lançado");

    await clicar(screen.getByRole("button", { name: "Lançar e sair" }));
    expect(updatePending).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Acesso Restrito")).toBeInTheDocument();
  });

  it("a tela estreita: o menu da gaveta fecha a gaveta, pergunta, e Sair sem lançar abre a outra tela", async () => {
    const largura = window.innerWidth;
    try {
      montar();
      await entrarComUmItem();
      window.innerWidth = 600;
      await act(async () => {
        window.dispatchEvent(new Event("resize"));
        await new Promise((pronto) => setTimeout(pronto, 50));
      });
      await clicar(screen.getByRole("button", { name: "Abrir menu" }));
      await menu("Clientes");
      expect(screen.queryByRole("link", { name: /Clientes/ })).toBeNull();
      expect(screen.getByRole("alertdialog")).toHaveTextContent("1 item ainda não foi lançado");

      await clicar(screen.getByRole("button", { name: "Sair sem lançar" }));
      expect(screen.getByText("Tela de clientes")).toBeInTheDocument();
      expect(updatePending).not.toHaveBeenCalled();
      expect(logout).not.toHaveBeenCalled();
    } finally {
      window.innerWidth = largura;
    }
  });

  it("o caixa fecha com a pergunta do menu aberta: ela sai e não troca de tela sozinha", async () => {
    const tela = montar();
    await entrarComUmItem();
    await menu("Clientes");
    tela.mudar({ caixaAberto: false });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    tela.mudar({ caixaAberto: true });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByText("Tela de clientes")).toBeNull();
  });
});

const PERGUNTA_DA_FILA = "Sair com pedidos guardados?";

describe("sem internet, o Sair com pedido guardado neste computador pergunta antes (rodada 334, regra da rodada 281)", () => {
  it("avisa que os pedidos ainda não foram lançados e oferece continuar no sistema; Continuar no sistema fica", async () => {
    montar({ redeOnline: false, pendenciasDaSessao: 3 });
    await sair();

    expect(logout).not.toHaveBeenCalled();
    const pergunta = screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA });
    expect(pergunta).toHaveTextContent("ainda não foram lançados");
    expect(pergunta).toHaveTextContent("Continue no sistema até lá.");
    await clicar(screen.getByRole("button", { name: "Continuar no sistema" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).not.toHaveBeenCalled();
  });

  it("Sair mesmo assim sai, uma vez", async () => {
    montar({ redeOnline: false, pendenciasDaSessao: 3 });
    await sair();
    await clicar(screen.getByRole("button", { name: "Sair mesmo assim" }));
    expect(logout).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  // O lançamento só começa por trás da pergunta (o teclado chega na tela de
  // vender por baixo dela), mas a regra é a mesma do Sair: nada tira do sistema
  // com um lançamento correndo.
  it("Sair mesmo assim com um lançamento começado por trás da pergunta também espera", async () => {
    segurarLancamento({ error: null });
    montar({ redeOnline: false, pendenciasDaSessao: 1 });
    await sair();
    expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    await entrarComUmItem();
    await lancarPedido();

    await clicar(screen.getByRole("button", { name: "Sair mesmo assim" }));
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByText(ESPERE_PARA_SAIR)).toBeInTheDocument();
    await terminarLancamento();
    expect(logout).not.toHaveBeenCalled();
  });

  it("vale em outra tela também", async () => {
    montar({ redeOnline: false, pendenciasDaSessao: 1 });
    await menu("Clientes");
    expect(screen.getByText("Tela de clientes")).toBeInTheDocument();
    await sair();
    expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("o computador que abriu sem internet, com a fila cheia, também pergunta", async () => {
    montar({ abriuSemInternet: true, pendenciasDaSessao: 2 });
    await sair();
    expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("o lançamento foi para a fila com o navegador dizendo que há internet (o link caiu): o Sair também pergunta", async () => {
    updatePending = vi.fn(() => Promise.resolve({ error: null, offline: true }));
    montar({ pendenciasDaSessao: 1 });
    await entrarComUmItem();
    await lancarPedido();
    await sair();
    expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("Lançar e sair sem internet: o aviso fixo, e o Sair seguinte pergunta pela fila", async () => {
    updatePending = vi.fn(() => Promise.resolve({ error: null, offline: true }));
    const tela = montar({ redeOnline: false });
    await entrarComUmItem();
    await sair();
    await clicar(screen.getByRole("button", { name: "Lançar e sair" }));
    expect(screen.getByRole("alert")).toHaveTextContent(textoDeGuardadosSemInternet(1));
    // A fila do computador ganhou o pedido.
    tela.mudar({ pendenciasDaSessao: 1 });

    await sair();
    expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("Sair sem lançar da pergunta do carrinho ainda faz a pergunta da fila, como a espera no celular", async () => {
    montar({ redeOnline: false, pendenciasDaSessao: 1 });
    await entrarComUmItem();
    await sair();
    await clicar(screen.getByRole("button", { name: "Sair sem lançar" }));

    expect(updatePending).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("o que espera outra coisa (a mensalidade, o caixa entrar) não segura o Sair: Continue no sistema não ajudaria", async () => {
    montar({ redeOnline: false, pendenciasDaSessao: 2, esperaDaFila: { motivo: "cargo", quantidade: 2 } });
    await sair();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("com internet, a fila sendo enviada não segura o Sair, como antes", async () => {
    montar({ pendenciasDaSessao: 2 });
    await sair();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("a fila esvaziou: o Sair volta a sair direto, e a marca do lançamento que foi para a fila cai junto", async () => {
    updatePending = vi.fn(() => Promise.resolve({ error: null, offline: true }));
    const tela = montar({ pendenciasDaSessao: 1 });
    await entrarComUmItem();
    await lancarPedido();
    tela.mudar({ pendenciasDaSessao: 0 });
    // Outra coisa entra na fila com internet (o envio de sempre): não é o pedido de antes.
    tela.mudar({ pendenciasDaSessao: 1 });

    await sair();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).toHaveBeenCalledTimes(1);
  });
});

describe("o caminho feliz, sem lançamento e sem fila: tudo na hora (rodada 334)", () => {
  it("o Sair sai na hora, na Frente de Caixa", async () => {
    montar();
    await sair();
    expect(logout).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("o Sair sai na hora em outra tela, e o menu troca de tela na hora", async () => {
    montar();
    await menu("Clientes");
    expect(screen.getByText("Tela de clientes")).toBeInTheDocument();
    await sair();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("depois de lançar, o menu e o Sair seguem na hora", async () => {
    montar();
    await entrarComUmItem();
    await lancarPedido();
    expect(updatePending).toHaveBeenCalledTimes(1);
    await menu("Clientes");
    expect(screen.getByText("Tela de clientes")).toBeInTheDocument();
    await sair();
    expect(logout).toHaveBeenCalledTimes(1);
  });
});
