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
 * 2) `uid` do pedaço cancelado numa remoção PARCIAL. O item cancelado é uma
 *    LINHA NOVA na comanda e precisa de uid próprio: herdando o uid do pedaço
 *    que continua ativo, `mesclarItensComanda` (que só preserva do banco os
 *    uids DESCONHECIDOS) descartava o cancelamento no primeiro lançamento
 *    vindo do Palm — o item voltava inteiro e o cliente pagava o cancelado.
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
import { mesclarItensComanda } from "@/features/comandas/regras/comandaItens";
import PDVView from "./index";

const CERVEJA_3 = { uid: "i1", id: 1, name: "Cerveja", price: 16.1, qty: 3 };
const BATATA    = { uid: "i2", id: 2, name: "Batata",  price: 20,   qty: 1 };

let notify, updatePending;

beforeEach(() => {
  vi.clearAllMocks();
  notify        = vi.fn();
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
});

const comanda = (id, numero, items, total) => ({
  id, comanda: numero, mesa: "", garcom: "Bruno", status: "open",
  items, total, created_at: new Date().toISOString(),
});

function montar(pending) {
  setAppMock({
    caixaAberto: true, pending, products: [],
    updatePending,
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
  fireEvent.change(screen.getByPlaceholderText("Buscar comanda..."), { target: { value: "7" } });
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
    expect(screen.getByPlaceholderText("Buscar comanda...")).toBeInTheDocument();
  });
});

describe("CheckoutView, remoção parcial gera uid próprio para o cancelado", () => {
  it("cancelar 1 de 3 cervejas parte a linha em dois itens com uids diferentes", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);

    await clicar("Remover item");
    await clicar("Remover Cerveja");
    // O stepper nasce em 1 de 3: remoção parcial.
    fireEvent.change(document.querySelector(".checkout-view__remocao-motivo"), {
      target: { value: "cliente desistiu de uma" },
    });
    fireEvent.change(screen.getByPlaceholderText("Digite a senha"), { target: { value: "1234" } });
    await clicar("Remover 1");

    const [, mudancas] = updatePending.mock.calls[0];
    const [ativa, cancelada] = mudancas.items;

    expect(ativa).toMatchObject({ name: "Cerveja", qty: 2, uid: "i1" });
    expect(cancelada).toMatchObject({ name: "Cerveja", qty: 1, cancelado: true });
    expect(cancelada.uid).toBeTruthy();
    expect(cancelada.uid).not.toBe(ativa.uid);
    // Duas cervejas ativas (32,20) + Batata (20) = 52,20.
    expect(mudancas.total).toBe(52.2);
  });

  it("com uid próprio o cancelamento sobrevive à mesclagem com o Palm", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);

    await clicar("Remover item");
    await clicar("Remover Cerveja");
    fireEvent.change(document.querySelector(".checkout-view__remocao-motivo"), {
      target: { value: "cliente desistiu de uma" },
    });
    fireEvent.change(screen.getByPlaceholderText("Digite a senha"), { target: { value: "1234" } });
    await clicar("Remover 1");

    const [, mudancas] = updatePending.mock.calls[0];

    // Agora a cena pelo lado do PALM, que é onde o cancelamento se perdia.
    // O garçom lança uma porção sem saber da remoção feita no caixa: a base
    // dele ainda é a comanda inteira, e o banco já tem a linha cancelada.
    const PORCAO = { uid: "palm-1", id: 3, name: "Porção", price: 30, qty: 1 };
    const { items } = mesclarItensComanda({
      base:      [CERVEJA_3, BATATA],
      propostos: [CERVEJA_3, BATATA, PORCAO],
      banco:     mudancas.items,
    });

    // Com uid herdado, a linha cancelada contava como "já conhecida" e era
    // descartada: a cerveja voltava inteira e o cliente pagava o cancelado.
    expect(items.filter(i => i.cancelado)).toHaveLength(1);
    expect(items).toContainEqual(PORCAO);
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
    fireEvent.change(screen.getByPlaceholderText("Buscar comanda..."), { target: { value: "5" } });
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
    fireEvent.change(screen.getByPlaceholderText("Buscar comanda..."), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
    fireEvent.click(screen.getByRole("button", { name: /Finalizar comanda/ }));
    await clicar("Sim, finalizar");

    expect(screen.getByText("Taxa de serviço (12%)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^✓ Receber R\$\s?112,00/ })).toBeInTheDocument();
  });
});
