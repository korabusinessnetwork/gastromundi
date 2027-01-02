// @vitest-environment jsdom
//
// Reteste 3 pela tela, o aviso do agendado (rodada 298). Com a regra única do
// delivery (rodada 291), o caixa, o gerente e o administrador recebem a hora de
// começar o pedido agendado pela central, no aviso de pedido novo. O X desse aviso
// tirava o agendado da frente de vez: nem faixa, nem depois de navegar, e ele só
// voltava ao recarregar a página (shots v_n2_01 a v_n2_05, agendado 261225-004).
// A regra da main (rodada 300, item 19 de specs/agendar-pedido-com-a-loja-fechada.md)
// é outra: o X encolhe o aviso para uma faixa no alto, que empurra a tela e não
// cobre nada, um toque nela traz o aviso de volta, e ela fica até o pedido começar
// ou ser cancelado. A faixa era também a do aviso só dos agendados, que saiu na
// rodada 335 (TD094).
//
// As permissões são as padrão de cada cargo, e o provedor é o de verdade.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent, within } from "@testing-library/react";
import { useState } from "react";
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
  notificacoesSuportadas: () => false,
}));

import { getPermissions } from "@/constants/roles";
import { setAppMock } from "@/test/mockApp";
import { TENANT_DE_TESTE, TOKEN_DE_TESTE } from "@/test/sessaoDeTeste";
import { retomarTempoReal } from "@/lib/dados/tempoReal";
import { usePainelDePedidosAberto } from "@/features/delivery/hooks/centralPedidosDelivery";
import { usePedidosDelivery } from "@/features/delivery/hooks/usePedidosDelivery";
import ProvedorPedidosDelivery from "./ProvedorPedidosDelivery";

const AGORA = new Date("2027-04-21T13:00:00Z"); // 10:00 em São Paulo
const agendado = (id, comecar, para) => ({
  id, numero: `270421-00${id}`, status: "agendado", cliente_nome: "Ana", total: 40, tipo_entrega: "entrega",
  created_at: "2027-04-20T23:00:00Z", comecar_em: comecar, agendado_para: para,
});
const ATRASADO = agendado(1, "2027-04-21T12:30:00Z", "2027-04-21T13:00:00Z");
const DAQUI_A_POUCO = agendado(2, "2027-04-21T13:01:00Z", "2027-04-21T13:31:00Z");

const ler = (pedidos) => dados.listarPedidosDelivery.mockResolvedValue({ data: pedidos, error: null });
const passar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const tocar = (elemento) => act(async () => { fireEvent.click(elemento); });
const mudou = (pedido) => act(async () => {
  mockSupabase.atual.emitRealtime(`delivery-pedidos-realtime:${TENANT_DE_TESTE}`, { eventType: "UPDATE", new: pedido });
});
const pessoa = (role) => ({ id: 2, name: "Caio", username: "caio", role, permissions: getPermissions(role) });
const entrar = (currentUser) => setAppMock({ currentUser, moduloHabilitado: () => true, tenant: { id: TENANT_DE_TESTE, nome: "Pizzaria Bella" } });

const aviso = () => screen.queryByRole("alert");
const faixa = (texto = "1 pedido agendado para começar") => screen.queryByRole("button", { name: texto });
// O X do cartão só de agendados encolhe para a faixa e diz isso (ajuste da revisão do
// aviso do agendado); com um pedido de sempre no cartão, ele continua "Fechar aviso".
const deixarParaDepois = () => tocar(screen.getByRole("button", { name: "Deixar para depois" }));
const fecharAviso = () => tocar(screen.getByRole("button", { name: "Fechar aviso" }));
const botao = (nome) => screen.getByRole("button", { name: nome });

/** O quadro de pedidos (aba Pedidos do computador, módulo Delivery do celular), resumido. */
function Quadro() {
  usePainelDePedidosAberto();
  const { recarregar } = usePedidosDelivery();
  // O quadro de verdade relê a lista depois que o banco começa o pedido.
  return <button onClick={recarregar}>Começar o preparo</button>;
}

