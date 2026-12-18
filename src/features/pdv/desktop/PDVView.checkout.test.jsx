// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/**
 * Duas travas da tela de fechar a conta que faltavam.
 *
 * 1) Dinheiro abaixo do total, em pagamento ÚNICO. No split a trava sempre
 *    existiu; no pagamento único não — dava para fechar uma conta de R$ 68,30
 *    com R$ 50 na mão. A venda entrava cheia e o caixa nascia com R$ 18,30 de
 *    furo, sem nada na tela dizendo que faltou.
 *
 * 2) Remoção PARCIAL de item. Desde a rodada 207 (TD036) quem divide a linha
 *    é o banco (cancelar_itens_comanda), com a senha do gerente conferida no
 *    mesmo passo e uid próprio para o pedaço cancelado (cenário 100 e
 *    cancelamentoNaComanda.test.js). A tela manda o item e a quantidade, e
 *    mostra a lista que o banco devolveu.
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
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({
  useTravaComanda: () => ({ bloqueio: null }),
}));
vi.mock("@/features/sessao/dados/adminAuth", () => ({
  verificarSenhaAdmin: vi.fn(() => Promise.resolve({ ok: true, erro: null })),
}));
vi.mock("@/features/impressao/regras/despacho", () => ({
  imprimirLancamento: vi.fn(() => Promise.resolve({ ok: true })),
}));

import { setAppMock } from "@/test/mockApp";
import PDVView from "./index";

const CERVEJA_3 = { uid: "i1", id: 1, name: "Cerveja", price: 16.1, qty: 3 };
const BATATA    = { uid: "i2", id: 2, name: "Batata",  price: 20,   qty: 1 };

let notify, updatePending, cancelarItensComSenha, appMock;

// Como o contexto de verdade: o que o banco devolve entra na lista de comandas
// na hora (é dela que a tela do PDV relê a comanda aberta).
const comoOContexto = (resposta) => vi.fn(async (comanda) => {
  if (resposta.items) {
    appMock.pending = appMock.pending.map((o) => (o.id === comanda.id ? { ...o, items: resposta.items, total: resposta.total ?? o.total } : o));
  }
  return resposta;
});

// Uma cerveja cancelada de três: a linha ativa fica com duas e o pedaço
// cancelado ganha uid próprio, como a função do banco devolve.
const DEPOIS_DA_REMOCAO = [
  { ...CERVEJA_3, qty: 2 },
  { uid: "do-banco", id: 1, name: "Cerveja", price: 16.1, qty: 1, cancelado: true, canceladoDe: "i1", motivoCancelamento: "cliente desistiu de uma", autorizadoPor: "Gil Gerente" },
  BATATA,
];

beforeEach(() => {
  vi.clearAllMocks();
  notify        = vi.fn();
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  cancelarItensComSenha = comoOContexto({ error: null, items: DEPOIS_DA_REMOCAO, total: 52.2, autorizadoPor: "Gil Gerente" });
});

const comanda = (id, numero, items, total) => ({
  id, comanda: numero, mesa: "", garcom: "Bruno", status: "open",
  items, total, created_at: new Date().toISOString(),
});

function montar(pending) {
  appMock = setAppMock({
    caixaAberto: true, pending, products: [],
    updatePending, cancelarItensComSenha,
    addPending: vi.fn(() => Promise.resolve({ error: null })),
    removePending: vi.fn(() => Promise.resolve({ error: null })),
  });
  render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
}

const clicar = async (nome) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: nome }));
  });
};

/** Entra na comanda 7 e vai direto para a tela de pagamento. */
async function irParaOCheckout(items, total) {
  montar([comanda("ORDEM7", "7", items, total)]);
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "7" } });
  fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
  fireEvent.click(screen.getByRole("button", { name: /Finalizar comanda/ }));
  await clicar("Sim, finalizar");
}

const botaoConfirmar = () => screen.getByRole("button", { name: /^✓ Receber/ });
const campoRecebido  = () => document.querySelector(".checkout-view__troco-input");

