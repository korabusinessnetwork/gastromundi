// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/**
 * Run 3 (mesas e comandas), exclusão de item já lançado pelo Palm.
 *
 * O garçom cancela um item com motivo e senha de gerente. Desde a rodada 207
 * (TD036) a senha é conferida no banco, no mesmo passo em que o item é
 * cancelado (cancelar_itens_comanda): a tela manda o item e a senha, e mostra
 * a lista e o total que o banco devolveu. O item não sai da lista: fica
 * cancelado para a trilha de auditoria, com quem autorizou.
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
vi.mock("@/hooks/useTravaComanda", () => ({
  useTravaComanda: () => ({ bloqueio: null }),
}));
vi.mock("@/features/sessao/dados/adminAuth", () => ({
  verificarSenhaAdmin: vi.fn(() => Promise.resolve({ ok: true, erro: null })),
}));

import { setAppMock } from "@/test/mockApp";
import MobilePage from "./MobilePage";

const CERVEJA = { uid: "i1", id: 1, name: "Cerveja", price: 16.1, qty: 3 };
const BATATA  = { uid: "i2", id: 2, name: "Batata",  price: 20,   qty: 1 };

let updatePending, cancelarItensComSenha;

const BATATA_CANCELADA = { ...BATATA, cancelado: true, motivoCancelamento: "pedido errado", canceladoPor: "Bruno", autorizadoPor: "Gil Gerente" };

beforeEach(() => {
  vi.clearAllMocks();
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  cancelarItensComSenha = vi.fn(() => Promise.resolve({ error: null, items: [CERVEJA, BATATA_CANCELADA], total: 48.3, autorizadoPor: "Gil Gerente" }));
});

afterEach(() => {
  vi.restoreAllMocks();
});

function montar(items = [CERVEJA, BATATA]) {
  setAppMock({
    caixaAberto: true,
    loading: false,
    products: [],
    sales: [],
    pending: [{
      id: "ORDEM7", comanda: "7", mesa: "", apelido: null, status: "open",
      items, total: 68.3, garcom: "Bruno",
      created_at: new Date().toISOString(),
    }],
    updatePending, cancelarItensComSenha,
  });
  render(<MemoryRouter><MobilePage /></MemoryRouter>);
}

/** Abre a folha de detalhe da comanda 7 pela aba Comandas. */
function abrirDetalheDaComandaSete() {
  fireEvent.click(screen.getByRole("tab", { name: /Comandas/ }));
  fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: "7" } });
  fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
}