/** O computador: cada tela dentro da casca, que é a irmã depois da faixa. */
function TelaDoComputador({ nome }) {
  const ir = useNavigate();
  return (
    <div className="desktop-layout">
      <p>{nome}</p>
      {nome === "Pedidos" ? <Quadro /> : <button onClick={() => ir("/app/delivery")}>Abrir os pedidos</button>}
      <button onClick={() => ir(nome === "Clientes" ? "/app/pdv" : "/app/clientes")}>Outra tela</button>
      {nome === "Pedidos" && <button onClick={() => ir("/app/pdv")}>Sair dos pedidos</button>}
      <button>Finalizar comanda</button>
      <button onClick={() => ir("/entrar")}>Sair do sistema</button>
    </div>
  );
}

/** O celular: os módulos trocam dentro da mesma casca, sem trocar de rota. */
function Palm() {
  const [modulo, setModulo] = useState("pdv");
  const ir = useNavigate();
  return (
    <div className="mobile-page">
      <p>{modulo === "delivery" ? "Pedidos" : modulo}</p>
      {modulo === "delivery" ? <Quadro /> : <button onClick={() => setModulo("delivery")}>Abrir os pedidos</button>}
      <button onClick={() => setModulo(modulo === "clientes" ? "pdv" : "clientes")}>Outra tela</button>
      {modulo === "delivery" && <button onClick={() => setModulo("pdv")}>Sair dos pedidos</button>}
      <button>Finalizar comanda</button>
      <button onClick={() => ir("/entrar")}>Sair do sistema</button>
    </div>
  );
}

/** A entrada, depois de sair: entrar de novo volta para onde estava. */
function Entrada() {
  const ir = useNavigate();
  return <button onClick={() => ir(-1)}>Entrar de novo</button>;
}

async function abrir(caminho) {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[caminho]}>
        <ProvedorPedidosDelivery>
          <Routes>
            <Route path="/app/pdv" element={<TelaDoComputador nome="Frente de Caixa" />} />
            <Route path="/app/clientes" element={<TelaDoComputador nome="Clientes" />} />
            <Route path="/app/delivery" element={<TelaDoComputador nome="Pedidos" />} />
            <Route path="/palm" element={<Palm />} />
            <Route path="/entrar" element={<Entrada />} />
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
  dados.haPedidoNovoDesde.mockResolvedValue({ novo: false, error: null });
  vi.useFakeTimers({ now: AGORA });
});
afterEach(() => vi.useRealTimers());