describe("CheckoutView, dinheiro abaixo do total no pagamento único", () => {
  it("R$ 50 numa conta de R$ 68,30 não confirma, e a tela diz quanto falta", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);

    await clicar("Dinheiro");
    fireEvent.change(campoRecebido(), { target: { value: "50" } });

    expect(botaoConfirmar()).toBeDisabled();
    // O caixa vê o número, não um "selecione a forma de pagamento" enganoso.
    expect(screen.getByText(/Faltam R\$ 18,?\.?30/)).toBeInTheDocument();
    expect(screen.getByText("Falta")).toBeInTheDocument();
  });

  it("valor exato e valor a maior confirmam normalmente", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);

    await clicar("Dinheiro");
    fireEvent.change(campoRecebido(), { target: { value: "68.30" } });
    expect(botaoConfirmar()).toBeEnabled();

    fireEvent.change(campoRecebido(), { target: { value: "100" } });
    expect(botaoConfirmar()).toBeEnabled();
    expect(screen.getByText("Troco")).toBeInTheDocument();
  });

  it("campo Recebido em branco segue valendo como valor exato", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);

    await clicar("Dinheiro");
    expect(campoRecebido()).toHaveValue(null);
    expect(botaoConfirmar()).toBeEnabled();
  });

  it("a trava é só do dinheiro, Pix não pede valor recebido", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);

    await clicar("Pix");
    expect(campoRecebido()).toBeNull();
    expect(botaoConfirmar()).toBeEnabled();
  });
});

describe("CheckoutView, confirmação pós-venda (espelha o Palm)", () => {
  it("ao confirmar, mostra a tela de sucesso com imprimir comprovante e só sai no Concluir", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);

    await clicar("Pix");
    await clicar(/^✓ Receber/);

    // Não volta sozinho pra grade: a venda foi confirmada e a tela mostra a
    // confirmação com o comprovante em mãos (princípio nº 1, próxima ação visível).
    expect(await screen.findByText("Pagamento confirmado!")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Imprimir comprovante/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^✓ Receber/ })).toBeNull();

    // Só o "Concluir" sai do checkout e volta para a grade de comandas.
    await clicar("Concluir");
    expect(screen.queryByText("Pagamento confirmado!")).toBeNull();
    expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument();
  });
});

describe("CheckoutView, remover item com a senha conferida no banco (TD036)", () => {
  async function removerUmaCerveja(senha = "1234") {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await clicar("Remover item");
    await clicar("Remover Cerveja");
    // O stepper nasce em 1 de 3: remoção parcial.
    fireEvent.change(document.querySelector(".checkout-view__remocao-motivo"), {
      target: { value: "cliente desistiu de uma" },
    });
    fireEvent.change(screen.getByPlaceholderText("Digite a senha"), { target: { value: senha } });
    await clicar("Remover 1");
  }

  it("cancelar 1 de 3 cervejas manda a linha e a quantidade, e a conta mostra o que o banco devolveu", async () => {
    await removerUmaCerveja();

    expect(cancelarItensComSenha).toHaveBeenCalledWith(
      expect.objectContaining({ id: "ORDEM7" }),
      [{ uid: "i1", qty: 1 }],
      { motivo: "cliente desistiu de uma", senha: "1234" },
    );
    expect(updatePending).not.toHaveBeenCalled();
    // Duas cervejas ativas (32,20) + Batata (20) = 52,20.
    expect(screen.getAllByText(/52,20/).length).toBeGreaterThan(0);
    expect(screen.queryByText("Remover item", { selector: ".remocao__titulo" })).toBeNull();
  });

  it("senha recusada pelo banco fica no campo da senha, e nada sai da conta", async () => {
    cancelarItensComSenha = vi.fn(() => Promise.resolve({
      error: { code: "senha_incorreta", message: "Senha incorreta. Apenas admin ou gerente pode cancelar itens." },
    }));
    await removerUmaCerveja("0000");

    expect(screen.getByRole("alert")).toHaveTextContent("Senha incorreta. Apenas admin ou gerente pode cancelar itens.");
    expect(screen.getByPlaceholderText("Digite a senha")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getAllByText(/68,30/).length).toBeGreaterThan(0);
  });

  it("sem internet a janela diz que cancelar precisa de conexão", async () => {
    cancelarItensComSenha = vi.fn(() => Promise.resolve({
      error: { code: "sem_conexao", message: "Sem internet. Cancelar precisa de conexão, confira a rede e tente de novo." },
    }));
    await removerUmaCerveja();

    expect(screen.getByRole("alert")).toHaveTextContent("Sem internet. Cancelar precisa de conexão");
  });

  it("item que mudou em outro aparelho: a janela fecha e a conta é atualizada", async () => {
    cancelarItensComSenha = comoOContexto({
      error: { code: "item_mudou", message: "Este item já foi cancelado ou mudou em outro aparelho. A comanda foi atualizada, confira e tente de novo." },
      items: DEPOIS_DA_REMOCAO, total: 52.2,
    });
    await removerUmaCerveja();

    expect(document.querySelector(".checkout-view__remocao-motivo")).toBeNull();
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("Este item já foi cancelado ou mudou"), "err");
    expect(screen.getAllByText(/52,20/).length).toBeGreaterThan(0);
  });
});

