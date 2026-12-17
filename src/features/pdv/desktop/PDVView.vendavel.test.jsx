// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/**
 * Rodada 203 (TD033): o leitor de código de barras do PDV do computador
 * procurava o código no catálogo inteiro, cortando só o produto desligado.
 * Insumo e item de produção entravam no pedido pelo código. A regra passa a
 * ser a mesma da grade e da aba Pedido do garçom (`produtoVendavel`).
 *
 * O leitor está atrás de `FEATURE_BARCODE_SCANNER`, desligado hoje; o teste
 * liga a chave para provar o caminho que volta no dia em que ela ligar.
 */

vi.mock("@/constants/features", async (original) => ({
  ...(await original()),
  FEATURE_BARCODE_SCANNER: true,
}));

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
vi.mock("@/features/impressao/regras/despacho", () => ({
  imprimirLancamento: vi.fn(() => Promise.resolve({ ok: true })),
}));

import { setAppMock } from "@/test/mockApp";
import PDVView from "./index";

const CERVEJA = { id: 1, name: "Cerveja", price: 10, category: "Bebidas", active: true, codigo_barras: "1001" };
const FARINHA = { id: 2, name: "Farinha de trigo", price: 0, category: "Insumo", active: true, codigo_barras: "2002" };
const MOLHO   = { id: 3, name: "Molho da casa", price: 12, category: "Produção", active: true, codigo_barras: "3003" };
const CHOPP   = { id: 4, name: "Chopp", price: 12, category: "Bebidas", active: false, codigo_barras: "4004" };

let updatePending;

beforeEach(() => {
  vi.clearAllMocks();
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  setAppMock({
    caixaAberto: true,
    pending: [{ id: "ORDEM7", comanda: "7", mesa: "3", garcom: "Bruno", status: "open", items: [], total: 0, created_at: new Date().toISOString() }],
    products: [CERVEJA, FARINHA, MOLHO, CHOPP],
    updatePending,
    addPending: vi.fn(() => Promise.resolve({ error: null })),
    removePending: vi.fn(() => Promise.resolve({ error: null })),
  });
  render(<MemoryRouter><PDVView notify={vi.fn()} /></MemoryRouter>);
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "7" } });
  fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
  fireEvent.click(screen.getByRole("button", { name: /Scanner/ }));
});

function lerCodigo(codigo) {
  const campo = screen.getByPlaceholderText("Digite ou escaneie o código...");
  fireEvent.change(campo, { target: { value: codigo } });
  fireEvent.keyDown(campo, { key: "Enter" });
}

describe("PDV do computador, leitor de código de barras (rodada 203, TD033)", () => {
  it.each([
    ["insumo", FARINHA],
    ["item de produção", MOLHO],
    ["produto desligado", CHOPP],
  ])("o código de um %s não entra no pedido e o leitor diz que não achou", (_tipo, produto) => {
    lerCodigo(produto.codigo_barras);
    expect(screen.getByText("Código não encontrado")).toBeInTheDocument();
    expect(screen.queryByText(/Item adicionado/)).not.toBeInTheDocument();
  });

  it("só o produto vendável entra: lançar depois de ler os quatro códigos leva só a cerveja", async () => {
    for (const p of [FARINHA, MOLHO, CHOPP, CERVEJA]) lerCodigo(p.codigo_barras);
    expect(screen.getByText(/Item adicionado/)).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Lançar pedido" }));
    });

    const [id, mudancas] = updatePending.mock.calls[0];
    expect(id).toBe("ORDEM7");
    expect(mudancas.items.map((i) => [i.id, i.qty])).toEqual([[CERVEJA.id, 1]]);
  });
});