describe.each([
  ["o caixa", "caixa"],
  ["o gerente", "gerente"],
])("%s recebe o agendado pela central e não o perde no X", (_quem, cargo) => {
  beforeEach(() => entrar(pessoa(cargo)));

  describe.each([
    ["no computador", "/app/pdv", ".desktop-layout"],
    ["no celular", "/palm", ".mobile-page"],
  ])("%s", (_onde, caminho, casca) => {
    it("o X encolhe o aviso para a faixa no alto, antes da tela, e um toque nela traz o aviso de volta", async () => {
      ler([ATRASADO]);
      await abrir(caminho);
      expect(aviso()).toHaveTextContent("Pedido agendado atrasado");
      expect(faixa()).toBeNull();

      await deixarParaDepois();
      expect(aviso()).toBeNull();
      expect(faixa()).toBeInTheDocument();
      // A faixa vem antes da casca, que é quem desconta a altura dela
      // (FaixaDosAgendados.css): ela empurra a tela, não cobre botão nenhum.
      expect(document.querySelector(casca).matches(`.aviso-agendados__faixa ~ ${casca}`)).toBe(true);
      expect(faixa().closest(".aviso-delivery")).toBeNull();

      await tocar(faixa());
      expect(aviso()).toHaveTextContent("Pedido agendado atrasado");
      expect(faixa()).toBeNull();
      // Trazer de volta não toca de novo.
      expect(alertarPedidosNovos).toHaveBeenCalledTimes(1);
    });

    it("a faixa fica com o tempo e ao trocar de tela, e some quando o pedido começa em outro aparelho", async () => {
      ler([ATRASADO]);
      await abrir(caminho);
      await deixarParaDepois();
      await passar(10 * 60_000);
      await tocar(botao("Outra tela"));
      expect(faixa()).toBeInTheDocument();
      await tocar(botao("Outra tela"));
      expect(faixa()).toBeInTheDocument();
      expect(aviso()).toBeNull();

      await mudou({ ...ATRASADO, status: "em_preparo", created_at: AGORA.toISOString() });
      expect(faixa()).toBeNull();
      expect(aviso()).toBeNull();
      expect(alertarPedidosNovos).toHaveBeenCalledTimes(1);
    });

    it("a faixa some quando o pedido é cancelado", async () => {
      ler([ATRASADO]);
      await abrir(caminho);
      await deixarParaDepois();
      expect(faixa()).toBeInTheDocument();

      await mudou({ ...ATRASADO, status: "cancelado" });
      expect(faixa()).toBeNull();
      expect(aviso()).toBeNull();
    });

    it("o próximo agendado que chega na hora abre o aviso de novo, abaixo da faixa, que fica", async () => {
      ler([ATRASADO, DAQUI_A_POUCO]);
      await abrir(caminho);
      await deixarParaDepois();
      expect(faixa()).toBeInTheDocument();

      await passar(90_000);
      expect(alertarPedidosNovos).toHaveBeenCalledTimes(2);
      expect(aviso()).toHaveTextContent("Hora de começar um pedido agendado");
      expect(aviso()).toHaveTextContent("Pedido 270421-002");
      // A tela não anda debaixo do dedo: a faixa continua, contando os dois, e o
      // aviso abre abaixo dela (FaixaDosAgendados.css), sem cobri-la.
      expect(faixa("2 pedidos agendados para começar")).toBeInTheDocument();
      expect(document.querySelector(".aviso-delivery").matches(".aviso-agendados__faixa ~ .aviso-delivery")).toBe(true);

      await tocar(faixa("2 pedidos agendados para começar"));
      expect(aviso()).toHaveTextContent("2 pedidos agendados para começar");
      expect(faixa("2 pedidos agendados para começar")).toBeNull();

      await deixarParaDepois();
      expect(aviso()).toBeNull();
      expect(faixa("2 pedidos agendados para começar")).toBeInTheDocument();
    });

    it("no quadro de pedidos a faixa sai, porque o pedido está ali, e volta ao sair dele sem começar", async () => {
      ler([ATRASADO]);
      await abrir(caminho);
      await deixarParaDepois();

      await tocar(botao("Abrir os pedidos"));
      expect(screen.getByText("Pedidos")).toBeInTheDocument();
      expect(faixa()).toBeNull();
      expect(aviso()).toBeNull();

      await tocar(botao("Sair dos pedidos"));
      expect(faixa()).toBeInTheDocument();
      expect(aviso()).toBeNull();
    });

    it("começar pelo quadro daqui tira a faixa de vez", async () => {
      ler([ATRASADO]);
      await abrir(caminho);
      await deixarParaDepois();
      expect(faixa()).toBeInTheDocument();
      await tocar(botao("Abrir os pedidos"));

      ler([{ ...ATRASADO, status: "em_preparo", created_at: AGORA.toISOString() }]);
      await tocar(botao("Começar o preparo"));
      await tocar(botao("Sair dos pedidos"));
      expect(faixa()).toBeNull();
      expect(aviso()).toBeNull();
    });

    it("quem sai leva a faixa junto, e quem entra depois recebe o aviso aberto", async () => {
      ler([ATRASADO]);
      await abrir(caminho);
      await deixarParaDepois();
      expect(faixa()).toBeInTheDocument();

      entrar(null);
      await tocar(botao("Sair do sistema"));
      await passar(0);
      expect(faixa()).toBeNull();
      expect(aviso()).toBeNull();

      entrar(pessoa(cargo));
      await tocar(botao("Entrar de novo"));
      await passar(0);
      expect(aviso()).toHaveTextContent("Pedido agendado atrasado");
      expect(faixa()).toBeNull();
    });
  });
});

