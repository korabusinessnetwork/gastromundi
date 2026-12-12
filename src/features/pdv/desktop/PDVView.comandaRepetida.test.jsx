// @vitest-environment jsdom
//
// Rodada 1.3 da revisão (D-09): dois aparelhos abriam a mesma comanda, cada um
// com um id novo, e a tela mostrava só uma delas. Agora, ao gravar a comanda
// que acabou de abrir, o PDV confere no banco: se o número já está aberto em
// outro aparelho, os itens vão para aquela comanda.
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
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento: vi.fn(() => Promise.resolve({ ok: true })) }));

const naBase = vi.hoisted(() => ({ comanda: null }));
vi.mock("@/features/comandas/dados/comandas", async (original) => ({
  ...(await original()),
  buscarComandaAbertaPorNumero: vi.fn(() => Promise.resolve({ data: naBase.comanda, error: null })),
}));

import { setAppMock } from "@/test/mockApp";
import PDVView from "./index";

let notify, updatePending, addPending;

beforeEach(() => {
  vi.clearAllMocks();
  notify = vi.fn();
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  addPending = vi.fn(() => Promise.resolve({ error: null }));
});

const clicar = async (alvo) => { await act(async () => { fireEvent.click(alvo); }); };

function montar() {
  setAppMock({
    caixaAberto: true, pending: [],
    products: [{ id: 1, name: "Hambúrguer", price: 30, category: "Lanches", active: true }],
    currentUser: { id: 1, name: "Gerente", username: "gerente1", role: "gerente", permissions: { pdv: true } },
    updatePending, addPending, removePending: vi.fn(() => Promise.resolve({ error: null })),
    modoPdv: "balcao",
  });
  render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
}

async function abrirLancar(numero) {
  fireEvent.change(screen.getByPlaceholderText("Buscar comanda..."), { target: { value: numero } });
  await clicar(screen.getAllByRole("button", { name: new RegExp(`Comanda ${numero}`) })[0]);
  const entrar = screen.queryByRole("button", { name: /Entrar na comanda/ });
  if (entrar) {
    fireEvent.change(screen.getByPlaceholderText("Ex: 5, Varanda, Salão 2..."), { target: { value: "1" } });
    await clicar(entrar);
  }
  await clicar(screen.getAllByText("Hambúrguer")[0]);
  await clicar(screen.getByRole("button", { name: /^Lançar/ }));
}

describe("PDV, comanda aberta em outro aparelho", () => {
  it("os itens vão para a comanda que já existe, sem criar outra", async () => {
    naBase.comanda = { id: "DO-OUTRO", comanda: "7", status: "open", items: [{ uid: "u1", name: "Suco", price: 8, qty: 1 }], total: 8 };
    montar();
    await abrirLancar("7");

    expect(addPending).not.toHaveBeenCalled();
    expect(updatePending).toHaveBeenCalledWith("DO-OUTRO", expect.objectContaining({ total: 38 }), expect.anything());
    expect(notify).toHaveBeenCalledWith(expect.stringMatching(/já tinha sido aberta em outro aparelho/), expect.anything());
  });

  it("número livre no banco abre a comanda nova, como antes", async () => {
    naBase.comanda = null;
    montar();
    await abrirLancar("7");
    expect(addPending).toHaveBeenCalled();
  });
});
