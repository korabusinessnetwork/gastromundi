// @vitest-environment jsdom
//
// Integração das rodadas 330 a 336 (27/12/2026, resíduo da rodada 334): o "Ver
// pedido" do aviso de pedido novo do delivery navegava por fora do layout, sem a
// guarda da troca de tela. Com item no carrinho da Frente de Caixa, a pessoa ia
// para o quadro de pedidos e o carrinho sumia sem pergunta, e com um lançamento
// correndo a troca não esperava. Agora o layout registra o `antesDeTrocarDeTela`
// do menu na central do delivery, e o aviso o consulta antes de navegar.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";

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
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({
  emitirEvento: vi.fn(),
  buscarInsights: vi.fn(() => Promise.resolve({ data: [], error: null })),
  atualizarStatusInsight: vi.fn(() => Promise.resolve({ data: null, error: null })),
}));
vi.mock("@/features/jarvas/dados/jarvasAssistente", () => ({ perguntarAoJarvas: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento: vi.fn(() => Promise.resolve({ ok: true })) }));

const dados = vi.hoisted(() => ({
  listarPedidosDelivery: vi.fn(),
  haPedidoNovoDesde: vi.fn(),
}));
vi.mock("@/features/delivery/dados/deliveryPedidos", async (original) => ({
  ...(await original()),
  ...dados,
}));
vi.mock("@/features/delivery/regras/deliveryAlertas", async (original) => ({
  ...(await original()),
  alertarPedidosNovos: vi.fn(() => ({ tocou: true })),
  liberarSom: vi.fn(async () => "liberado"),
  assinarEstadoDoSom: (fn) => { fn("liberado"); return () => {}; },
  notificacoesSuportadas: () => false,
}));

import { setAppMock } from "@/test/mockApp";
import { TENANT_DE_TESTE, TOKEN_DE_TESTE } from "@/test/sessaoDeTeste";
import { retomarTempoReal } from "@/lib/dados/tempoReal";
import { filaOffline } from "@/lib/offline/filaApp";
import ProvedorPedidosDelivery from "./ProvedorPedidosDelivery";
import DesktopLayout from "@/pages/desktop/DesktopLayout";
import PDVPage from "@/pages/desktop/PDVPage";

const supa = () => mockSupabase.atual;
const assentar = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const clicar = async (alvo) => { await act(async () => { fireEvent.click(alvo); }); await assentar(); };

const ANTIGO = { id: "p1", numero: "1001", status: "recebido", cliente_nome: "Bia", total: 20, created_at: "2026-12-18T19:00:00Z" };
const NOVO = { id: "p2", numero: "1002", status: "recebido", cliente_nome: "Ana Souza", total: 58, created_at: "2026-12-18T19:10:00Z" };
const comanda = { id: "ORDEM33", comanda: "33", mesa: "9", garcom: "Bruno", status: "open", items: [], total: 0, created_at: new Date().toISOString() };
const HAMBURGUER = { id: 1, name: "Hambúrguer", price: 30, category: "Lanches", active: true };
const CAIXA = { id: 1, name: "Caixa", username: "caixa1", role: "caixa", permissions: { pdv: true, clientes: true } };

let logout, updatePending, soltar;

function Caminho() {
  const { pathname } = useLocation();
  return <span data-testid="caminho">{pathname}</span>;
}

async function montar() {
  setAppMock({
    caixaAberto: true, pending: [comanda], products: [HAMBURGUER], sales: [],
    currentUser: CAIXA, moduloHabilitado: () => true,
    logout, updatePending: (...args) => updatePending(...args),
    addPending: vi.fn(() => Promise.resolve({ error: null })),
    removePending: vi.fn(() => Promise.resolve({ error: null })),
    estabelecimentoDaqui: () => TENANT_DE_TESTE,
    pendenciasDaSessao: 0,
  });
  await act(async () => {
    render(
      <MemoryRouter initialEntries={["/app/pdv"]}>
        <ProvedorPedidosDelivery>
          <Routes>
            <Route path="/app" element={<DesktopLayout />}>
              <Route path="pdv" element={<PDVPage />} />
              <Route path="delivery" element={<p>Quadro de pedidos</p>} />
            </Route>
          </Routes>
          <Caminho />
        </ProvedorPedidosDelivery>
      </MemoryRouter>,
    );
  });
  await assentar();
}

