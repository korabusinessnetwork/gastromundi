// @vitest-environment jsdom
//
// Rodada 335 (TD094): o aviso só dos agendados (AvisoDeAgendados) saiu. Ele era
// para quem começa o pedido agendado e não lê os pedidos do Delivery, e com a regra
// única do delivery (regras/acessoAoDelivery.js, rodada 291) esse cargo não existe:
// quem começa o agendado (CARGOS_QUE_COMECAM) é quem lê os pedidos
// (CARGOS_DOS_PEDIDOS), e ouve a hora de começar pela central, no aviso de pedido
// novo, com a faixa no X. Este teste confere, cargo a cargo e pelo provedor de
// verdade, que ninguém perdeu o aviso do agendado com a saída dele.
//
// As permissões daqui são as padrão de cada cargo, e não uma inventada no teste.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, act, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from "react-router-dom";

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
const som = vi.hoisted(() => ({ estado: "liberado", alertarPedidosNovos: vi.fn(() => ({ tocou: true })), liberarSom: vi.fn(async () => "liberado") }));
vi.mock("@/features/delivery/regras/deliveryAlertas", async (original) => ({
  ...(await original()),
  alertarPedidosNovos: som.alertarPedidosNovos,
  liberarSom: som.liberarSom,
  assinarEstadoDoSom: (fn) => { fn(som.estado); return () => {}; },
  notificacoesSuportadas: () => false,
}));

import { ROLES, getPermissions } from "@/constants/roles";
import MODULOS from "@/constants/modulos";
import { setAppMock } from "@/test/mockApp";
import { TENANT_DE_TESTE, tokenDe } from "@/test/sessaoDeTeste";
import { retomarTempoReal } from "@/lib/dados/tempoReal";
import { useCentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import { CARGOS_QUE_COMECAM, podeComecarAgendado } from "@/features/delivery/regras/agendamento";
import { acessoAoDelivery } from "@/features/delivery/regras/acessoAoDelivery";
import ProvedorPedidosDelivery from "./ProvedorPedidosDelivery";

const supa = () => mockSupabase.atual;
const AGORA = new Date("2027-04-21T13:00:00Z"); // 10:00 em São Paulo
// O agendado cuja hora de começar já passou: a central avisa na hora.
const ATRASADO = {
  id: 1, numero: "270421-001", status: "agendado", cliente_nome: "Ana", cliente_telefone: "51987650180", total: 40, tipo_entrega: "entrega",
  created_at: "2027-04-20T23:00:00Z", comecar_em: "2027-04-21T12:30:00Z", agendado_para: "2027-04-21T13:00:00Z",
};

const banco = (pedidos) => supa().setTableResult("delivery_pedidos", { data: pedidos, error: null });
const leituras = () => supa().calls.filter((c) => c.table === "delivery_pedidos" && c.method === "select").length;
const passar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const tocar = (elemento) => act(async () => { fireEvent.click(elemento); });
const pessoa = (role, extra = {}) => ({ id: 2, name: "Caio", username: "caio", role, permissions: { ...getPermissions(role), ...extra } });
// A sessão do navegador é a mesma que a tela mostra: estabelecimento e cargo no token.
const sessao = (token) => supa().auth.getSession.mockResolvedValue({ data: { session: token ? { access_token: token } : null } });
const entrar = (currentUser, moduloHabilitado = () => true) => {
  sessao(currentUser ? tokenDe({ tenantId: TENANT_DE_TESTE, cargo: currentUser.role }) : null);
  setAppMock({ currentUser, moduloHabilitado, tenant: { id: TENANT_DE_TESTE, nome: "Pizzaria Bella" } });
};

function Tela() {
  const { pathname } = useLocation();
  const ir = useNavigate();
  const central = useCentralPedidosDelivery();
  return (
    <>
      <p>Tela {pathname}, central {central ? "ligada" : "desligada"}</p>
      <input aria-label="Busca" />
      <button onClick={() => ir("/app/cozinha")}>Outra tela</button>
    </>
  );
}
async function abrir(caminho = "/app/pdv") {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[caminho]}>
        <ProvedorPedidosDelivery>
          <Routes><Route path="*" element={<Tela />} /></Routes>
        </ProvedorPedidosDelivery>
      </MemoryRouter>,
    );
  });
  await passar(0);
}

