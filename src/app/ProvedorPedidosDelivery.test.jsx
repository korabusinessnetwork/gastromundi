// @vitest-environment jsdom
//
// Revisão do delivery de 2026-12-18, item 3: o aviso de pedido novo só
// existia dentro da aba Pedidos do Delivery. Quem passava a noite na Frente
// de Caixa não ouvia nada; o pedido que chegava com o tempo real caído não
// aparecia nem tocava; e o som ficava mudo calado depois de recarregar.
// Aqui a central monta no nível do app e vale em qualquer tela.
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

const dados = vi.hoisted(() => ({
  listarPedidosDelivery: vi.fn(),
  haPedidoNovoDesde: vi.fn(),
}));
vi.mock("@/features/delivery/dados/deliveryPedidos", async (original) => ({
  ...(await original()),
  ...dados,
}));

const som = vi.hoisted(() => ({
  estado: "liberado",
  ouvinte: null,
  alertarPedidosNovos: vi.fn(() => ({ tocou: true })),
  liberarSom: vi.fn(async () => "liberado"),
}));
vi.mock("@/features/delivery/regras/deliveryAlertas", async (original) => ({
  ...(await original()),
  alertarPedidosNovos: som.alertarPedidosNovos,
  liberarSom: som.liberarSom,
  assinarEstadoDoSom: (fn) => {
    som.ouvinte = fn;
    fn(som.estado);
    return () => { som.ouvinte = null; };
  },
  notificacoesSuportadas: () => false,
}));

import { setAppMock } from "@/test/mockApp";
import { TENANT_DE_TESTE, TOKEN_DE_TESTE } from "@/test/sessaoDeTeste";
import { retomarTempoReal } from "@/lib/dados/tempoReal";
import ProvedorPedidosDelivery from "./ProvedorPedidosDelivery";
import { usePainelDePedidosAberto, useCentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import { usePedidosDelivery } from "@/features/delivery/hooks/usePedidosDelivery";

const supa = () => mockSupabase.atual;
const assentar = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

const ANTIGO = { id: "p1", numero: "1001", status: "recebido", cliente_nome: "Bia", total: 20, created_at: "2026-12-18T19:00:00Z" };
const NOVO = { id: "p2", numero: "1002", status: "recebido", cliente_nome: "Ana Souza", total: 58, created_at: "2026-12-18T19:10:00Z" };

function Caminho() {
  const { pathname } = useLocation();
  return <span data-testid="caminho">{pathname}</span>;
}

/** O quadro de pedidos (aba Pedidos ou módulo do celular), resumido. */
function QuadroDePedidos() {
  usePainelDePedidosAberto();
  const { pedidos } = usePedidosDelivery();
  return <ul data-testid="quadro">{pedidos.map((p) => <li key={p.id}>{p.numero}</li>)}</ul>;
}

/** O Palm, resumido: mostra o pedido que a central mandou abrir. */
function Palm() {
  const foco = useCentralPedidosDelivery()?.foco;
  return <div data-testid="palm">{foco ? `Abrir pedido ${foco.id}` : "Palm"}</div>;
}

async function montar(caminho = "/app/pdv") {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[caminho]}>
        <ProvedorPedidosDelivery>
          <Routes>
            <Route path="/app/pdv" element={<div>Frente de Caixa</div>} />
            <Route path="/app/delivery" element={<QuadroDePedidos />} />
            <Route path="/palm" element={<Palm />} />
          </Routes>
          <Caminho />
        </ProvedorPedidosDelivery>
      </MemoryRouter>,
    );
  });
  await assentar();
}

/** Pedido novo do cliente: o espelho entra em `pending` e a lista é relida. */
async function chegaPedidoPeloEspelho(lista) {
  dados.listarPedidosDelivery.mockResolvedValue({ data: lista, error: null });
  await act(async () => {
    supa().emitRealtime(`delivery-pending-espelho:${TENANT_DE_TESTE}`, { eventType: "INSERT", new: { id: "dlv_x", created_by: "delivery" } });
  });
  await assentar();
}

const comAcesso = (extra = {}) =>
  setAppMock({
    currentUser: { id: 1, name: "Dono", username: "dono", role: "admin", permissions: { produtos: true } },
    moduloHabilitado: () => true,
    ...extra,
  });

