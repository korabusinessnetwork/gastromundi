// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/**
 * Rodada 313 (decisão do dono de 2026-12-26): o banco recusa a venda e o fiado
 * de cliente excluído (GMK03, 20270426). O seletor do fiado já não oferece o
 * excluído (a busca só lista os ativos); a recusa chega quando o cliente é
 * excluído em outro aparelho com o fechamento da conta aberto. O checkout mostra
 * a frase do banco e tira o cliente da venda, para o caixa escolher outro (no
 * fiado) ou receber sem ele (nas outras formas), com o mesmo id da venda.
 */

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({
  useTravaComanda: () => ({ bloqueio: null }),
}));
vi.mock("@/features/impressao/regras/despacho", () => ({
  imprimirLancamento: vi.fn(() => Promise.resolve({ ok: true })),
}));

import { setAppMock } from "@/test/mockApp";
import PDVView from "./index";

const FRASE = "Este cliente foi excluído do cadastro e não pode receber venda nem fiado. Escolha outro cliente.";
const SAIU_DA_VENDA = "Este cliente foi excluído do cadastro e saiu desta venda. Confirme o pagamento de novo para registrar a venda sem cliente.";
const JOAO = { id: "c1", nome: "João Silva", telefone: "11977776666", documento: null, documento_tipo: null };
const BATATA = { uid: "i2", id: 2, name: "Batata", price: 20, qty: 1 };

let appMock;
beforeEach(() => {
  vi.clearAllMocks();
  mockSupabase.current.setTableResult("clientes", { data: [JOAO], error: null });
});

const comanda = (extra = {}) => ({
  id: "ORDEM7", comanda: "7", mesa: "", garcom: "Bruno", status: "open",
  items: [BATATA], total: 20, created_at: new Date().toISOString(), ...extra,
});

const clicar = async (nome) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: nome }));
  });
};

async function irParaOCheckout(addSale, extraComanda) {
  appMock = setAppMock({
    caixaAberto: true, pending: [comanda(extraComanda)], products: [],
    meiosPagamento: ["dinheiro", "pix", "fiado"],
    metodosCustom: [{ id: "fiado", label: "Fiado" }],
    addSale,
    removePending: vi.fn(async (id) => {
      appMock.pending = appMock.pending.filter((o) => o.id !== id);
      return { error: null };
    }),
  });
  render(<MemoryRouter><PDVView notify={vi.fn()} /></MemoryRouter>);
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "7" } });
  fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
  fireEvent.click(screen.getByRole("button", { name: /Finalizar comanda/ }));
  await clicar("Sim, finalizar");
}

describe("Checkout, cliente excluído com a conta aberta", () => {
  it("no fiado: a tela mostra a frase do banco, tira o cliente e pede outro", async () => {
    const addSale = vi.fn().mockRejectedValueOnce({ code: "GMK03", message: FRASE });
    await irParaOCheckout(addSale);

    await clicar("Fiado");
    fireEvent.change(screen.getByPlaceholderText("Fiado exige cliente, busque por nome ou telefone"), { target: { value: "João" } });
    const resultado = await screen.findByRole("button", { name: /João Silva/ });
    await act(async () => { fireEvent.click(resultado); });
    expect(screen.getByRole("button", { name: "Trocar cliente" })).toBeInTheDocument();

    await clicar(/^✓ Receber/);

    expect(await screen.findByText(FRASE)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Trocar cliente" })).not.toBeInTheDocument();
    expect(screen.getByText("Busque ou cadastre o cliente do fiado acima")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^✓ Receber/ })).toBeDisabled();
    expect(addSale.mock.calls[0][0].clienteId).toBe("c1");
  });

  // Ajuste 1 da revisão: no Pix não há seletor de cliente, e a frase do banco
  // ("Escolha outro cliente") mandava escolher onde não dá. A tela diz que o
  // cliente saiu da venda e qual é a próxima ação.
  it("no Pix, com o cliente que veio da comanda: a frase diz que ele saiu da venda, e o novo Receber vai sem o cliente, com o mesmo id", async () => {
    const addSale = vi.fn()
      .mockRejectedValueOnce({ code: "GMK03", message: FRASE })
      .mockResolvedValueOnce({ error: null });
    // O cadastro do cliente da comanda, lido pelo id (buscarClientePorId).
    mockSupabase.current.setTableResult("clientes", { data: JOAO, error: null });
    await irParaOCheckout(addSale, { cliente_id: "c1", cliente_nome: "João Silva" });

    await clicar("Pix");
    await clicar(/^✓ Receber/);
    expect(await screen.findByText(SAIU_DA_VENDA)).toBeInTheDocument();
    expect(screen.queryByText(FRASE)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Fiado exige cliente, busque por nome ou telefone")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^✓ Receber/ })).toBeEnabled();
    expect(addSale.mock.calls[0][0].clienteId).toBe("c1");

    await clicar(/^✓ Receber/);
    expect(addSale).toHaveBeenCalledTimes(2);
    expect(addSale.mock.calls[1][0].clienteId).toBeNull();
    expect(addSale.mock.calls[1][0].id).toBe(addSale.mock.calls[0][0].id);
    expect(await screen.findByText("Pagamento confirmado!")).toBeInTheDocument();
  });

  it("outra recusa do banco segue como antes: o cliente continua na venda", async () => {
    const addSale = vi.fn().mockRejectedValueOnce({ code: "P0001", message: "Comanda em uso por Ana." });
    await irParaOCheckout(addSale);

    await clicar("Fiado");
    fireEvent.change(screen.getByPlaceholderText("Fiado exige cliente, busque por nome ou telefone"), { target: { value: "João" } });
    const resultado = await screen.findByRole("button", { name: /João Silva/ });
    await act(async () => { fireEvent.click(resultado); });
    await clicar(/^✓ Receber/);

    expect(await screen.findByText("Comanda em uso por Ana.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Trocar cliente" })).toBeInTheDocument();
  });
});
