// @vitest-environment jsdom
//
// Refatoração 3: a lógica do PDV foi para `usePdv` e cada janela para
// `PDVView/pdv/`. Estas janelas não tinham teste de tela; os testes prendem o
// caminho do operador em cada uma: a mesa pedida ao abrir comanda vazia e o
// cancelamento da comanda inteira, com senha e motivo.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));
vi.mock("@/features/sessao/dados/adminAuth", () => ({
  verificarSenhaAdmin: vi.fn(() => Promise.resolve({ ok: true, erro: null })),
}));
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento: vi.fn(() => Promise.resolve({ ok: true })) }));

import { setAppMock } from "@/test/mockApp";
import { verificarSenhaAdmin } from "@/features/sessao/dados/adminAuth";
import PDVView from "./index";

let notify, updatePending, removePending;

beforeEach(() => {
  vi.clearAllMocks();
  notify        = vi.fn();
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  removePending = vi.fn(() => Promise.resolve({ error: null }));
});

const comanda = (id, numero, items, total, mesa = "") => ({
  id, comanda: numero, mesa, garcom: "Bruno", status: "open",
  items, total, created_at: new Date().toISOString(),
});

function montar(pending, mais = {}) {
  setAppMock({
    ...mais,
    caixaAberto: true, pending, products: [],
    currentUser: { id: 1, name: "Gerente", username: "gerente1", role: "gerente", permissions: { pdv: true } },
    updatePending, removePending,
    addPending: vi.fn(() => Promise.resolve({ error: null })),
  });
  render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
}

const clicar = async (alvo) => { await act(async () => { fireEvent.click(alvo); }); };

async function abrirComanda(numero) {
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: numero } });
  await clicar(screen.getByRole("button", { name: new RegExp(`Comanda ${numero}`) }));
}