beforeEach(() => {
  retomarTempoReal(); // há alguém em uso nesta aba (o SessaoProvider é quem diz)
  supa().reset();
  vi.clearAllMocks();
  // O tempo real só abre com alguém logado (teste de intrusão de 18/12/2026),
  // e o canal leva o estabelecimento do token no nome.
  supa().auth.getSession.mockResolvedValue({ data: { session: { access_token: TOKEN_DE_TESTE } } });
  som.estado = "liberado";
  localStorage.clear();
  comAcesso();
  dados.listarPedidosDelivery.mockResolvedValue({ data: [ANTIGO], error: null });
  dados.haPedidoNovoDesde.mockResolvedValue({ novo: false, error: null });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("aviso de pedido novo em qualquer tela", () => {
  it("na Frente de Caixa: a primeira carga não toca; o pedido que chega toca uma vez e aparece por cima", async () => {
    await montar("/app/pdv");
    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
    expect(som.alertarPedidosNovos).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();

    await chegaPedidoPeloEspelho([NOVO, ANTIGO]);

    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(1);
    expect(som.alertarPedidosNovos.mock.calls[0][0].map((p) => p.id)).toEqual(["p2"]);
    const aviso = screen.getByRole("alert");
    expect(aviso).toHaveTextContent("Novo pedido de delivery");
    expect(aviso.textContent.replace(/\u00a0/g, " ")).toContain("Pedido 1002, Ana Souza, R$ 58,00");
  });

  it("tocar no aviso leva ao quadro de pedidos, e o aviso sai da frente", async () => {
    await montar("/app/pdv");
    await chegaPedidoPeloEspelho([NOVO, ANTIGO]);

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Ver pedido/ })); });
    await assentar();

    expect(screen.getByTestId("caminho")).toHaveTextContent("/app/delivery");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTestId("quadro")).toHaveTextContent("1002");
  });

  it("no Palm, tocar no aviso não leva para a tela do computador: o pedido fica marcado para o Palm abrir", async () => {
    await montar("/palm");
    await chegaPedidoPeloEspelho([NOVO, ANTIGO]);

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Ver pedido/ })); });
    await assentar();

    expect(screen.getByTestId("caminho")).toHaveTextContent(/^\/palm$/);
    expect(screen.getByTestId("palm")).toHaveTextContent("Abrir pedido p2");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("com o quadro de pedidos aberto, o som toca uma vez só e o aviso por cima não repete o pedido", async () => {
    await montar("/app/delivery");
    // O quadro usa a lista da central: uma leitura só, não duas, e sem o
    // histórico inteiro (só os encerrados recentes).
    expect(dados.listarPedidosDelivery).toHaveBeenCalledTimes(1);
    expect(dados.listarPedidosDelivery).toHaveBeenCalledWith({ encerradosDesde: expect.any(String) });

    await chegaPedidoPeloEspelho([NOVO, ANTIGO]);

    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTestId("quadro")).toHaveTextContent("1002");
  });

  it("o aviso some sozinho quando o pedido é aceito em outro aparelho", async () => {
    await montar("/app/pdv");
    await chegaPedidoPeloEspelho([NOVO, ANTIGO]);
    expect(screen.getByRole("alert")).toBeInTheDocument();

    await act(async () => {
      supa().emitRealtime(`delivery-pedidos-realtime:${TENANT_DE_TESTE}`, { eventType: "UPDATE", new: { ...NOVO, status: "em_preparo" } });
    });

    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("o X tira o aviso da frente", async () => {
    await montar("/app/pdv");
    await chegaPedidoPeloEspelho([NOVO, ANTIGO]);
    fireEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("som bloqueado pelo navegador e preferência", () => {
  it("som bloqueado: aparece 'Ativar som dos pedidos', e o toque libera", async () => {
    som.estado = "bloqueado";
    await montar("/app/pdv");

    const botao = screen.getByRole("button", { name: /Ativar som dos pedidos/ });
    await act(async () => { fireEvent.click(botao); });
    expect(som.liberarSom).toHaveBeenCalled();

    // O navegador liberou: o botão sai.
    await act(async () => { som.ouvinte("liberado"); });
    expect(screen.queryByRole("button", { name: /Ativar som dos pedidos/ })).toBeNull();
  });

  it("avisos desligados neste aparelho (valendo depois de recarregar): sem som, sem pedir clique, mas o pedido aparece", async () => {
    localStorage.setItem("kora.delivery.avisos", "0");
    som.estado = "bloqueado";
    await montar("/app/pdv");
    expect(screen.queryByRole("button", { name: /Ativar som dos pedidos/ })).toBeNull();

    await chegaPedidoPeloEspelho([NOVO, ANTIGO]);

    expect(som.alertarPedidosNovos).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Novo pedido de delivery");
  });
});

describe("pedido que chega com o tempo real caído", () => {
  it("quando o tempo real volta, relê a lista e avisa o que chegou no meio", async () => {
    await montar("/app/pdv");
    dados.listarPedidosDelivery.mockResolvedValue({ data: [NOVO, ANTIGO], error: null });

    await act(async () => { window.dispatchEvent(new Event("kora:tempo-real-voltou")); });
    await assentar();

    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Pedido 1002");
  });

  it("leitura de segurança a cada minuto: pergunta só pelo que é mais novo e relê quando há", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T20:00:00Z"));
    await montar("/app/pdv");
    expect(dados.listarPedidosDelivery).toHaveBeenCalledTimes(1);

    // Minuto sem novidade: não relê a lista inteira.
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(dados.haPedidoNovoDesde).toHaveBeenLastCalledWith(ANTIGO.created_at);
    expect(dados.listarPedidosDelivery).toHaveBeenCalledTimes(1);

    // Chegou um pedido e o tempo real não avisou.
    dados.haPedidoNovoDesde.mockResolvedValue({ novo: true, error: null });
    dados.listarPedidosDelivery.mockResolvedValue({ data: [NOVO, ANTIGO], error: null });
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });

    expect(dados.listarPedidosDelivery).toHaveBeenCalledTimes(2);
    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Pedido 1002");
  });

  it("lista vazia (loja antes de abrir): pergunta a partir das últimas 24 horas e não relê à toa", async () => {
    // Antes, com a lista vazia a pergunta ia sem data, o entregue de dois
    // dias atrás respondia que sim, e a lista inteira era relida a cada minuto.
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T09:00:00Z"));
    dados.listarPedidosDelivery.mockResolvedValue({ data: [], error: null });
    await montar("/app/pdv");

    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(dados.haPedidoNovoDesde).toHaveBeenLastCalledWith("2026-12-17T09:01:00.000Z");
    expect(dados.listarPedidosDelivery).toHaveBeenCalledTimes(1);
  });

  it("primeira carga com falha não vira base: a carga boa seguinte não toca pelos pedidos que já existiam", async () => {
    dados.listarPedidosDelivery.mockResolvedValue({ data: [], error: { message: "Failed to fetch" } });
    await montar("/app/pdv");

    dados.listarPedidosDelivery.mockResolvedValue({ data: [ANTIGO], error: null });
    await act(async () => { window.dispatchEvent(new Event("kora:tempo-real-voltou")); });
    await assentar();
    expect(som.alertarPedidosNovos).not.toHaveBeenCalled();

    await chegaPedidoPeloEspelho([NOVO, ANTIGO]);
    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(1);
  });
});

describe("só para quem tem acesso ao delivery", () => {
  it("sem a permissão: não lê pedidos, não avisa, e a tela segue normal", async () => {
    comAcesso({ currentUser: { id: 2, name: "Garçom", username: "g", role: "garcom", permissions: { produtos: false } } });
    await montar("/app/pdv");
    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
    expect(dados.listarPedidosDelivery).not.toHaveBeenCalled();
  });

  it("plano sem o módulo Delivery: idem", async () => {
    comAcesso({ moduloHabilitado: (m) => m !== "delivery" });
    await montar("/app/pdv");
    expect(dados.listarPedidosDelivery).not.toHaveBeenCalled();
  });

  // Rodada 291 (QA de 24/12/2026, g4): a central ligava só com a permissão de
  // produtos, e o caixa, que o banco deixa confirmar a entrega, nunca ouvia o
  // pedido novo. A regra agora é a do banco: o cargo que lê o pedido.
  it("o caixa, sem a permissão de produtos, ouve o pedido novo na Frente de Caixa", async () => {
    comAcesso({ currentUser: { id: 3, name: "Caixa", username: "cx", role: "caixa", permissions: { pdv: true, produtos: false } } });
    await montar("/app/pdv");
    expect(dados.listarPedidosDelivery).toHaveBeenCalled();

    await chegaPedidoPeloEspelho([NOVO, ANTIGO]);
    expect(screen.getByRole("alert")).toHaveTextContent("Novo pedido de delivery");
  });

  it("garçom com a permissão de produtos não liga a central: o banco não deixa ele ler o pedido", async () => {
    comAcesso({ currentUser: { id: 4, name: "Garçom", username: "g2", role: "garcom", permissions: { produtos: true } } });
    await montar("/app/pdv");
    expect(dados.listarPedidosDelivery).not.toHaveBeenCalled();
  });
});
