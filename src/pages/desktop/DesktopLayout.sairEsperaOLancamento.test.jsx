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
import { pendenciasDaSessao, resumoDaEspera } from "@/features/caixa/regras/esperaDaFila";
import { filaOffline } from "@/lib/offline/filaApp";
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

// A fila de verdade deste computador (ajuste da revisão, B-3 e A-2). O layout
// conta o que ela guarda na hora do toque; o mock do contexto leva a conta do
// provedor (`pendenciasDaSessao` de esperaDaFila.js, a de verdade), que conta
// também a nota fiscal.
const TENANT = "t1";
const guardarNaFila = (op) => { filaOffline.enfileirar({ __tenant: TENANT, ...op }); };
const pedidoGuardado = (id = "ORDEM33") => ({ tipo: "update_itens", id, items: [], baseUids: [], total: 30, resto: {} });
const notaGuardada = () => ({ tipo: "emitir_nfce", vendaId: "VENDA-DE-ANTES" });
const tirarDaFila = (tipo) => {
  const uids = new Set(filaOffline.listar().filter((op) => op.tipo === tipo).map((op) => op.uid));
  filaOffline.removerPorUid(uids);
};
const contaDaFila = () => ({ pendenciasDaSessao: pendenciasDaSessao(filaOffline.listar(), TENANT) });
// O lançamento sem internet, como o ComandasProvider: guarda na fila e diz que foi para ela.
const lancaNaFila = () => vi.fn(() => {
  guardarNaFila(pedidoGuardado());
  return Promise.resolve({ error: null, offline: true });
});

const comanda = { id: "ORDEM33", comanda: "33", mesa: "9", garcom: "Bruno", status: "open", items: [], total: 0, created_at: new Date().toISOString() };
const HAMBURGUER = { id: 1, name: "Hambúrguer", price: 30, category: "Lanches", active: true };
const CAIXA = { id: 1, name: "Caixa", username: "caixa1", role: "caixa", permissions: { pdv: true, clientes: true } };

beforeEach(() => {
  vi.clearAllMocks();
  logout = vi.fn();
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  filaOffline.limpar();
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
    estabelecimentoDaqui: () => TENANT,
    ...contaDaFila(),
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
    // A conta da fila acompanha a fila, como no provedor.
    mudar: (mudancas = {}) => act(() => { atual = { ...atual, ...contaDaFila(), ...mudancas }; setAppMock(atual); tela.rerender(arvore()); }),
  };
}

