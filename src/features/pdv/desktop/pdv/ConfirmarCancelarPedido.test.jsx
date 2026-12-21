// @vitest-environment jsdom
//
// Rodada 220 (E-3 do raio-x do Jarvas): a comanda aberta no quadrado vazio do
// PDV só existe na tela até alguém lançar item. Cancelar essa comanda chamava a
// exclusão de um id que o banco não tem, a exclusão voltava sem erro, e a tela
// gravava "comanda:cancelar" no registro de atividades e "pedido.cancelado"
// para o Jarvas, que contava como cancelamento do operador. Estes testes
// prendem a janela: a comanda que só existe na tela sai sem registro nenhum, e
// a que o banco não apagou não vira cancelamento.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));

import { logAction } from "@/features/auditoria/dados/logger";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { COMANDA_NAO_APAGADA } from "@/features/comandas/dados/comandas";
import ConfirmarCancelarPedido from "./ConfirmarCancelarPedido";

let tela;

function montar(selected, { removePending, motivo = "", cartItems = [] } = {}) {
  tela = {
    selected,
    cartItems,
    currentUser: { id: 1, name: "Carla", username: "carla1", role: "caixa" },
    removePending: removePending ?? vi.fn(() => Promise.resolve({ error: null })),
    setConfirmCancelar: vi.fn(),
    confirmCancelarMotivo: motivo,
    setConfirmCancelarMotivo: vi.fn(),
    cancelandoComanda: false,
    setCancelandoComanda: vi.fn(),
    handleBack: vi.fn(),
    notify: vi.fn(),
  };
  return render(<ConfirmarCancelarPedido tela={tela} />);
}

const clicar = async (alvo) => { await act(async () => { fireEvent.click(alvo); }); };

const VIRTUAL = { id: "v-1", comanda: "12", items: [], total: 0, _virtual: true };
const SALVA_VAZIA = { id: "p-1", comanda: "13", items: [], total: 0 };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("cancelar a comanda que só existe na tela (aberta no quadrado vazio)", () => {
  it("diz que nada foi salvo e não pede motivo", () => {
    montar(VIRTUAL);
    expect(screen.getByText("Cancelar comanda?")).toBeInTheDocument();
    expect(screen.getByText("Esta comanda ainda não foi salva e nada foi lançado nela. Ela só sai da tela.")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Motivo do cancelamento/)).toBeNull();
    expect(screen.getByRole("button", { name: "Sim, cancelar" })).toBeEnabled();
  });

  it("só fecha a tela: não apaga nada no banco, não registra atividade nem cancelamento", async () => {
    montar(VIRTUAL);
    await clicar(screen.getByRole("button", { name: "Sim, cancelar" }));

    expect(tela.handleBack).toHaveBeenCalledTimes(1);
    expect(tela.setConfirmCancelar).toHaveBeenCalledWith(false);
    expect(tela.removePending).not.toHaveBeenCalled();
    expect(logAction).not.toHaveBeenCalled();
    expect(emitirEvento).not.toHaveBeenCalled();
    expect(tela.notify).not.toHaveBeenCalled();
  });
});

