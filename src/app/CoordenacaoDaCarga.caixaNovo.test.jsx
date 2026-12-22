// @vitest-environment jsdom
//
// Ajuste da revisão da rodada 234. A contratação não grava a chave `caixa_aberto`:
// o banco lê isso como caixa fechado, e o app nascia com ele aberto. O dono novo
// via o selo Aberto e o botão Fechar Caixa no menu, e o cargo caixa e o celular
// entravam direto na tela de vender. Aqui o app é o de verdade, com os provedores,
// as rotas e as telas; de mentira, só o Supabase.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, act, screen, fireEvent, within } from "@testing-library/react";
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
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn() }));
vi.mock("@/components/shared/JarvasPanel", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", async () => ({
  ...(await vi.importActual("@/features/tenant/dados/tenant")), buscarBootstrapTenant: mockBootstrapTenant,
}));

import { AppProvider, useCaixa, useSessao } from "@/context/AppContext";
import { rotasEstabelecimento } from "./rotas/estabelecimento";
import MODULOS from "@/constants/modulos";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";

// Largura da tela: é por ela que o app sabe que está num celular.
const COMPUTADOR = 1280;
const CELULAR = 390;
const CELULAR_DEITADO = 844;

const ABERTO_ONTEM = "2026-12-21T12:00:00.000Z";
const VENDA_RECENTE = { id: "v1", total: 10, at: new Date().toISOString() };

let banco; // tabela -> linhas, ou um Error para a leitura falhar
let tenantId;
let tokenDaVez;
let n = 0;

/** Quem entra no sistema: o cadastro em `users` e o token que o banco lê. */
function entrarComo(cargo) {
  tokenDaVez = tokenDe({ tenantId, cargo, authId: "AUTH1" });
  guardarTokenDeTeste(tokenDaVez);
  banco.users = [{ id: 7, name: "Bia Teste", username: "bia", role: cargo, auth_id: "AUTH1", active: true, permissions: null }];
  mockSupabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: tokenDaVez, user: { id: "AUTH1" } } } });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.innerWidth = COMPUTADOR;
  tenantId = `t-novo-${++n}`;
  banco = { config: [], vendas: [] };
  mockSupabase.from.mockImplementation((tabela) => {
    let um = false;
    const b = {};
    for (const m of ["select", "eq", "neq", "is", "order", "limit", "gt", "gte", "lt", "lte", "not", "or", "range", "in", "insert", "update", "delete", "upsert"]) b[m] = vi.fn(() => b);
    b.single = b.maybeSingle = vi.fn(() => { um = true; return b; });
    b.then = (ok, falha) => {
      const linhas = banco[tabela] ?? [];
      const r = linhas instanceof Error ? { data: null, error: { message: linhas.message } } : { data: um ? linhas[0] ?? null : linhas, error: null };
      return Promise.resolve(r).then(ok, falha);
    };
    return b;
  });
  mockSupabase.rpc.mockImplementation(async (nome) => {
    if (nome === "sincronizar_status_assinatura") return { data: "ativo", error: null };
    if (nome === "assinatura_atual_ativa") return { data: true, error: null };
    if (nome === "abrir_caixa") return { data: { aberto: true, fundo: 0, sessao_aberta_em: "2026-12-22T12:00:00.000Z" }, error: null };
    return { data: null, error: null };
  });
  mockBootstrapTenant.mockImplementation(async () => ({
    data: { id: tenantId, nome: "Casa Nova", tema: {}, planoCodigo: "avancado", modulosDisponiveis: null, addonsAtivos: [], assinatura: { status: "ativo", dataVencimento: "2030-01-01" } },
    error: null,
  }));
});

const respirar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

let app; // o que o contexto diz, para o que não tem lugar na tela
function Sonda() {
  app = { ...useCaixa(), ...useSessao() };
  return null;
}

async function abrirOSistema(endereco, largura = COMPUTADOR) {
  window.innerWidth = largura;
  window.history.replaceState(null, "", endereco); // o endereço do navegador, que o roteador de teste não mexe
  const rotas = createMemoryRouter(rotasEstabelecimento, { initialEntries: [endereco] });
  await act(async () => { render(<AppProvider><Sonda /><RouterProvider router={rotas} /></AppProvider>); });
  await respirar();
  await respirar();
}
const menu = () => within(screen.getByRole("complementary"));
const tocar = (botao) => act(async () => { fireEvent.click(botao); });