const clicar = async (alvo) => { await act(async () => { fireEvent.click(alvo); }); };
const sair = () => clicar(screen.getByRole("button", { name: "Sair" }));
const menu = (nome) => clicar(screen.getByRole("link", { name: new RegExp(nome) }));
const segurarLancamento = (resposta) => {
  updatePending = vi.fn(() => new Promise((resolver) => {
    soltar = () => {
      if (resposta.offline) guardarNaFila(pedidoGuardado());
      resolver(resposta);
    };
  }));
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

  // Ajuste da revisão (A-1): a gravação do "Finalizar comanda" jogava fora o que
  // o layout devolvia no fim, e o Sair recusado no meio terminava calado, sem o
  // aviso fixo que o "Lançar pedido" mostra.
  it.each([
    ["na tela de vender", {}],
    ["o caixa fecha no meio", { caixaAberto: false }],
  ])("no meio do Finalizar comanda, sem internet, %s: o Sair recusado termina com o aviso fixo do pedido guardado", async (_caso, mudancas) => {
    segurarLancamento({ error: null, offline: true });
    const tela = montar({ redeOnline: false });
    await entrarComUmItem();
    await finalizarComanda();
    tela.mudar(mudancas);
    await sair();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByText(ESPERE_PARA_SAIR)).toBeInTheDocument();

    await terminarLancamento();
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(textoDeGuardadosSemInternet(1));
  });

  it("no meio do Finalizar comanda, sem internet e sem ninguém querer sair: nenhum aviso fixo, a conta abre", async () => {
    segurarLancamento({ error: null, offline: true });
    montar({ redeOnline: false });
    await entrarComUmItem();
    await finalizarComanda();
    await terminarLancamento();
    expect(updatePending).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(textoDeGuardadosSemInternet(1))).toBeNull();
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
    guardarNaFila(pedidoGuardado("ORDEM1"));
    guardarNaFila(pedidoGuardado("ORDEM2"));
    montar({ redeOnline: false });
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
    guardarNaFila(pedidoGuardado("ORDEM1"));
    montar({ redeOnline: false });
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
    guardarNaFila(pedidoGuardado("ORDEM1"));
    montar({ redeOnline: false });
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

  // Ajuste da revisão (B-2): o teclado chega na tela de vender por trás da
  // pergunta (F2 e Enter na busca, o leitor de código de barras). "Sair mesmo
  // assim" saía sem olhar o carrinho, e o item sumia calado. Agora ele passa pela
  // pergunta dos itens, sem repetir a da fila.
  it("Sair mesmo assim com um item posto por trás da pergunta pergunta pelo item; Sair sem lançar sai, sem repetir a pergunta da fila", async () => {
    guardarNaFila(pedidoGuardado("ORDEM1"));
    montar({ redeOnline: false });
    await sair();
    expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    await entrarComUmItem();

    await clicar(screen.getByRole("button", { name: "Sair mesmo assim" }));
    expect(logout).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeNull();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("1 item ainda não foi lançado");

    await clicar(screen.getByRole("button", { name: "Sair sem lançar" }));
    expect(updatePending).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeNull();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("Sair mesmo assim com um item posto por trás da pergunta: Lançar e sair sem internet guarda o pedido e não sai, com o aviso fixo", async () => {
    updatePending = lancaNaFila();
    guardarNaFila(pedidoGuardado("ORDEM1"));
    montar({ redeOnline: false });
    await sair();
    await entrarComUmItem();
    await clicar(screen.getByRole("button", { name: "Sair mesmo assim" }));

    await clicar(screen.getByRole("button", { name: "Lançar e sair" }));
    expect(updatePending).toHaveBeenCalledTimes(1);
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(textoDeGuardadosSemInternet(1));
  });

  it("Sair mesmo assim com um item posto por trás da pergunta: Continuar no pedido fica com o item", async () => {
    guardarNaFila(pedidoGuardado("ORDEM1"));
    montar({ redeOnline: false });
    await sair();
    await entrarComUmItem();
    await clicar(screen.getByRole("button", { name: "Sair mesmo assim" }));
    await clicar(screen.getByRole("button", { name: "Continuar no pedido" }));
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByText(/Adicionando \(1\)/)).toBeInTheDocument();
  });

  it("vale em outra tela também", async () => {
    guardarNaFila(pedidoGuardado("ORDEM1"));
    montar({ redeOnline: false });
    await menu("Clientes");
    expect(screen.getByText("Tela de clientes")).toBeInTheDocument();
    await sair();
    expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("o computador que abriu sem internet, com a fila cheia, também pergunta", async () => {
    guardarNaFila(pedidoGuardado("ORDEM1"));
    guardarNaFila(pedidoGuardado("ORDEM2"));
    montar({ abriuSemInternet: true });
    await sair();
    expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("o lançamento foi para a fila com o navegador dizendo que há internet (o link caiu): o Sair também pergunta", async () => {
    updatePending = lancaNaFila();
    const tela = montar();
    await entrarComUmItem();
    await lancarPedido();
    tela.mudar();
    await sair();
    expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("Lançar e sair sem internet: o aviso fixo, e o Sair seguinte pergunta pela fila", async () => {
    updatePending = lancaNaFila();
    const tela = montar({ redeOnline: false });
    await entrarComUmItem();
    await sair();
    await clicar(screen.getByRole("button", { name: "Lançar e sair" }));
    expect(screen.getByRole("alert")).toHaveTextContent(textoDeGuardadosSemInternet(1));
    // A fila do computador ganhou o pedido.
    tela.mudar();

    await sair();
    expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("Sair sem lançar da pergunta do carrinho ainda faz a pergunta da fila, como a espera no celular", async () => {
    guardarNaFila(pedidoGuardado("ORDEM1"));
    montar({ redeOnline: false });
    await entrarComUmItem();
    await sair();
    await clicar(screen.getByRole("button", { name: "Sair sem lançar" }));

    expect(updatePending).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it.each([
    ["a mensalidade", { cargo: "caixa", mensalidadeBloqueada: true }],
    ["alguém do caixa entrar", { cargo: "garcom" }],
  ])("o que espera outra coisa (%s) não segura o Sair: Continue no sistema não ajudaria", async (_caso, sessao) => {
    guardarNaFila({ tipo: "insert_venda", payload: { id: "VENDA1" } });
    guardarNaFila({ tipo: "rpc_baixar_estoque", args: {} });
    const esperaDaFila = resumoDaEspera(filaOffline.listar(), { tenant: TENANT, ...sessao });
    expect(esperaDaFila.quantidade).toBe(2);
    montar({ redeOnline: false, cargoDaSessao: sessao.cargo, esperaDaFila });
    await sair();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("com internet, a fila sendo enviada não segura o Sair, como antes", async () => {
    guardarNaFila(pedidoGuardado("ORDEM1"));
    guardarNaFila(pedidoGuardado("ORDEM2"));
    montar();
    await sair();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("a fila esvaziou: o Sair volta a sair direto, e a marca do lançamento que foi para a fila cai junto", async () => {
    updatePending = lancaNaFila();
    const tela = montar();
    await entrarComUmItem();
    await lancarPedido();
    tela.mudar();
    // A internet voltou e a fila subiu.
    filaOffline.limpar();
    tela.mudar();
    // Outra coisa entra na fila com internet (o envio de sempre): não é o pedido de antes.
    guardarNaFila(pedidoGuardado("ORDEM2"));
    tela.mudar();

    await sair();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  // Ajuste da revisão (B-3 e A-2): a nota fiscal que insiste na fila (o
  // certificado faltando) mantinha a conta acima de zero com a internet de
  // volta, a marca do lançamento que foi para a fila nunca caía, e o Sair dizia
  // "Sem internet" com internet. A nota não é pedido: a conta a deixa de fora,
  // como o telaPorSubir da CoordenacaoDaCarga.
  it("a nota fiscal que insiste na fila não segura o Sair com a internet de volta: o pedido do lançamento subiu", async () => {
    guardarNaFila(notaGuardada());
    updatePending = lancaNaFila();
    const tela = montar();
    await entrarComUmItem();
    await lancarPedido();
    tela.mudar();
    // O link caído: o Sair pergunta, com o pedido na fila.
    await sair();
    expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    await clicar(screen.getByRole("button", { name: "Continuar no sistema" }));

    // A internet voltou e o pedido subiu; a nota continua na fila, e a conta do
    // provedor ainda a conta.
    tirarDaFila("update_itens");
    tela.mudar();
    expect(contaDaFila().pendenciasDaSessao).toBe(1);

    await sair();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("só a nota fiscal na fila, sem internet: não há pedido guardado, e o Sair sai", async () => {
    guardarNaFila(notaGuardada());
    montar({ redeOnline: false });
    await sair();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  // Segundo ajuste da revisão: a marca caía quando uma gravação seguinte voltava
  // sem a fila, mas essa gravação não manda o reenvio rodar. Com o link de volta
  // e o navegador dizendo que há internet, o pedido de antes só sobe na passada
  // de cada minuto do reenvio, que pede alguém logado: o Sair saía na hora e ele
  // ficava neste computador até alguém entrar de novo.
  const primeiroNaFilaDepoisGrava = () => {
    let vez = 0;
    return vi.fn(() => {
      vez += 1;
      if (vez > 1) return Promise.resolve({ error: null });
      guardarNaFila(pedidoGuardado());
      return Promise.resolve({ error: null, offline: true });
    });
  };

  it("o link volta e um lançamento seguinte grava no banco: o pedido de antes continua neste computador, e o Sair pergunta até ele subir", async () => {
    updatePending = primeiroNaFilaDepoisGrava();
    const tela = montar();
    await entrarComUmItem();
    await lancarPedido();
    await entrarComUmItem();
    await lancarPedido();
    expect(updatePending).toHaveBeenCalledTimes(2);
    // O primeiro pedido ainda está na fila: o reenvio não passou.
    tela.mudar();
    expect(contaDaFila().pendenciasDaSessao).toBe(1);

    await sair();
    expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
    await clicar(screen.getByRole("button", { name: "Continuar no sistema" }));

    // O reenvio passou e o pedido subiu: o Sair sai direto.
    filaOffline.limpar();
    tela.mudar();
    await sair();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("o link volta e Lançar e sair grava o pedido seguinte no banco: a pergunta da fila vem antes de sair, sem dizer que não há internet", async () => {
    updatePending = primeiroNaFilaDepoisGrava();
    const tela = montar();
    await entrarComUmItem();
    await lancarPedido();
    tela.mudar();
    await entrarComUmItem();
    await sair();
    await clicar(screen.getByRole("button", { name: "Lançar e sair" }));
    expect(updatePending).toHaveBeenCalledTimes(2);

    expect(logout).not.toHaveBeenCalled();
    const pergunta = screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA });
    // A internet pode já ter voltado: a frase vale com e sem ela.
    expect(pergunta).not.toHaveTextContent("Sem internet");
    expect(pergunta).toHaveTextContent("Continue no sistema até lá.");
    await clicar(screen.getByRole("button", { name: "Continuar no sistema" }));
    expect(logout).not.toHaveBeenCalled();
  });

  it("a gravação seguinte que falha não derruba a marca: o Sair ainda pergunta", async () => {
    let vez = 0;
    updatePending = vi.fn(() => {
      vez += 1;
      if (vez > 1) return Promise.resolve({ error: { message: "falhou" } });
      guardarNaFila(pedidoGuardado());
      return Promise.resolve({ error: null, offline: true });
    });
    const tela = montar();
    await entrarComUmItem();
    await lancarPedido();
    await entrarComUmItem();
    await lancarPedido();
    tela.mudar();
    // O item da gravação que falhou ficou no carrinho: a pergunta dele vem antes.
    await sair();
    await clicar(screen.getByRole("button", { name: "Sair sem lançar" }));
    expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  // Segundo ajuste da revisão (menor): a conta lia e desserializava a fila
  // inteira, e decodificava o login guardado, a cada desenho do layout, que
  // redesenha a cada mudança dos contextos e da largura da janela.
  it("a fila deste computador não é lida a cada desenho do layout: só no toque do Sair", async () => {
    guardarNaFila(pedidoGuardado("ORDEM1"));
    const daqui = vi.fn(() => TENANT);
    montar({ redeOnline: false, estabelecimentoDaqui: daqui });
    const ler = vi.spyOn(filaOffline, "listar");
    try {
      await clicar(screen.getByRole("button", { name: "Recolher menu lateral" }));
      await clicar(screen.getByRole("button", { name: "Expandir menu lateral" }));
      expect(ler).not.toHaveBeenCalled();
      expect(daqui).not.toHaveBeenCalled();

      await sair();
      expect(ler).toHaveBeenCalled();
      expect(screen.getByRole("alertdialog", { name: PERGUNTA_DA_FILA })).toBeInTheDocument();
    } finally {
      ler.mockRestore();
    }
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
