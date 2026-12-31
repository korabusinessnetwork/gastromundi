// @vitest-environment jsdom
//
// Rodada 347, decisão do dono de 2026-12-30: "Os Manuais abrem também no aviso Caixa fechado?", "Sim". O aviso toma a tela
// inteira do celular, abas incluídas, e antes só dava para abrir o caixa, verificar de novo ou sair. O app é o de verdade
// (provedores, rotas e o Palm); de mentira, só o Supabase.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, screen, fireEvent, within, cleanup } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";

const { mockSupabase, mockBootstrapTenant } = vi.hoisted(() => ({
  mockBootstrapTenant: vi.fn(),
  mockSupabase: {
    from: vi.fn(),
    rpc: vi.fn(),
    channel: vi.fn(() => { const ch = { on: vi.fn(() => ch), subscribe: vi.fn(() => ch) }; return ch; }),
    removeChannel: vi.fn(),
    auth: {
      getSession: vi.fn(),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(() => Promise.resolve({ error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}));

vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn(), resumoErro: () => "" }));
vi.mock("@/components/shared/JarvasPanel", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", async () => ({
  ...(await vi.importActual("@/features/tenant/dados/tenant")), buscarBootstrapTenant: mockBootstrapTenant,
}));

import { AppProvider } from "@/context/AppContext";
import { rotasEstabelecimento } from "@/app/rotas/estabelecimento";
import { EVENTO_TEMPO_REAL_VOLTOU } from "@/lib/dados/tempoReal";
import { filaOffline } from "@/lib/offline/filaApp";
import MODULOS from "@/constants/modulos";
import { MANUAIS_DO_SISTEMA } from "@/features/manuais/regras/manuaisDoSistema";
import { manuaisDaPessoa } from "@/features/manuais/regras/cargosDoManual";
import { getPermissions } from "@/constants/roles";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";

const HOJE = "2026-12-30T12:00:00.000Z";
let banco;
let tenantId;
let n = 0;
const larguraDeAntes = window.innerWidth;

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  tenantId = `t-caixa-fechado-${++n}`;
  banco = {
    config: [{ key: "caixa_aberto", value: false }],
    vendas: [{ id: "v1", total: 10, at: HOJE }],
    products: [{ id: 101, name: "Pizza da casa", price: 45.9, category: "Pizzas", active: true }],
  };
  mockSupabase.from.mockImplementation((tabela) => {
    let um = false;
    const b = {};
    for (const m of ["select", "eq", "neq", "is", "order", "limit", "gt", "gte", "lt", "lte", "not", "or", "range", "in", "insert", "update", "delete", "upsert"]) b[m] = vi.fn(() => b);
    b.single = b.maybeSingle = vi.fn(() => { um = true; return b; });
    b.then = (ok, falha) => Promise.resolve({ data: um ? (banco[tabela] ?? [])[0] ?? null : banco[tabela] ?? [], error: null }).then(ok, falha);
    return b;
  });
  mockSupabase.rpc.mockImplementation(async (nome) => ({
    data: { sincronizar_status_assinatura: "ativo", assinatura_atual_ativa: true }[nome] ?? null, error: null,
  }));
  mockBootstrapTenant.mockImplementation(async () => ({
    data: { id: tenantId, nome: "Casa Nova", tema: {}, planoCodigo: "avancado", modulosDisponiveis: Object.values(MODULOS), addonsAtivos: [], assinatura: { status: "ativo", dataVencimento: "2030-01-01" } },
    error: null,
  }));
});
afterEach(() => { window.innerWidth = larguraDeAntes; });

const respirar = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const clicar = async (el) => { await act(async () => { fireEvent.click(el); }); await respirar(); };
const botao = (nome) => screen.getByRole("button", { name: nome });
const titulos = () => screen.queryAllByRole("article").map((a) => within(a).getByRole("button").textContent);
const aviso = () => screen.queryByRole("heading", { name: "Caixa fechado" });

async function abrirOCelular(cargo) {
  const token = tokenDe({ tenantId, cargo, authId: "AUTH1" });
  guardarTokenDeTeste(token);
  banco.users = [{ id: 7, name: "Bia Teste", username: "bia", role: cargo, auth_id: "AUTH1", active: true, permissions: null }];
  mockSupabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: token, user: { id: "AUTH1" } } } });
  window.innerWidth = 360;
  window.history.replaceState(null, "", "/palm");
  const rotas = createMemoryRouter(rotasEstabelecimento, { initialEntries: ["/palm"] });
  await act(async () => { render(<AppProvider><RouterProvider router={rotas} /></AppProvider>); });
  await respirar();
  return { rota: () => rotas.state.location.pathname, voltar: async () => { await act(async () => { await rotas.navigate(-1); }); await respirar(); } };
}
async function abrirOsManuais(cargo) {
  const tela = await abrirOCelular(cargo);
  expect(aviso()).toBeInTheDocument();
  await clicar(botao("Manuais"));
  await screen.findByRole("heading", { level: 1, name: "Manuais" });
  return tela;
}
/** Outro aparelho abre o caixa. Este relê quando a pessoa volta para o app, ou quando o tempo real volta. */
async function oCaixaAbre() {
  banco.config = [{ key: "caixa_aberto", value: true }, { key: "sessao_aberta_em", value: HOJE }];
  await act(async () => { window.dispatchEvent(new Event(EVENTO_TEMPO_REAL_VOLTOU)); });
  await respirar();
}