describe("o X do pedido de sempre continua só tirando da frente", () => {
  it("o pedido novo que não é agendado não vira faixa", async () => {
    entrar(pessoa("caixa"));
    ler([]);
    await abrir("/app/pdv");
    const NOVO = { id: 9, numero: "270421-009", status: "recebido", cliente_nome: "Bia", total: 30, created_at: AGORA.toISOString() };
    ler([NOVO]);
    await act(async () => {
      mockSupabase.atual.emitRealtime(`delivery-pedidos-realtime:${TENANT_DE_TESTE}`, { eventType: "INSERT", new: NOVO });
    });
    expect(aviso()).toHaveTextContent("Novo pedido de delivery");
    await fecharAviso();
    expect(aviso()).toBeNull();
    expect(screen.queryByRole("button", { name: /agendado/ })).toBeNull();
  });
});

// Ajuste da revisão do aviso do agendado (rodada 298): o X do cartão só de agendados
// já não fecha nada, só encolhe o aviso para a faixa, e dizia "Fechar aviso". O X do
// aviso só dos agendados da main dizia "Deixar para depois" (ele saiu na rodada 335).
describe("o X do aviso diz o que faz", () => {
  const NOVO = { id: 9, numero: "270421-009", status: "recebido", cliente_nome: "Bia", total: 30, created_at: AGORA.toISOString() };
  const chegaONovo = async (pedidos) => {
    ler(pedidos);
    await act(async () => {
      mockSupabase.atual.emitRealtime(`delivery-pedidos-realtime:${TENANT_DE_TESTE}`, { eventType: "INSERT", new: NOVO });
    });
  };

  it.each([
    ["o caixa", "caixa"],
    ["o gerente", "gerente"],
    ["o administrador", "admin"],
  ])("com só agendados no cartão, o X de %s diz Deixar para depois, para quem lê e para quem passa o mouse", async (_quem, cargo) => {
    entrar(pessoa(cargo));
    ler([ATRASADO, DAQUI_A_POUCO]);
    await abrir("/app/pdv");
    const x = within(aviso()).getByRole("button", { name: "Deixar para depois" });
    expect(x).toHaveAttribute("title", "Deixar para depois");
    expect(screen.queryByRole("button", { name: "Fechar aviso" })).toBeNull();

    // Com dois agendados no cartão, o mesmo.
    await passar(90_000);
    expect(aviso()).toHaveTextContent("2 pedidos agendados para começar");
    expect(within(aviso()).getByRole("button", { name: "Deixar para depois" })).toHaveAttribute("title", "Deixar para depois");
  });

  it("com um pedido de sempre no cartão, o X diz Fechar aviso: fecha o pedido de sempre e encolhe o agendado para a faixa", async () => {
    entrar(pessoa("caixa"));
    ler([ATRASADO]);
    await abrir("/app/pdv");
    await chegaONovo([ATRASADO, NOVO]);
    expect(aviso()).toHaveTextContent("2 pedidos de delivery esperando você");
    const x = within(aviso()).getByRole("button", { name: "Fechar aviso" });
    expect(x).toHaveAttribute("title", "Fechar aviso");
    expect(screen.queryByRole("button", { name: "Deixar para depois" })).toBeNull();

    await tocar(x);
    expect(aviso()).toBeNull();
    expect(faixa()).toBeInTheDocument();
    await tocar(faixa());
    expect(aviso()).toHaveTextContent("Pedido agendado atrasado");
    expect(aviso()).not.toHaveTextContent("Bia");
    expect(within(aviso()).getByRole("button", { name: "Deixar para depois" })).toBeInTheDocument();
  });

  it("só com pedido de sempre, o X continua Fechar aviso", async () => {
    entrar(pessoa("gerente"));
    ler([]);
    await abrir("/app/pdv");
    await chegaONovo([NOVO]);
    expect(aviso()).toHaveTextContent("Novo pedido de delivery");
    expect(within(aviso()).getByRole("button", { name: "Fechar aviso" })).toHaveAttribute("title", "Fechar aviso");
    expect(screen.queryByRole("button", { name: "Deixar para depois" })).toBeNull();
  });
});