// Refatoração 3: a janela de desconto e acréscimo saiu para um arquivo próprio
// e lê o estado do gancho `useCheckout`. Ela mexe no valor cobrado e não tinha
// teste de tela; estes prendem o caminho inteiro, da abertura ao total.
describe("CheckoutView, desconto com senha de gerente", () => {
  const campoValor = () => document.querySelector(".checkout-view__modal input[placeholder='0']")
    ?? screen.getByPlaceholderText("0");

  it("10% de desconto com a senha certa muda o total da conta", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);

    await clicar("Desconto / Acréscimo");
    fireEvent.change(campoValor(), { target: { value: "10" } });
    fireEvent.change(screen.getByPlaceholderText("Digite a senha"), { target: { value: "1234" } });
    await clicar("Aplicar");

    // R$ 68,30 menos 10% = R$ 61,47; o botão passa a dizer o que foi aplicado.
    expect(screen.getAllByText(/61[,.]47/).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /^Desconto$/ })).toBeInTheDocument();
  });

  it("senha recusada não aplica o desconto e diz o motivo", async () => {
    const { verificarSenhaAdmin } = await import("@/features/sessao/dados/adminAuth");
    verificarSenhaAdmin.mockResolvedValueOnce({ ok: false, erro: null });
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);

    await clicar("Desconto / Acréscimo");
    fireEvent.change(campoValor(), { target: { value: "10" } });
    fireEvent.change(screen.getByPlaceholderText("Digite a senha"), { target: { value: "0000" } });
    await clicar("Aplicar");

    expect(screen.getByText(/Senha incorreta/)).toBeInTheDocument();
    expect(screen.queryAllByText(/61[,.]47/).filter(el => !el.closest(".checkout-view__modal"))).toHaveLength(0);
  });
});

// Refatoração 4.2: o troco do computador passou a usar a mesma regra do celular
// (`trocoEmDinheiro`), em centavos exatos. Antes, R$ 10 numa conta de R$ 6,10
// gravava 3.9000000000000004 na venda.
describe("CheckoutView, troco gravado em centavos exatos", () => {
  it("R$ 10 numa conta de R$ 6,10 grava R$ 3,90 de troco", async () => {
    const addSale = vi.fn(() => Promise.resolve({ error: null }));
    const SUCO = { uid: "i9", id: 9, name: "Suco", price: 6.1, qty: 1 };
    setAppMock({
      caixaAberto: true, pending: [comanda("ORDEM5", "5", [SUCO], 6.1)], products: [],
      updatePending, addSale,
      addPending: vi.fn(() => Promise.resolve({ error: null })),
      removePending: vi.fn(() => Promise.resolve({ error: null })),
    });
    render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
    fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: /Comanda 5/ }));
    fireEvent.click(screen.getByRole("button", { name: /Finalizar comanda/ }));
    await clicar("Sim, finalizar");

    await clicar("Dinheiro");
    fireEvent.change(campoRecebido(), { target: { value: "10" } });
    await clicar(/^✓ Receber/);

    expect(addSale).toHaveBeenCalledTimes(1);
    const [venda] = addSale.mock.calls[0];
    expect(venda.pagamentos).toEqual([expect.objectContaining({ metodo: "dinheiro", recebido: 10, troco: 3.9 })]);
  });
});

describe("PDV, taxa de serviço com o percentual do estabelecimento", () => {
  it("cobra o percentual configurado, não 10% fixo", async () => {
    setAppMock({
      caixaAberto: true, pending: [comanda("ORDEM7", "7", [{ uid: "t1", id: 9, name: "Prato", price: 100, qty: 1 }], 100)],
      products: [], taxaServico: true, percentualTaxa: 12,
      updatePending,
      addPending: vi.fn(() => Promise.resolve({ error: null })),
      removePending: vi.fn(() => Promise.resolve({ error: null })),
    });
    render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
    fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
    fireEvent.click(screen.getByRole("button", { name: /Finalizar comanda/ }));
    await clicar("Sim, finalizar");

    expect(screen.getByText("Taxa de serviço (12%)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^✓ Receber R\$\s?112,00/ })).toBeInTheDocument();
  });
});