// Ajuste da revisão de segurança (A-1): a comanda que só existe na tela pode
// ter itens no carrinho que ainda não foram lançados. A janela dizia "Ela só sai
// da tela." e o carrinho inteiro sumia num toque, enquanto o Voltar, ao lado,
// avisa a perda. A janela tem de dizer quantos itens somem e deixar continuar.
describe("cancelar a comanda que só existe na tela, com itens no carrinho", () => {
  const CARRINHO = [
    { id: "i-1", name: "Chopp", qty: 5, price: 12 },
    { id: "i-2", name: "Porção", qty: 3, price: 30 },
  ];

  it("diz quantos itens ainda não lançados vão sumir, e não diz que nada se perde", () => {
    montar(VIRTUAL, { cartItems: CARRINHO });
    expect(screen.getByText("Esta comanda ainda não foi salva. Os 8 itens que ainda não foram lançados vão sumir.")).toBeInTheDocument();
    expect(screen.queryByText(/Ela só sai da tela/)).toBeNull();
    expect(screen.getByRole("button", { name: "Continuar no pedido" })).toHaveFocus();
  });

  it("com um item só, a frase fica no singular", () => {
    montar(VIRTUAL, { cartItems: [{ id: "i-1", name: "Chopp", qty: 1, price: 12 }] });
    expect(screen.getByText("Esta comanda ainda não foi salva. O item que ainda não foi lançado vai sumir.")).toBeInTheDocument();
  });

  it("Continuar no pedido fecha a janela e não descarta nada", async () => {
    montar(VIRTUAL, { cartItems: CARRINHO });
    await clicar(screen.getByRole("button", { name: "Continuar no pedido" }));

    expect(tela.setConfirmCancelar).toHaveBeenCalledWith(false);
    expect(tela.handleBack).not.toHaveBeenCalled();
    expect(tela.removePending).not.toHaveBeenCalled();
  });

  it("só descarta com o Sim, e sem registro nenhum, porque nada foi para o banco", async () => {
    montar(VIRTUAL, { cartItems: CARRINHO });
    await clicar(screen.getByRole("button", { name: "Sim, cancelar" }));

    expect(tela.handleBack).toHaveBeenCalledTimes(1);
    expect(tela.removePending).not.toHaveBeenCalled();
    expect(logAction).not.toHaveBeenCalled();
    expect(emitirEvento).not.toHaveBeenCalled();
  });
});

describe("cancelar a comanda salva sem item lançado", () => {
  it("sem motivo o botão fica desligado", () => {
    montar(SALVA_VAZIA);
    expect(screen.getByLabelText(/Motivo do cancelamento/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sim, cancelar" })).toBeDisabled();
  });

  it("com o banco confirmando, apaga, registra a atividade e o cancelamento, e volta para a lista", async () => {
    montar(SALVA_VAZIA, { motivo: "cliente desistiu" });
    await clicar(screen.getByRole("button", { name: "Sim, cancelar" }));

    expect(tela.removePending).toHaveBeenCalledWith("p-1");
    expect(logAction).toHaveBeenCalledWith("carla1", "comanda:cancelar", expect.objectContaining({ comanda: "13", motivo: "cliente desistiu" }));
    expect(emitirEvento).toHaveBeenCalledWith("pedido.cancelado", "pedidos",
      { pedido_id: "p-1", comanda: "13", motivo: "cliente desistiu", itens: 0 }, "carla1");
    expect(tela.handleBack).toHaveBeenCalledTimes(1);
  });

  it("quando a comanda não saiu do banco, não vira cancelamento: avisa e volta para a lista", async () => {
    const removePending = vi.fn(() => Promise.resolve({
      error: { code: COMANDA_NAO_APAGADA, message: "A comanda não saiu do banco." },
    }));
    montar(SALVA_VAZIA, { removePending, motivo: "cliente desistiu" });
    await clicar(screen.getByRole("button", { name: "Sim, cancelar" }));

    expect(logAction).not.toHaveBeenCalled();
    expect(emitirEvento).not.toHaveBeenCalled();
    expect(tela.notify).toHaveBeenCalledWith(
      "Nada foi cancelado, esta comanda já não está aberta. Ela pode ter sido fechada ou cancelada em outro aparelho.", "err",
    );
    expect(tela.handleBack).toHaveBeenCalledTimes(1);
  });

  it("com outra falha, não registra nada e deixa tentar de novo", async () => {
    const removePending = vi.fn(() => Promise.resolve({ error: { code: "42501", message: "permission denied" } }));
    montar(SALVA_VAZIA, { removePending, motivo: "cliente desistiu" });
    await clicar(screen.getByRole("button", { name: "Sim, cancelar" }));

    expect(logAction).not.toHaveBeenCalled();
    expect(emitirEvento).not.toHaveBeenCalled();
    expect(tela.notify).toHaveBeenCalledWith("Não foi possível cancelar a comanda. Tente novamente.", "err");
    expect(tela.handleBack).not.toHaveBeenCalled();
  });
});