async function chegaPedido() {
  dados.listarPedidosDelivery.mockResolvedValue({ data: [NOVO, ANTIGO], error: null });
  await act(async () => {
    supa().emitRealtime(`delivery-pending-espelho:${TENANT_DE_TESTE}`, { eventType: "INSERT", new: { id: "dlv_x", created_by: "delivery" } });
  });
  await assentar();
  expect(screen.getByRole("alert")).toHaveTextContent("Novo pedido de delivery");
}

async function entrarComUmItem() {
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "33" } });
  await clicar(screen.getByRole("button", { name: /Comanda 33/ }));
  await clicar(screen.getAllByText("Hambúrguer")[0]);
  expect(screen.getByText(/Adicionando \(1\)/)).toBeInTheDocument();
}

const verPedido = () => clicar(screen.getByRole("button", { name: /Ver pedido/ }));

beforeEach(() => {
  retomarTempoReal();
  supa().reset();
  vi.clearAllMocks();
  supa().auth.getSession.mockResolvedValue({ data: { session: { access_token: TOKEN_DE_TESTE } } });
  localStorage.clear();
  filaOffline.limpar();
  logout = vi.fn();
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  dados.listarPedidosDelivery.mockResolvedValue({ data: [ANTIGO], error: null });
  dados.haPedidoNovoDesde.mockResolvedValue({ novo: false, error: null });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("o Ver pedido do aviso do delivery passa pela guarda da troca de tela, como o menu", () => {
  it("com item no carrinho da Frente de Caixa, pergunta antes, e Continuar no pedido fica com o item", async () => {
    await montar();
    await entrarComUmItem();
    await chegaPedido();

    await verPedido();

    expect(screen.getByTestId("caminho")).toHaveTextContent("/app/pdv");
    const pergunta = screen.getByRole("alertdialog");
    expect(pergunta).toHaveTextContent("1 item ainda não foi lançado");
    expect(screen.getByRole("button", { name: "Lançar e sair" })).toBeInTheDocument();

    await clicar(screen.getByRole("button", { name: "Continuar no pedido" }));
    expect(screen.getByTestId("caminho")).toHaveTextContent("/app/pdv");
    expect(screen.getByText(/Adicionando \(1\)/)).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("Sair sem lançar vai para o quadro de pedidos, sem gravar e sem tirar do sistema", async () => {
    await montar();
    await entrarComUmItem();
    await chegaPedido();
    await verPedido();

    await clicar(screen.getByRole("button", { name: "Sair sem lançar" }));

    expect(screen.getByTestId("caminho")).toHaveTextContent("/app/delivery");
    expect(screen.getByText("Quadro de pedidos")).toBeInTheDocument();
    expect(updatePending).not.toHaveBeenCalled();
    expect(logout).not.toHaveBeenCalled();
  });

  it("com o carrinho vazio, vai direto para o quadro de pedidos", async () => {
    await montar();
    await chegaPedido();

    await verPedido();

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByTestId("caminho")).toHaveTextContent("/app/delivery");
  });

  it("com um lançamento correndo, não troca de tela e pede para esperar, como o menu", async () => {
    updatePending = vi.fn(() => new Promise((resolver) => { soltar = () => resolver({ error: null }); }));
    await montar();
    await entrarComUmItem();
    await clicar(screen.getByRole("button", { name: /Lançar pedido/ }));
    await chegaPedido();

    await verPedido();

    expect(screen.getByTestId("caminho")).toHaveTextContent("/app/pdv");
    expect(screen.getByText("O pedido está sendo lançado. Espere terminar para trocar de tela.")).toBeInTheDocument();
    await act(async () => { soltar(); });
  });
});