describe("Estabelecimento novo, sem a chave do caixa e sem venda: o caixa está fechado", () => {
  it("menu do administrador: selo Fechado e o botão Abrir Caixa, nunca Fechar Caixa", async () => {
    entrarComo("admin");
    await abrirOSistema("/app/pdv");
    expect(menu().getByText("Fechado")).toBeInTheDocument();
    expect(menu().getByRole("button", { name: "Abrir Caixa" })).toBeInTheDocument();
    expect(menu().queryByRole("button", { name: "Fechar Caixa" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Primeiros passos" })).toBeInTheDocument();
  });

  it("cargo caixa: vê Caixa fechado e, ao abrir pelo menu, a tela de vender aparece", async () => {
    entrarComo("caixa");
    await abrirOSistema("/app/pdv");
    expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
    expect(screen.queryByLabelText("Buscar comanda pelo número")).toBeNull();

    await tocar(menu().getByRole("button", { name: "Abrir Caixa" }));
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "0" } });
    await tocar(screen.getByRole("button", { name: "✓ Abrir Caixa" }));
    expect(mockSupabase.rpc).toHaveBeenCalledWith("abrir_caixa", { p_fundo: 0 });
    expect(screen.queryByText("Caixa fechado")).toBeNull();
    expect(screen.getByLabelText("Buscar comanda pelo número")).toBeInTheDocument();
    expect(menu().getByText("Aberto")).toBeInTheDocument();
    expect(menu().getByRole("button", { name: "Fechar Caixa" })).toBeInTheDocument();
  });

  it("celular do cargo caixa: vê Caixa fechado em vez da tela de pedidos", async () => {
    entrarComo("caixa");
    await abrirOSistema("/palm", CELULAR);
    expect(screen.getByRole("heading", { name: "Caixa fechado" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Comandas" })).toBeNull();
  });
});

// O aviso Caixa fechado do celular toma a tela toda, sem Sair, sem menu e sem
// caminho para abrir o caixa. O login em tela pequena leva a gerência direto para
// lá: o dono que contratou e entrou pelo celular não conseguiria fazer nada.
describe("Celular da gerência no estabelecimento novo: ninguém fica preso", () => {
  const abaDoCelular = (nome) => screen.getByRole("tab", { name: nome });

  it.each([
    ["admin", "em pé", CELULAR], ["gerente", "em pé", CELULAR],
    ["admin", "deitado", CELULAR_DEITADO],
  ])("cargo %s, celular %s: tem as abas de sempre e consegue sair", async (cargo, _posicao, largura) => {
    entrarComo(cargo);
    await abrirOSistema("/palm", largura);
    expect(screen.queryByRole("heading", { name: "Caixa fechado" })).toBeNull();
    for (const aba of ["Pedido", "Comandas", "Painel", "Mais"]) expect(abaDoCelular(aba)).toBeInTheDocument();

    await tocar(screen.getByRole("button", { name: "Sair" }));
    await respirar();
    expect(mockSupabase.auth.signOut).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Entrar" })).toBeInTheDocument();
  });

  it.each([["vazio", false], ["já começado", true]])("administrador, com o cardápio %s, chega ao Abrir caixa só tocando na tela, abre, e a tela de vender aparece", async (_cardapio, temProduto) => {
    const daCasa = await mockBootstrapTenant();
    mockBootstrapTenant.mockResolvedValue({ ...daCasa, data: { ...daCasa.data, modulosDisponiveis: Object.values(MODULOS) } });
    if (temProduto) banco.products = [{ id: "p1", name: "Café", price: 5, category: "Bebidas", active: true, tenant_id: tenantId }];
    entrarComo("admin");
    await abrirOSistema("/palm", CELULAR);
    await tocar(abaDoCelular("Mais"));
    await tocar(screen.getByRole("button", { name: "Configurações" }));
    await tocar(await screen.findByRole("button", { name: /^Usuários/ }));
    await respirar();
    await tocar(screen.getByRole("button", { name: "Abrir menu" }));
    await tocar(menu().getByRole("link", { name: "Frente de Caixa" }));
    await respirar();
    expect(screen.getByRole("heading", { name: "Primeiros passos" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Buscar comanda pelo número")).toBeNull();

    // No passo do cardápio o quadro ainda não oferece o caixa; recolhido, oferece.
    if (!temProduto) await tocar(screen.getByRole("button", { name: /Recolher/ }));
    await tocar(screen.getByRole("button", { name: "Abrir caixa" }));
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "0" } });
    await tocar(screen.getByRole("button", { name: "✓ Abrir Caixa" }));
    expect(mockSupabase.rpc).toHaveBeenCalledWith("abrir_caixa", { p_fundo: 0 });
    expect(screen.getByLabelText("Buscar comanda pelo número")).toBeInTheDocument();
  });

  it("login na mesma aba em que outro estabelecimento fechou o caixa: o fechado do anterior não prende o dono novo", async () => {
    banco.config = [{ key: "caixa_aberto", value: false }];
    entrarComo("admin");
    await abrirOSistema("/app/pdv", CELULAR);
    expect(app.caixaAberto).toBe(false);
    await act(async () => { await app.logout(); });

    tenantId = `t-novo-${++n}`;
    banco.config = [];
    mockSupabase.auth.signInWithPassword.mockImplementation(async () => {
      entrarComo("admin");
      return { data: { user: { id: "AUTH1" }, session: { access_token: tokenDaVez } }, error: null };
    });
    await act(async () => { await app.login("bia", "SenhaCerta#123"); });
    await respirar();
    await respirar();
    expect(screen.queryByRole("heading", { name: "Caixa fechado" })).toBeNull();
    expect(screen.getByRole("button", { name: "Sair" })).toBeInTheDocument();
    expect(abaDoCelular("Mais")).toBeInTheDocument();
  });
});

describe("Quem já trabalha sem nunca ter aberto o caixa não muda em nada", () => {
  it.each(["admin", "caixa"])("cargo %s, com venda nos 90 dias: continua na tela de vender, com o menu de antes", async (cargo) => {
    banco.vendas = [VENDA_RECENTE];
    entrarComo(cargo);
    await abrirOSistema("/app/pdv");
    expect(screen.getByLabelText("Buscar comanda pelo número")).toBeInTheDocument();
    expect(screen.queryByText("Caixa fechado")).toBeNull();
    expect(menu().getByText("Aberto")).toBeInTheDocument();
    expect(menu().getByRole("button", { name: "Fechar Caixa" })).toBeInTheDocument();
  });

  it("celular, com venda nos 90 dias: continua na tela de pedidos", async () => {
    banco.vendas = [VENDA_RECENTE];
    entrarComo("caixa");
    await abrirOSistema("/palm", CELULAR);
    expect(screen.queryByText("Caixa fechado")).toBeNull();
    expect(screen.getByRole("tab", { name: "Comandas" })).toBeInTheDocument();
  });

  it("a leitura das vendas falhou: não dá para dizer que é novo, e nada muda", async () => {
    banco.vendas = new Error("sem resposta");
    entrarComo("caixa");
    await abrirOSistema("/app/pdv");
    expect(screen.queryByText("Caixa fechado")).toBeNull();
    expect(menu().getByText("Aberto")).toBeInTheDocument();
  });

  // Sessão vencida que não renovou: as leituras vão como visitante e voltam vazias,
  // sem erro. O mesmo valeria para quem já vende e tem a chave gravada.
  it("o banco não reconheceu o estabelecimento da sessão: tudo vazio não diz que é novo", async () => {
    mockBootstrapTenant.mockResolvedValue({ data: null, error: null });
    entrarComo("caixa");
    await abrirOSistema("/app/pdv");
    expect(app.caixaAberto).toBe(true);
    expect(screen.queryByText("Caixa fechado")).toBeNull();
  });

  // O banco não mostra vendas ao garçom: a lista dele vem sempre vazia, sem erro.
  // Num restaurante que já vende sem a chave, isso trancaria o celular do salão.
  it("celular do garçom: a lista vazia dele não diz que o estabelecimento é novo", async () => {
    entrarComo("garcom");
    await abrirOSistema("/palm", CELULAR);
    expect(screen.queryByText("Caixa fechado")).toBeNull();
    expect(screen.getByRole("tab", { name: "Comandas" })).toBeInTheDocument();
  });
});

describe("Com a chave gravada, vale o que o banco diz", () => {
  it.each([[true, "Aberto"], [false, "Fechado"]])("caixa_aberto %s, sem venda nenhuma: menu diz %s", async (value, selo) => {
    banco.config = [{ key: "caixa_aberto", value }, { key: "sessao_aberta_em", value: ABERTO_ONTEM }];
    entrarComo("admin");
    await abrirOSistema("/app/pdv");
    expect(menu().getByText(selo)).toBeInTheDocument();
    expect(app.sessaoAbertaEm).toBe(ABERTO_ONTEM);
  });
});

describe("Outro login na mesma aba", () => {
  it.each([["sem venda", []], ["com venda", [VENDA_RECENTE]]])("estabelecimento sem a chave, %s: a sessão do caixa do anterior não fica", async (_nome, vendas) => {
    banco.config = [{ key: "caixa_aberto", value: true }, { key: "sessao_aberta_em", value: ABERTO_ONTEM }];
    entrarComo("admin");
    await abrirOSistema("/app/pdv");
    expect(app.sessaoAbertaEm).toBe(ABERTO_ONTEM);
    await act(async () => { await app.logout(); });

    tenantId = `t-novo-${++n}`;
    banco.config = [];
    banco.vendas = vendas;
    mockSupabase.auth.signInWithPassword.mockImplementation(async () => {
      entrarComo("admin");
      return { data: { user: { id: "AUTH1" }, session: { access_token: tokenDaVez } }, error: null };
    });
    let resposta;
    await act(async () => { resposta = await app.login("bia", "SenhaCerta#123"); });
    await respirar();
    expect(resposta).toEqual({ ok: true });
    expect(app.sessaoAbertaEm).toBeNull();
    expect(app.caixaAberto).toBe(vendas.length > 0);
  });
});