beforeEach(() => {
  retomarTempoReal();
  supa().reset();
  vi.clearAllMocks();
  localStorage.clear();
  som.estado = "liberado";
  entrar(pessoa("caixa"));
  vi.useFakeTimers({ now: AGORA });
});
afterEach(() => vi.useRealTimers());

describe("nenhum cargo perde o aviso do agendado sem o aviso só dos agendados (rodada 335, TD094)", () => {
  it("todo cargo que começa o agendado lê os pedidos do Delivery, pela regra única, com o módulo no plano", () => {
    for (const cargo of Object.keys(ROLES)) {
      const usuario = pessoa(cargo);
      // Quem começa e não lê era o único caso do aviso que saiu; não pode haver nenhum.
      expect(podeComecarAgendado(usuario) && !acessoAoDelivery(usuario, () => true).verPedidos, cargo).toBe(false);
    }
    expect(CARGOS_QUE_COMECAM.length).toBeGreaterThan(0);
    for (const cargo of CARGOS_QUE_COMECAM) expect(Object.keys(ROLES), cargo).toContain(cargo);
  });

  it.each([
    ["o caixa", () => pessoa("caixa")],
    ["o caixa a quem o dono deu a configuração do Delivery", () => pessoa("caixa", { produtos: true })],
    ["o gerente", () => pessoa("gerente")],
    ["o gerente a quem o dono tirou a configuração do Delivery", () => pessoa("gerente", { produtos: false })],
    ["o administrador", () => pessoa("admin")],
  ])("%s ouve o agendado pela central, uma vez só, com o botão que leva ao pedido", async (_nome, quem) => {
    entrar(quem());
    banco([ATRASADO]);
    await abrir();
    expect(screen.getByText(/central ligada/)).toBeInTheDocument();
    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Ver pedido/ })).toBeInTheDocument();
  });

  it.each([
    ["o garçom, que o banco não deixa começar", () => entrar(pessoa("garcom"))],
    ["o plano sem o módulo Delivery", () => entrar(pessoa("caixa"), (m) => m !== MODULOS.DELIVERY)],
    ["ninguém logado", () => entrar(null)],
  ])("%s: não lê nem avisa", async (_nome, preparar) => {
    preparar();
    banco([ATRASADO]);
    await abrir();
    expect(screen.getByText(/central desligada/)).toBeInTheDocument();
    expect(leituras()).toBe(0);
    expect(som.alertarPedidosNovos).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("quem sai leva o aviso junto, quem entra depois é avisado, e a tela de baixo não é remontada", async () => {
    banco([ATRASADO]);
    await abrir();
    fireEvent.change(screen.getByLabelText("Busca"), { target: { value: "bolo" } });
    entrar(null);
    await tocar(screen.getByText("Outra tela"));
    expect(screen.queryByRole("alert")).toBeNull();
    await passar(120_000);
    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(1);

    entrar(pessoa("gerente", { produtos: false }));
    await tocar(screen.getByText("Outra tela"));
    await passar(0);
    expect(som.alertarPedidosNovos).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText("Busca")).toHaveValue("bolo");
  });

  it("o aviso só dos agendados saiu do app: nem o arquivo, nem a montagem no provedor", () => {
    const app = join(process.cwd(), "src", "app");
    expect(existsSync(join(app, "AvisoDeAgendados.jsx"))).toBe(false);
    const provedor = readFileSync(join(app, "ProvedorPedidosDelivery.jsx"), "utf8");
    expect(provedor).not.toMatch(/AvisoDeAgendados|soOsAgendados/);
  });
});
