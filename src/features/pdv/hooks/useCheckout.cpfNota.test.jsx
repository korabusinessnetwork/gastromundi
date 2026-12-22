// @vitest-environment jsdom
//
// Frente 5 do raio-x da nota fiscal: a pergunta "CPF na nota" só aparece
// quando a nota vai ser emitida (T-2 e decisão 054: a emissão ligada, não o
// adicional `nfe`) e quando há valor a pagar (T-18: a cortesia não tem nota).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/features/clientes/dados/clientes", () => ({ buscarClientePorId: vi.fn(() => Promise.resolve({ data: null })) }));

const emissaoFiscalLigadaMock = vi.fn(() => Promise.resolve(true));
vi.mock("@/features/fiscal/dados/fiscal", () => ({
  emissaoFiscalLigada: (...a) => emissaoFiscalLigadaMock(...a),
}));

import { setAppMock } from "@/test/mockApp";
import { useCheckout } from "./useCheckout";

const ITENS_PAGOS = [{ name: "X-Salada", price: 30, qty: 1, id: 1 }];
const ITENS_CORTESIA = [{ name: "Café da casa", price: 0, qty: 1, id: 2 }];

function montar(items, overrides = {}) {
  setAppMock({ addonHabilitado: () => false, ...overrides });
  const onConfirm = vi.fn(() => Promise.resolve({}));
  const hook = renderHook(() => useCheckout({ comanda: { comanda: "5" }, items, onConfirm, onBack: vi.fn() }));
  act(() => hook.result.current.updatePagamento(0, { metodo: "pix" }));
  return { ...hook, onConfirm };
}

beforeEach(() => {
  vi.clearAllMocks();
  emissaoFiscalLigadaMock.mockResolvedValue(true);
});

describe("useCheckout, pergunta do CPF na nota", () => {
  it("decisão 054: com a emissão ligada, pergunta o CPF mesmo sem o adicional nfe", async () => {
    const { result, onConfirm } = montar(ITENS_PAGOS);
    await act(async () => { await result.current.handleConfirm(); });
    expect(result.current.cpfNotaAberto).toBe(true);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("T-2: com a emissão desligada, não pergunta o CPF e finaliza direto, mesmo com o adicional nfe", async () => {
    emissaoFiscalLigadaMock.mockResolvedValue(false);
    const { result, onConfirm } = montar(ITENS_PAGOS, { addonHabilitado: (a) => a === "nfe" });
    await act(async () => { await result.current.handleConfirm(); });
    expect(result.current.cpfNotaAberto).toBe(false);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0][0].dest).toBeUndefined();
  });

  it("T-18: venda sem valor a pagar não pergunta o CPF nem consulta a emissão", async () => {
    const { result, onConfirm } = montar(ITENS_CORTESIA, { addonHabilitado: (a) => a === "nfe" });
    expect(result.current.total).toBe(0);
    await act(async () => { await result.current.handleConfirm(); });
    expect(emissaoFiscalLigadaMock).not.toHaveBeenCalled();
    expect(result.current.cpfNotaAberto).toBe(false);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("dois toques no Receber enquanto confere a emissão finalizam uma vez só", async () => {
    emissaoFiscalLigadaMock.mockResolvedValue(false);
    const { result, onConfirm } = montar(ITENS_PAGOS);
    await act(async () => {
      await Promise.all([result.current.handleConfirm(), result.current.handleConfirm()]);
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
