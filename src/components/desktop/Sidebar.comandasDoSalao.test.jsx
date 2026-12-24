// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/features/sessao/dados/adminAuth", () => ({
  verificarSenhaUsuario: vi.fn(() => Promise.resolve({ ok: false, erro: null })),
  verificarSenhaAdmin:   vi.fn(() => Promise.resolve({ ok: false, erro: null })),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import Sidebar from "./Sidebar";

/**
 * Rodada 293 (g5, QA de 24/12/2026): o menu contava o espelho do pedido do
 * delivery em `pending` como comanda aberta. Com três pedidos da vitrine, o
 * menu dizia "3 comandas em aberto", o selo de Frente de Caixa mostrava 3 e o
 * Fechar Caixa ficava travado, enquanto a Frente de Caixa dizia 0. O espelho é
 * da cozinha e da impressora, não é peça financeira (DELIVERY.md, o espelho em
 * pending), e a função fechar_caixa do banco não o confere: o menu conta só as
 * comandas do salão, como a Frente de Caixa e o Saldo do dia.
 */

const CAIXA = {
  id: 2, name: "Caixa Teste", username: "caixa1", role: "caixa",
  permissions: { pdv: true, relatorio: true },
};

const doSalao = (id, numero) => ({ id, comanda: numero, status: "open", created_by: "caixa1", items: [], total: 0 });
const doDelivery = (id, numero) => ({ id, comanda: numero, status: "open", created_by: "delivery", items: [], total: 0 });

function montar(pending) {
  setAppMock({ currentUser: CAIXA, pending, sales: [], users: [] });
  return renderWithProviders(<Sidebar caixaAberto={true} onFechamento={vi.fn()} onAbertura={vi.fn()} onMovimentoCaixa={vi.fn()} onLogout={vi.fn()} />);
}

const fecharCaixa = () => screen.getByRole("button", { name: /Fechar Caixa/ });
const seloDaFrente = () => screen.getByRole("link", { name: /Frente de Caixa/ }).querySelector(".sidebar__badge-contagem");

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Sidebar, o pedido do delivery em andamento não é comanda do salão (g5)", () => {
  it("só pedidos do delivery: sem aviso de comanda aberta, sem selo e com o Fechar Caixa liberado", () => {
    montar([doDelivery("d1", "261224-004"), doDelivery("d2", "261224-005"), doDelivery("d3", "261224-006")]);

    expect(screen.queryByText(/em aberto/)).toBeNull();
    expect(seloDaFrente()).toBeNull();
    expect(fecharCaixa()).toBeEnabled();
    expect(fecharCaixa()).toHaveAttribute("title", "Fechar Caixa");
  });

  it("uma comanda do salão e dois pedidos do delivery: conta 1 no aviso, no selo e na trava", () => {
    montar([doSalao("s1", "7"), doDelivery("d1", "261224-004"), doDelivery("d2", "261224-005")]);

    expect(screen.getByText("1 comanda em aberto")).toBeInTheDocument();
    expect(seloDaFrente()).toHaveTextContent("1");
    expect(fecharCaixa()).toBeDisabled();
    expect(fecharCaixa()).toHaveAttribute("title", "Feche as 1 comanda(s) abertas antes de fechar o caixa");
  });

  it("as comandas do salão continuam travando o Fechar Caixa, como antes", () => {
    montar([doSalao("s1", "7"), doSalao("s2", "8")]);

    expect(screen.getByText("2 comandas em aberto")).toBeInTheDocument();
    expect(seloDaFrente()).toHaveTextContent("2");
    expect(fecharCaixa()).toBeDisabled();
  });

  it("o selo conta só as abertas, como o cabeçalho da Frente de Caixa", () => {
    montar([doSalao("s1", "7"), { ...doSalao("s2", "8"), status: "closed" }]);

    expect(seloDaFrente()).toHaveTextContent("1");
    expect(screen.getByText("1 comanda em aberto")).toBeInTheDocument();
  });
});