describe("os Manuais no aviso Caixa fechado do celular", () => {
  it.each(["garcom", "caixa", "gerente", "admin"])("o %s abre os do cargo dele, os mesmos da aba Mais, e Voltar leva ao aviso", async (cargo) => {
    const tela = await abrirOsManuais(cargo);
    expect(aviso()).toBeNull();
    expect(tela.rota()).toBe("/palm");
    const dele = manuaisDaPessoa(MANUAIS_DO_SISTEMA, { role: cargo, permissions: getPermissions(cargo) }).map((a) => a.titulo.replace(/[“”]/g, ""));
    expect(titulos().map((t) => t.replace(/[“”]/g, "")).sort()).toEqual(dele.sort());
    await clicar(botao("Voltar"));
    expect(aviso()).toBeInTheDocument();
    expect(botao("Sair")).toBeInTheDocument();
  });

  // A seta do alto some quando a pessoa desce no artigo, e aqui não há abas embaixo: a saída fica fixa no lugar delas.
  it("sem as abas, que o caixa fechado cobre, a saída fica embaixo também dentro do artigo", async () => {
    await abrirOsManuais("garcom");
    expect(screen.queryAllByRole("tab")).toEqual([]);
    await clicar(botao("Lançar um pedido pelo celular"));
    expect(screen.queryAllByRole("tab")).toEqual([]);
    await clicar(botao("Fechar os manuais"));
    expect(aviso()).toBeInTheDocument();
  });

  it("o caixa que abre em outro aparelho não tira a pessoa do manual; Voltar mostra a tela normal", async () => {
    await abrirOsManuais("garcom");
    await clicar(botao("Lançar um pedido pelo celular"));
    await oCaixaAbre();
    expect(screen.getByRole("heading", { level: 1, name: "Lançar um pedido pelo celular" })).toBeInTheDocument();
    // A saída conta que ele abriu: quem espera para atender está lendo.
    await clicar(botao("O caixa abriu. Fechar os manuais"));
    expect(aviso()).toBeNull();
    expect(screen.getByRole("tab", { name: "Pedido" })).toHaveAttribute("aria-selected", "true");
    // Lido uma vez: o caixa que fecha de novo mostra o aviso, e não o manual.
    expect(screen.queryByRole("heading", { level: 1, name: "Manuais" })).toBeNull();
  });

  // O aviso some sozinho em segundos: dito com o manual na frente, ninguém leria.
  it("o aviso do pedido guardado que voltou espera a pessoa sair do manual", async () => {
    banco.config = [{ key: "caixa_aberto", value: true }, { key: "sessao_aberta_em", value: HOJE }];
    await abrirOCelular("garcom");
    await clicar(botao(/Pizza da casa/));
    cleanup();
    banco.config = [{ key: "caixa_aberto", value: false }];
    await abrirOsManuais("garcom");
    await oCaixaAbre();
    const VOLTOU = /O pedido que você estava montando voltou/;
    expect(screen.queryByText(VOLTOU)).toBeNull();
    await clicar(botao("O caixa abriu. Fechar os manuais"));
    expect(screen.getByText(VOLTOU)).toBeInTheDocument();
  });

  const ESPERA = (tela) => `A tela ${tela} do celular abre quando o caixa abrir.`;

  it("o fim do artigo: a tela do celular espera o caixa, sem botão que não funciona, e ganha o botão quando ele abre", async () => {
    const tela = await abrirOsManuais("garcom");
    await clicar(botao("Usar o painel de produção da cozinha"));
    expect(screen.getByText(ESPERA("Cozinha"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ir para/ })).toBeNull();
    await oCaixaAbre();
    expect(screen.queryByText(ESPERA("Cozinha"))).toBeNull();
    await clicar(botao("Ir para Cozinha"));
    expect(await screen.findByRole("heading", { level: 1, name: "Cozinha" })).toBeInTheDocument();
    expect(tela.rota()).toBe("/palm");
    await clicar(botao("Voltar"));
    expect(screen.getByRole("heading", { level: 1, name: "Módulos" })).toBeInTheDocument();
  });

  // Quem lê "Abrir o caixa" com o caixa fechado precisa justamente dela, e a rota do computador o aviso não cobre.
  it("a tela do computador abre mesmo com o caixa fechado, e voltar no navegador leva ao aviso", async () => {
    const tela = await abrirOsManuais("caixa");
    await clicar(botao("Abrir o caixa"));
    expect(screen.getByText("Este passo a passo é feito na tela do computador.")).toBeInTheDocument();
    await clicar(botao("Ir para Frente de Caixa"));
    expect(tela.rota()).toBe("/app/pdv");
    expect(screen.queryByRole("heading", { level: 1, name: "Manuais" })).toBeNull();
    await tela.voltar();
    expect(tela.rota()).toBe("/palm");
    expect(aviso()).toBeInTheDocument();
    expect(botao("Sair")).toBeInTheDocument();
  });

  it.each([
    ["gerente", "Lançar uma conta a pagar ou a receber", "Ir para Financeiro", "/app/financeiro"],
    ["admin", "Criar um usuário para um funcionário", "Ir para Configurações", "/app/configuracoes"],
  ])("o %s, em “%s”: a tela do computador não pede o caixa aberto", async (cargo, titulo, ir, rota) => {
    const tela = await abrirOsManuais(cargo);
    await clicar(botao(titulo));
    await clicar(botao(ir));
    expect(tela.rota()).toBe(rota);
    expect(aviso()).toBeNull();
  });
});
