// @vitest-environment jsdom
//
// Rodada 291 (QA de 24/12/2026, g7): no computador, o pedido de retirada
// mostrava "Saiu para entrega" no botão e na coluna e "Confirmar entrega" no
// fim. Agora a retirada pronta tem coluna e botões próprios, e o aviso de
// sucesso fala de retirada.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act, fireEvent, within } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/features/delivery/dados/admin", async (original) => ({
  ...(await original()),
  carregarConfigDelivery: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock("@/features/delivery/desktop/BotaoReimprimirPedido", () => ({ default: () => null }));
const { avancarPedido } = vi.hoisted(() => ({ avancarPedido: vi.fn() }));
vi.mock("@/features/delivery/dados/deliveryPedidos", async (original) => ({
  ...(await original()),
  avancarPedido,
}));

import { setAppMock } from "@/test/mockApp";
import { CentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import AbaPedidos from "./AbaPedidos";

const agora = new Date().toISOString();
const PREPARO = { id: "r1", numero: "261224-011", status: "em_preparo", tipo_entrega: "retirada", total: 30, cliente_nome: "Rui", created_at: agora };
const PRONTO = { id: "r2", numero: "261224-012", status: "saiu_entrega", tipo_entrega: "retirada", total: 40, cliente_nome: "Lia", created_at: agora };
const EM_ROTA = { id: "e1", numero: "261224-013", status: "saiu_entrega", tipo_entrega: "entrega", total: 50, cliente_nome: "Edu", created_at: agora };

async function montar(pedidos, aviso = vi.fn()) {
  const valor = {
    lista: { pedidos, carregando: false, erro: null, recarregar: vi.fn(async () => {}) },
    avisosLigados: false, alternarAvisos: vi.fn(), som: "liberado", ativarSom: vi.fn(),
    avisados: [], dispensarAviso: vi.fn(), abrirPedido: vi.fn(), foco: null, painelAberto: false,
    registrarPainelAberto: vi.fn(() => () => {}),
  };
  await act(async () => {
    render(
      <CentralPedidosDelivery.Provider value={valor}>
        <AbaPedidos aviso={aviso} />
      </CentralPedidosDelivery.Provider>,
    );
  });
  return aviso;
}

const coluna = (titulo) => screen.getByText(titulo, { selector: ".delivery-view__coluna-titulo" }).closest(".delivery-view__coluna");

beforeEach(() => {
  setAppMock();
  avancarPedido.mockReset();
});

describe("AbaPedidos, pedido de retirada", () => {
  it("o preparo da retirada mostra 'Pronto para retirar', não 'Saiu para entrega'", async () => {
    await montar([PREPARO]);
    expect(screen.getByRole("button", { name: "Pronto para retirar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Saiu para entrega" })).not.toBeInTheDocument();
  });

  it("a retirada pronta fica na coluna 'Pronto para retirar', com 'Confirmar retirada'; a entrega em rota segue na dela", async () => {
    await montar([PRONTO, EM_ROTA]);
    const pronta = coluna("Pronto para retirar");
    expect(within(pronta).getByText("Lia")).toBeInTheDocument();
    expect(within(pronta).getByRole("button", { name: "Confirmar retirada" })).toBeInTheDocument();
    const rota = coluna("Saiu para entrega");
    expect(within(rota).getByText("Edu")).toBeInTheDocument();
    expect(within(rota).getByRole("button", { name: "Confirmar entrega" })).toBeInTheDocument();
  });

  it("o aviso de sucesso fala de retirada", async () => {
    avancarPedido.mockResolvedValueOnce({ data: {}, error: null, proximo: "saiu_entrega" });
    const aviso = await montar([PREPARO]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Pronto para retirar" })); });
    expect(aviso).toHaveBeenCalledWith("Pedido 261224-011: pronto para retirar.", "ok");
  });

  it("confirmar a retirada avisa que foi retirado e a venda registrada", async () => {
    avancarPedido.mockResolvedValueOnce({ data: {}, error: null, proximo: "entregue", venda: { venda_id: "v1" } });
    const aviso = await montar([PRONTO]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Confirmar retirada" })); });
    expect(aviso).toHaveBeenCalledWith("Pedido 261224-012 retirado, venda registrada.", "ok");
  });
});

// Rodada 291 (g24): com o pedido aberto em duas abas, a troca só vale se ele
// ainda está na etapa que a tela viu. Quando já andou para outra, a tela diz
// isso, em vez do "tente novamente" que faria a pessoa insistir.
describe("AbaPedidos, pedido que mudou em outro aparelho", () => {
  it("diz que o pedido mudou em outro aparelho", async () => {
    avancarPedido.mockResolvedValueOnce({
      data: null,
      error: new Error("Este pedido mudou em outro aparelho. Atualize a lista e confira em que etapa ele está."),
      proximo: "saiu_entrega",
    });
    const aviso = await montar([PREPARO]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Pronto para retirar" })); });
    expect(aviso).toHaveBeenCalledWith("Este pedido mudou em outro aparelho. Atualize a lista e confira em que etapa ele está.", "err");
  });
});
