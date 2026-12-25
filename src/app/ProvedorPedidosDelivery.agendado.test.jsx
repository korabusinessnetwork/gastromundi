// @vitest-environment jsdom
//
// Rodada 300: quem avisa que chegou a hora de começar um pedido agendado é o app
// aberto, em qualquer tela, com o mesmo som e o mesmo aviso do pedido novo.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useNavigate } from "react-router-dom";

const mockSupabase = vi.hoisted(() => ({ atual: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.atual = createMockSupabase();
  return { supabase: mockSupabase.atual };
});
vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const dados = vi.hoisted(() => ({ listarPedidosDelivery: vi.fn(), haPedidoNovoDesde: vi.fn() }));
vi.mock("@/features/delivery/dados/deliveryPedidos", async (original) => ({ ...(await original()), ...dados }));
const alertarPedidosNovos = vi.hoisted(() => vi.fn(() => ({ tocou: true })));
vi.mock("@/features/delivery/regras/deliveryAlertas", async (original) => ({
  ...(await original()),
  alertarPedidosNovos,
  assinarEstadoDoSom: (fn) => { fn("liberado"); return () => {}; },
}));

import { setAppMock } from "@/test/mockApp";
import { TENANT_DE_TESTE, TOKEN_DE_TESTE } from "@/test/sessaoDeTeste";
import { retomarTempoReal } from "@/lib/dados/tempoReal";
import ProvedorPedidosDelivery from "./ProvedorPedidosDelivery";
import { usePainelDePedidosAberto, useCentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";

const AGORA = new Date("2027-04-21T13:00:00Z"); // 10:00 em São Paulo
const agendado = (id, comecar, para, extra = {}) => ({
  id, numero: `270421-00${id}`, status: "agendado", cliente_nome: "Ana", total: 40,
  created_at: "2027-04-20T23:00:00Z", comecar_em: comecar, agendado_para: para, ...extra,
});
const DAQUI_A_POUCO = agendado(1, "2027-04-21T13:01:00Z", "2027-04-21T13:31:00Z");
const DE_ONTEM = agendado(2, "2027-04-20T14:00:00Z", "2027-04-20T14:30:00Z");

function Caixa() {
  const ir = useNavigate();
  return <button onClick={() => ir("/app/delivery")}>Ir para o Delivery</button>;
}
function Quadro() {
  usePainelDePedidosAberto();
  const foco = useCentralPedidosDelivery()?.foco;
  const ir = useNavigate();
  return <button onClick={() => ir("/app/pdv")}>Quadro, pedido {foco?.id ?? "nenhum"}</button>;
}

const ler = (pedidos) => dados.listarPedidosDelivery.mockResolvedValue({ data: pedidos, error: null });
const passar = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

async function abrir() {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={["/app/pdv"]}>
        <ProvedorPedidosDelivery>
          <Routes>
            <Route path="/app/pdv" element={<Caixa />} />
            <Route path="/app/delivery" element={<Quadro />} />
          </Routes>
        </ProvedorPedidosDelivery>
      </MemoryRouter>,
    );
  });
  await passar(0);
}

beforeEach(() => {
  retomarTempoReal();
  mockSupabase.atual.reset();
  vi.clearAllMocks();
  mockSupabase.atual.auth.getSession.mockResolvedValue({ data: { session: { access_token: TOKEN_DE_TESTE } } });
  localStorage.clear();
  setAppMock({
    currentUser: { id: 1, name: "Dono", username: "dono", role: "admin", permissions: { produtos: true } },
    moduloHabilitado: () => true,
  });
  dados.haPedidoNovoDesde.mockResolvedValue({ novo: false, error: null });
  vi.useFakeTimers({ now: AGORA });
});
afterEach(() => vi.useRealTimers());

describe("a hora de começar um pedido agendado", () => {
  it("antes da hora ninguém toca; na hora, toca uma vez e o aviso aparece em qualquer tela", async () => {
    ler([DAQUI_A_POUCO]);
    await abrir();
    expect(alertarPedidosNovos).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();

    await passar(90_000);
    expect(alertarPedidosNovos).toHaveBeenCalledTimes(1);
    expect(alertarPedidosNovos.mock.calls[0][0].map((p) => p.id)).toEqual([1]);
    expect(screen.getByRole("alert")).toHaveTextContent("Hora de começar um pedido agendado");
    expect(screen.getByRole("alert")).toHaveTextContent("Pedido 270421-001, Ana, para hoje, 10:31");

    await passar(10 * 60_000);
    expect(alertarPedidosNovos).toHaveBeenCalledTimes(1);
  });

  it("o atrasado, que ninguém começou, avisa quando o app abre", async () => {
    ler([DE_ONTEM]);
    await abrir();
    expect(alertarPedidosNovos).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Pedido agendado atrasado");
  });

  it("um agendado novo que chega não toca como pedido novo", async () => {
    ler([]);
    await abrir();
    ler([DAQUI_A_POUCO]);
    await act(async () => {
      mockSupabase.atual.emitRealtime(`delivery-pedidos-realtime:${TENANT_DE_TESTE}`, { eventType: "INSERT", new: DAQUI_A_POUCO });
    });
    await passar(0);
    expect(alertarPedidosNovos).not.toHaveBeenCalled();
    // Mas a hora dele também chega.
    await passar(90_000);
    expect(alertarPedidosNovos).toHaveBeenCalledTimes(1);
  });

  it("passar pelo quadro sem começar não apaga o aviso; começar, em qualquer aparelho, apaga", async () => {
    ler([DE_ONTEM]);
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: /Ver pedido/ }));
    await passar(0);
    expect(screen.getByText("Quadro, pedido 2")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull(); // o quadro já mostra

    fireEvent.click(screen.getByText("Quadro, pedido 2"));
    await passar(0);
    expect(screen.getByRole("alert")).toHaveTextContent("Pedido agendado atrasado");

    await act(async () => {
      mockSupabase.atual.emitRealtime(`delivery-pedidos-realtime:${TENANT_DE_TESTE}`, {
        eventType: "UPDATE", new: { ...DE_ONTEM, status: "em_preparo", created_at: AGORA.toISOString() },
      });
    });
    await passar(0);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(alertarPedidosNovos).toHaveBeenCalledTimes(1);
  });

  it("dispensar tira o aviso da frente, e o próximo agendado avisa de novo", async () => {
    ler([DE_ONTEM, DAQUI_A_POUCO]);
    await abrir();
    fireEvent.click(screen.getByRole("button", { name: "Deixar para depois" }));
    expect(screen.queryByRole("alert")).toBeNull();
    await passar(90_000);
    expect(alertarPedidosNovos).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("alert")).toHaveTextContent("Pedido 270421-001");
  });

  it("com os avisos desligados neste aparelho não toca, e o aviso na tela continua", async () => {
    localStorage.setItem("kora.delivery.avisos", "0");
    ler([DE_ONTEM]);
    await abrir();
    expect(alertarPedidosNovos).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("quem sai leva o aviso junto, e quem entra depois é avisado de novo", async () => {
    ler([DE_ONTEM]);
    await abrir();
    const sessao = (currentUser) => act(async () => { setAppMock({ currentUser, moduloHabilitado: () => true }); await vi.advanceTimersByTimeAsync(0); });
    await sessao(null);
    fireEvent.click(screen.getByText("Ir para o Delivery"));
    await passar(60_000);
    expect(alertarPedidosNovos).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
