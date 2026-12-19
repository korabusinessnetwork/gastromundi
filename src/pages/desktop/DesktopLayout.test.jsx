// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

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

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import { logAction } from "@/features/auditoria/dados/logger";
import DesktopLayout from "./DesktopLayout";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DesktopLayout, abrir e fechar caixa", () => {
  it("abrir caixa define o fundo, a sessão e caixa_aberto=true", async () => {
    const user = userEvent.setup();
    const appMock = setAppMock({ caixaAberto: false, pending: [], sales: [] });

    renderWithProviders(<DesktopLayout />);

    await user.click(screen.getByRole("button", { name: /abrir caixa/i }));
    await user.type(screen.getByPlaceholderText("0,00"), "150");
    await user.click(screen.getByRole("button", { name: /✓ abrir caixa/i }));

    expect(appMock.setFundoAtual).toHaveBeenCalledWith(150);
    expect(appMock.setSessaoAbertaEm).toHaveBeenCalledWith(expect.any(String));
    expect(appMock.setCaixaAberto).toHaveBeenCalledWith(true);
    expect(logAction).toHaveBeenCalledWith(
      "teste",
      "caixa:abrir",
      expect.objectContaining({ fundo: 150 }),
    );
  });

  it("fechar caixa grava o fechamento com totalVendas/totalConferido e define caixa_aberto=false", async () => {
    const user = userEvent.setup();
    const appMock = setAppMock({
      caixaAberto: true,
      pending: [], // nenhuma comanda aberta — obrigatório para o botão "Fechar Caixa" habilitar
      sales: [{ id: "s1", total: 100, at: new Date().toISOString(), pagamentos: [{ metodo: "dinheiro", valor: 100 }] }],
      fundoAtual: 50,
      meiosPagamento: ["dinheiro", "credito", "debito", "pix"],
    });

    renderWithProviders(<DesktopLayout />);

    await user.click(screen.getByRole("button", { name: /fechar caixa/i }));
    // Rodada 1.3 (R-05): o operador conta cada forma; dinheiro: 100 de venda + 50 de fundo = 150.
    const campos = document.querySelectorAll(".fechamento-modal__input-conferido");
    await user.type(campos[0], "150");
    for (const campo of [...campos].slice(1)) await user.type(campo, "0");
    await user.click(screen.getByRole("button", { name: /confirmar fechamento/i }));

    expect(appMock.addFechamento).toHaveBeenCalledWith(
      expect.objectContaining({ totalVendas: 100, totalConferido: 150 }),
    );
    expect(appMock.setCaixaAberto).toHaveBeenCalledWith(false);
    expect(logAction).toHaveBeenCalledWith(
      "teste",
      "caixa:fechar",
      expect.objectContaining({ totalVendas: 100, conferido: 150 }),
    );
  });
});

describe("DesktopLayout, retirada pela soma do caixa aberto (TD047)", () => {
  it("a janela recebe quanto já saiu sem senha nesta sessão: sem as autorizadas, sem reforço de troco e sem as de antes da abertura", async () => {
    const user = userEvent.setup();
    setAppMock({
      caixaAberto: true,
      pending: [],
      sales: [],
      fundoAtual: 1000,
      limiteSangria: 200,
      sessaoAbertaEm: "2026-12-19T08:00:00.000Z",
      movimentosCaixa: [
        { id: "m1", tipo: "sangria", valor: 100, autorizado_por: null, created_at: "2026-12-19T09:00:00.000Z" },
        { id: "m2", tipo: "sangria", valor: 50, autorizado_por: null, created_at: "2026-12-19T10:00:00.000Z" },
        { id: "m3", tipo: "sangria", valor: 300, autorizado_por: "Gil Gerente", created_at: "2026-12-19T11:00:00.000Z" },
        { id: "m4", tipo: "suprimento", valor: 500, autorizado_por: null, created_at: "2026-12-19T12:00:00.000Z" },
        { id: "m5", tipo: "sangria", valor: 70, autorizado_por: null, created_at: "2026-12-18T20:00:00.000Z" },
      ],
    });

    renderWithProviders(<DesktopLayout />);
    await user.click(screen.getByRole("button", { name: /retirar \/ colocar dinheiro/i }));

    expect(document.querySelector(".movimento-caixa__ja-retirado").textContent)
      .toBe("Já saíram R$ 150,00 sem senha neste caixa, o limite é R$ 200,00.");
  });
});

describe("DesktopLayout, marca no topo (Run 5, leva 11)", () => {
  // A barra com o nome só existe na largura de celular (< 768); useResponsive
  // lê window.innerWidth na montagem, então basta encolher a janela antes de
  // renderizar — sem dublê de hook.
  const LARGURA_ORIGINAL = window.innerWidth;
  const emCelular = () => { window.innerWidth = 480; };
  afterEach(() => { window.innerWidth = LARGURA_ORIGINAL; });

  const topo = () => document.querySelector(".desktop-layout__name-tenant").textContent;

  it("sem tema custom, mostra o nome CADASTRADO do estabelecimento", () => {
    // Antes: qualquer estabelecimento sem `nome_exibicao` via a marca de
    // OUTRO cliente escrita na própria barra do topo (decisão 017).
    emCelular();
    setAppMock({ tenant: { id: "t1", nome: "Casa Coffee", tema: {} } });

    renderWithProviders(<DesktopLayout />);

    expect(topo()).toContain("CASA COFFEE");
    expect(topo()).toContain("by Kora");
    expect(topo()).not.toContain("GASTROMUNDI");
  });

  it("sem tenant carregado, mostra só a marca da plataforma", () => {
    // Estado dos primeiros milissegundos de toda sessão (`tenant` começa
    // null) e de uma abertura offline. Nem marca alheia, nem "KORA by Kora".
    emCelular();
    setAppMock({ tenant: null });

    renderWithProviders(<DesktopLayout />);

    expect(topo().trim()).toBe("KORA");
    expect(topo()).not.toContain("GASTROMUNDI");
  });
});