describe("PDV, Saldo do dia", () => {
  it("sem as vendas carregadas, pede para recarregar em vez de mostrar um saldo menor", async () => {
    montar([], { faltamVendas: true });
    await clicar(screen.getByRole("button", { name: "Saldo do dia" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("recarregue antes de ver o saldo do dia");
    expect(screen.queryByPlaceholderText("Digite a senha de acesso")).toBeNull();
    await clicar(screen.getByRole("button", { name: "Agora não" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("com as vendas carregadas, abre pedindo a senha, como sempre", async () => {
    montar([]);
    await clicar(screen.getByRole("button", { name: "Saldo do dia" }));
    expect(screen.getByPlaceholderText("Digite a senha de acesso")).toBeInTheDocument();
  });
});

describe("PDV, mesa pedida ao abrir comanda vazia", () => {
  it("comanda vazia sem mesa pede a mesa e grava antes de entrar", async () => {
    montar([comanda("ORDEM9", "9", [], 0)]);
    await abrirComanda("9");

    expect(screen.getByText("Informe a mesa antes de continuar")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Ex: 5, Varanda, Salão 2..."), { target: { value: "5" } });
    await clicar(screen.getByRole("button", { name: /Entrar na comanda/ }));

    expect(updatePending).toHaveBeenCalledWith("ORDEM9", expect.objectContaining({ mesa: "5" }));
    expect(screen.queryByText("Informe a mesa antes de continuar")).toBeNull();
  });

  it("comanda que já tem mesa entra direto, sem perguntar", async () => {
    montar([comanda("ORDEM8", "8", [], 0, "3")]);
    await abrirComanda("8");
    expect(screen.queryByText("Informe a mesa antes de continuar")).toBeNull();
  });
});

describe("PDV, cancelar a comanda inteira (TD036: a senha é conferida no banco, no mesmo passo)", () => {
  const CAFE = { uid: "i1", id: 1, name: "Café", price: 6, qty: 2 };

  async function cancelarComMotivoESenha(cancelarComandaComSenha) {
    setAppMock({
      caixaAberto: true, pending: [comanda("ORDEM7", "7", [CAFE], 12, "2")], products: [],
      currentUser: { id: 1, name: "Carla", username: "carla1", role: "caixa", permissions: { pdv: true } },
      updatePending, removePending, cancelarComandaComSenha,
      addPending: vi.fn(() => Promise.resolve({ error: null })),
    });
    render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
    await abrirComanda("7");
    await clicar(screen.getByRole("button", { name: /Cancelar comanda/ }));
    fireEvent.change(screen.getByPlaceholderText("Ex: cliente desistiu, erro no pedido..."), { target: { value: "cliente desistiu" } });
    fireEvent.change(screen.getByPlaceholderText("Senha de admin ou gerente"), { target: { value: "1234" } });
    await clicar(screen.getByRole("button", { name: "Sim, cancelar" }));
  }

  it("motivo e senha na mesma tela, um toque cancela, a comanda sai e o aviso diz quem autorizou", async () => {
    const cancelarComandaComSenha = vi.fn(() => Promise.resolve({ error: null, itensCancelados: 1, autorizadoPor: "Gil Gerente" }));
    await cancelarComMotivoESenha(cancelarComandaComSenha);

    expect(cancelarComandaComSenha).toHaveBeenCalledWith(
      expect.objectContaining({ id: "ORDEM7" }),
      { motivo: "cliente desistiu", senha: "1234" },
    );
    // A senha não é mais conferida à parte pela tela.
    expect(verificarSenhaAdmin).not.toHaveBeenCalled();
    expect(removePending).not.toHaveBeenCalled();
    expect(screen.queryByText("Cancelar comanda?")).toBeNull();
    expect(notify).toHaveBeenCalledWith("Comanda 7 cancelada, autorizado por Gil Gerente.", "ok");
  });

  it("senha recusada pelo banco fica no campo da senha e a janela continua aberta", async () => {
    const cancelarComandaComSenha = vi.fn(() => Promise.resolve({
      error: { code: "senha_incorreta", message: "Senha incorreta. Só administrador ou gerente pode cancelar." },
    }));
    await cancelarComMotivoESenha(cancelarComandaComSenha);

    expect(screen.getByRole("alert")).toHaveTextContent("Senha incorreta. Só administrador ou gerente pode cancelar.");
    expect(screen.getByPlaceholderText("Senha de admin ou gerente")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Cancelar comanda?")).toBeInTheDocument();
  });

  it("sem internet a janela diz que cancelar precisa de conexão, sem fechar", async () => {
    const cancelarComandaComSenha = vi.fn(() => Promise.resolve({
      error: { code: "sem_conexao", message: "Sem internet. Cancelar precisa de conexão, confira a rede e tente de novo." },
    }));
    await cancelarComMotivoESenha(cancelarComandaComSenha);

    expect(screen.getByRole("alert")).toHaveTextContent("Sem internet. Cancelar precisa de conexão");
    expect(screen.getByPlaceholderText("Senha de admin ou gerente")).not.toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Cancelar comanda?")).toBeInTheDocument();
  });

  it("comanda que outro aparelho já fechou ou cancelou: a janela fecha, volta para a lista e diz o que houve", async () => {
    const cancelarComandaComSenha = vi.fn(() => Promise.resolve({
      error: { code: "comanda_fechada", message: "Esta comanda não está mais aberta. Ela foi fechada ou cancelada em outro aparelho." },
    }));
    await cancelarComMotivoESenha(cancelarComandaComSenha);

    expect(screen.queryByText("Cancelar comanda?")).toBeNull();
    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
    expect(notify).toHaveBeenCalledWith("Esta comanda não está mais aberta. Ela foi fechada ou cancelada em outro aparelho.", "err");
  });

  it("sem motivo o botão de cancelar fica desligado", async () => {
    montar([comanda("ORDEM7", "7", [CAFE], 12, "2")]);
    await abrirComanda("7");
    await clicar(screen.getByRole("button", { name: /Cancelar comanda/ }));
    fireEvent.change(screen.getByPlaceholderText("Senha de admin ou gerente"), { target: { value: "1234" } });
    expect(screen.getByRole("button", { name: "Sim, cancelar" })).toBeDisabled();
  });
});

describe("PDV, janela da mesa sem confirmar por engano", () => {
  it("tocar fora da janela cancela e não grava a mesa", async () => {
    montar([comanda("ORDEM7", "7", [], 0)]);
    await abrirComanda("7");

    fireEvent.change(screen.getByPlaceholderText("Ex: 5, Varanda, Salão 2..."), { target: { value: "5" } });
    const fundo = document.querySelector(".pdv__mesa-overlay");
    fireEvent.mouseDown(fundo);
    await clicar(fundo);

    expect(updatePending).not.toHaveBeenCalled();
    expect(screen.queryByText("Informe a mesa antes de continuar")).toBeNull();
  });

  it("o aviso de mesa obrigatória só aparece depois de tentar entrar", async () => {
    montar([comanda("ORDEM6", "6", [], 0)]);
    await abrirComanda("6");

    expect(screen.queryByText("Informe a mesa para entrar na comanda.")).toBeNull();
    await clicar(screen.getByRole("button", { name: /Entrar na comanda/ }));
    expect(screen.getByText("Informe a mesa para entrar na comanda.")).toBeInTheDocument();
    expect(updatePending).not.toHaveBeenCalled();
  });
});

describe("PDV, Voltar com itens não lançados", () => {
  function montarComProduto() {
    setAppMock({
      caixaAberto: true, pending: [comanda("ORDEM5", "5", [], 0, "2")],
      products: [{ id: 1, name: "Hambúrguer", price: 30, category: "Lanches", active: true }],
      currentUser: { id: 1, name: "Gerente", username: "gerente1", role: "gerente", permissions: { pdv: true } },
      updatePending, removePending,
      addPending: vi.fn(() => Promise.resolve({ error: null })),
    });
    render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
  }

  async function entrarEAdicionar() {
    await abrirComanda("5");
    await clicar(screen.getAllByText("Hambúrguer")[0]);
    await clicar(screen.getByRole("button", { name: /Voltar/ }));
  }

  it("pergunta antes de apagar, e Continuar no pedido mantém o item", async () => {
    montarComProduto();
    await entrarEAdicionar();

    expect(screen.getByText("1 item ainda não foi lançado")).toBeInTheDocument();
    await clicar(screen.getByRole("button", { name: "Continuar no pedido" }));
    expect(screen.queryByText("1 item ainda não foi lançado")).toBeNull();
    expect(screen.getByText(/Adicionando \(1\)/)).toBeInTheDocument();
  });

  it("Sair sem lançar volta para a lista sem gravar nada", async () => {
    montarComProduto();
    await entrarEAdicionar();

    await clicar(screen.getByRole("button", { name: "Sair sem lançar" }));
    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
    expect(updatePending).not.toHaveBeenCalled();
  });

  it("Lançar e sair grava os itens antes de voltar", async () => {
    montarComProduto();
    await entrarEAdicionar();

    await clicar(screen.getByRole("button", { name: "Lançar e sair" }));
    expect(updatePending).toHaveBeenCalledWith("ORDEM5", expect.objectContaining({ total: 30 }), expect.anything());
    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
    // Do Voltar, "sair" é voltar para a lista: o lançamento avisa como o botão
    // Lançar pedido (o ajuste da revisão da rodada 293 não pode tirar o aviso).
    expect(screen.getAllByText(/Pedido lançado!/).length).toBeGreaterThan(0);
  });
});

describe("PDV, atalhos de teclado", () => {
  function montarComProduto() {
    setAppMock({
      caixaAberto: true, pending: [comanda("ORDEM4", "4", [], 0, "2")],
      products: [{ id: 1, name: "Hambúrguer", price: 30, category: "Lanches", active: true }],
      currentUser: { id: 1, name: "Gerente", username: "gerente1", role: "gerente", permissions: { pdv: true } },
      updatePending, removePending,
      addPending: vi.fn(() => Promise.resolve({ error: null })),
    });
    render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
  }

  it("F2 leva para a busca de produto", async () => {
    montarComProduto();
    await abrirComanda("4");
    await act(async () => { fireEvent.keyDown(window, { key: "F2" }); });
    expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: /Buscar produto/ }));
  });

  it("F9 só age quando o botão Finalizar está ligado", async () => {
    montarComProduto();
    await abrirComanda("4");
    await act(async () => { fireEvent.keyDown(window, { key: "F9" }); });
    expect(screen.queryByText("Finalizar comanda?")).toBeNull();

    await clicar(screen.getAllByText("Hambúrguer")[0]);
    await act(async () => { fireEvent.keyDown(window, { key: "F9" }); });
    expect(screen.getByText("Finalizar comanda?")).toBeInTheDocument();
  });
});

describe("PDV, atendimento de balcão (escolhido nas Configurações)", () => {
  function montarBalcao(extra = {}) {
    setAppMock({
      caixaAberto: true, pending: [comanda("ORDEM3", "3", [], 0)], modoPdv: "balcao",
      products: [{ id: 1, name: "Pão de Queijo", price: 5, category: "Salgados", active: true }],
      currentUser: { id: 1, name: "Caixa", username: "caixa1", role: "caixa", permissions: { pdv: true } },
      updatePending, removePending,
      addPending: vi.fn(() => Promise.resolve({ error: null })),
      ...extra,
    });
    render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
  }

  it("comanda vazia abre direto, sem pedir mesa", async () => {
    montarBalcao();
    await abrirComanda("3");
    expect(screen.queryByText("Informe a mesa antes de continuar")).toBeNull();
    expect(screen.getByRole("searchbox", { name: /Buscar produto/ })).toBeInTheDocument();
  });

  it("Finalizar comanda vira o botão principal", async () => {
    montarBalcao();
    await abrirComanda("3");
    expect(document.querySelector(".cart-panel--balcao")).not.toBeNull();
  });
});

describe("PDV, alertas por cargo", () => {
  const vencendo = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const PRODUTOS = [{ id: 1, name: "Iogurte", price: 6, category: "Frios", active: true, proxima_validade: vencendo }];

  function montarComCargo(role) {
    setAppMock({
      caixaAberto: true, pending: [], products: PRODUTOS, diasAlertaValidade: 7,
      currentUser: { id: 1, name: "Pessoa", username: "p1", role, permissions: { pdv: true } },
      updatePending, removePending,
      addPending: vi.fn(() => Promise.resolve({ error: null })),
    });
    render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
  }

  it("caixa não vê o alerta de validade", () => {
    montarComCargo("caixa");
    expect(document.querySelector(".pdv__alerta--critico")).toBeNull();
  });

  it("gerente vê o alerta de validade", () => {
    montarComCargo("gerente");
    expect(document.querySelector(".pdv__alerta--critico")).not.toBeNull();
  });
});