/** Preenche motivo + senha e confirma o pop-up de exclusão. */
async function confirmarExclusao() {
  fireEvent.change(screen.getByLabelText("Motivo *"), { target: { value: "pedido errado" } });
  fireEvent.change(screen.getByLabelText(/Senha do administrador/), { target: { value: "1234" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Excluir item" }));
  });
}

describe("MobilePage, excluir item da comanda", () => {
  it("manda o item inteiro e a senha para o banco, e avisa quem autorizou", async () => {
    montar();
    abrirDetalheDaComandaSete();

    fireEvent.click(screen.getByRole("button", { name: "Excluir Batata" }));
    await confirmarExclusao();

    expect(cancelarItensComSenha).toHaveBeenCalledWith(
      expect.objectContaining({ id: "ORDEM7" }),
      [{ uid: "i2", qty: 1 }],
      { motivo: "pedido errado", senha: "1234" },
    );
    // A senha não é mais conferida à parte, e a tela não grava a lista.
    expect(updatePending).not.toHaveBeenCalled();
    expect(screen.getByText("Item excluído da comanda, autorizado por Gil Gerente.")).toBeInTheDocument();
  });

  it("senha recusada fica no campo da senha e o pop-up continua aberto", async () => {
    cancelarItensComSenha = vi.fn(() => Promise.resolve({
      error: { code: "senha_incorreta", message: "Senha incorreta. Apenas admin ou gerente pode cancelar itens." },
    }));
    montar();
    abrirDetalheDaComandaSete();

    fireEvent.click(screen.getByRole("button", { name: "Excluir Batata" }));
    await confirmarExclusao();

    expect(screen.getByRole("alert")).toHaveTextContent("Senha incorreta. Apenas admin ou gerente pode cancelar itens.");
    expect(screen.getByRole("dialog", { name: "Excluir item" })).toBeInTheDocument();
    expect(screen.queryByText(/Item excluído da comanda/)).not.toBeInTheDocument();
  });

  it("sem internet o pop-up diz que cancelar precisa de conexão", async () => {
    cancelarItensComSenha = vi.fn(() => Promise.resolve({
      error: { code: "sem_conexao", message: "Sem internet. Cancelar precisa de conexão, confira a rede e tente de novo." },
    }));
    montar();
    abrirDetalheDaComandaSete();

    fireEvent.click(screen.getByRole("button", { name: "Excluir Batata" }));
    await confirmarExclusao();

    expect(screen.getByRole("alert")).toHaveTextContent("Sem internet. Cancelar precisa de conexão");
    expect(screen.getByRole("dialog", { name: "Excluir item" })).toBeInTheDocument();
  });

  // Uma quantidade que não é número, que só a API grava, trava a conta inteira: ela tem de poder sair daqui.
  it("a quantidade que não dá para ler não é quantidade que mudou: o toque vai ao banco", async () => {
    montar([{ ...CERVEJA, qty: "três" }, BATATA]);
    abrirDetalheDaComandaSete();
    fireEvent.click(screen.getByRole("button", { name: "Excluir Cerveja" }));
    await confirmarExclusao();
    expect(cancelarItensComSenha.mock.calls[0][1]).toEqual([{ uid: "i1", qty: expect.anything() }]);
  });

  it("item que mudou em outro aparelho: o pop-up fecha e o aviso diz o que houve", async () => {
    cancelarItensComSenha = vi.fn(() => Promise.resolve({
      error: { code: "item_mudou", message: "Este item já foi cancelado ou mudou em outro aparelho. A comanda foi atualizada, confira e tente de novo." },
      items: [CERVEJA, BATATA_CANCELADA],
    }));
    montar();
    abrirDetalheDaComandaSete();

    fireEvent.click(screen.getByRole("button", { name: "Excluir Batata" }));
    await confirmarExclusao();

    expect(screen.queryByRole("dialog", { name: "Excluir item" })).toBeNull();
    expect(screen.getByText(/Este item já foi cancelado ou mudou em outro aparelho/)).toBeInTheDocument();
  });
});

// Ajuste 2 da revisão da rodada 340: a comanda tem a linha do cliente e a do que a equipe pôs a mais, do mesmo
// produto. Iguais na tela, quem ia tirar o que pôs a mais tirava o do cliente, com a alergia escrita.
describe("as duas linhas do mesmo item se distinguem na folha da comanda e na janela de excluir", () => {
  const ALERGIA = "“sem amendoim, alergia”";
  const DO_CLIENTE = { uid: "m1", id: 1, name: "Cerveja", price: 16.1, qty: 1, obs: ["sem amendoim, alergia"], pedidoDaMesa: "ped1" };
  const DA_PESSOA = { uid: "p1", id: 1, name: "Cerveja", price: 16.1, qty: 1 };
  const refri = (uid, sabor) => ({ uid, id: 2, name: "Refri", price: 8, qty: 1, combo: { escolhas: [{ produtoId: sabor, nome: sabor, qtd: 1 }] } });
  const linhas = () => screen.getAllByRole("listitem").map((l) => within(l));
  const janela = () => within(screen.getByRole("dialog", { name: "Excluir item" }));

  it("só a do cliente leva a observação e a marca do pedido, e a excluída é a tocada", async () => {
    montar([DO_CLIENTE, DA_PESSOA]);
    abrirDetalheDaComandaSete();
    const [doCliente, daPessoa] = linhas();
    expect(doCliente.getByText(ALERGIA)).toBeInTheDocument();
    expect(doCliente.getByText("Pedido da mesa")).toBeInTheDocument();
    expect(daPessoa.queryByText(/“|Pedido da mesa/)).not.toBeInTheDocument();

    fireEvent.click(doCliente.getByRole("button", { name: "Excluir Cerveja" }));
    expect(janela().getByText(ALERGIA)).toBeInTheDocument();
    expect(janela().getByText("Pedido da mesa")).toBeInTheDocument();
    fireEvent.click(janela().getByRole("button", { name: "Cancelar" }));

    fireEvent.click(daPessoa.getByRole("button", { name: "Excluir Cerveja" }));
    expect(janela().queryByText(/“|Pedido da mesa/)).not.toBeInTheDocument();
    await confirmarExclusao();
    expect(cancelarItensComSenha.mock.calls[0][1]).toEqual([{ uid: "p1", qty: 1 }]);
  });

  it("e a escolha também, no mesmo formato do carrinho", () => {
    montar([refri("r1", "Coca"), refri("r2", "Fanta")]);
    abrirDetalheDaComandaSete();
    expect(linhas()[0].getByText("Coca")).toBeInTheDocument();
    fireEvent.click(linhas()[1].getByRole("button", { name: "Excluir Refri" }));
    expect(janela().getByText("Fanta")).toBeInTheDocument();
  });
});
