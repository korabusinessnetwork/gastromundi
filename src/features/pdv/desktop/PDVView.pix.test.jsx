// @vitest-environment jsdom
//
// Rodada 230, no caminho inteiro do caixa: abrir a comanda, finalizar, escolher
// Pix, ver o QR Code com o total da conta (com a taxa de serviço) e receber.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento: vi.fn(() => Promise.resolve({ ok: true })) }));
vi.mock("@/lib/qrCodeSvg", () => ({ montarSvgQrCode: vi.fn(async (codigo) => `<svg>${codigo}</svg>`) }));

import { setAppMock } from "@/test/mockApp";
import PDVView from "./index";

const CHAVE = { tenant_id: "t1", tipo: "aleatoria", chave: "123e4567-e12b-12d1-a456-426655440000", nome: "Cantina A", cidade: "Sao Paulo" };
const ITENS = [{ uid: "i1", id: 1, name: "Cerveja", price: 16.1, qty: 3 }, { uid: "i2", id: 2, name: "Batata", price: 20, qty: 1 }];

const clicar = async (nome) => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); }); };

async function irParaOCheckout(extra) {
  const addSale = vi.fn(() => Promise.resolve());
  setAppMock({
    caixaAberto: true, products: [], addSale,
    pending: [{ id: "ORDEM7", comanda: "7", mesa: "", garcom: "Bruno", status: "open", items: ITENS, total: 68.3, created_at: new Date().toISOString() }],
    ...extra,
  });
  render(<MemoryRouter><PDVView notify={vi.fn()} /></MemoryRouter>);
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "7" } });
  fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
  fireEvent.click(screen.getByRole("button", { name: /Finalizar comanda/ }));
  await clicar("Sim, finalizar");
  return addSale;
}

beforeEach(() => {
  vi.clearAllMocks();
  mock.supabase.reset();
  mock.supabase.setTableResult("chave_pix", { data: [CHAVE], error: null });
});

describe("PDV do computador, Pix com QR Code", () => {
  it("o QR Code cobra o total da conta com a taxa, e Recebi o Pix registra a venda em Pix", async () => {
    const addSale = await irParaOCheckout({ taxaServico: true });
    await clicar("Pix");
    // 68,30 + 10% = 75,13.
    const qr = await screen.findByRole("img", { name: "QR Code do Pix de R$ 75,13" });
    expect(decodeURIComponent(qr.getAttribute("src"))).toContain("540575.13");
    await clicar(/Recebi o Pix de R\$ 75,13/);
    expect(addSale).toHaveBeenCalledWith(expect.objectContaining({ total: 75.13, pagamentos: [expect.objectContaining({ metodo: "pix", valor: 75.13 })] }));
  });

  it("com o Pix marcado para a maquininha, o caixa não mostra outro QR Code", async () => {
    await irParaOCheckout({ addonHabilitado: (a) => a === "tef", metodosTef: ["credito", "debito", "pix"] });
    await clicar("Pix");
    expect(screen.queryByRole("img", { name: /QR Code/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Receber R\$ 68,30 · Pix/ })).toBeEnabled();
  });
});
