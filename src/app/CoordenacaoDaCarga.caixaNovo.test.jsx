// @vitest-environment jsdom
//
// Ajuste da revisão da rodada 234. A contratação não grava a chave `caixa_aberto`:
// o banco lê isso como caixa fechado, e o app nascia com ele aberto. O dono novo
// via o selo Aberto e o botão Fechar Caixa no menu, e o cargo caixa e o celular
// entravam direto na tela de vender. No celular, o aviso Caixa fechado toma a tela
// inteira: aqui também se confere que ele tem saída. O app é o de verdade, com os
// provedores, as rotas e as telas; de mentira, só o Supabase.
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
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn(), resumoErro: () => "" }));
vi.mock("@/components/shared/JarvasPanel", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", async () => ({
  ...(await vi.importActual("@/features/tenant/dados/tenant")), buscarBootstrapTenant: mockBootstrapTenant,
}));

import { AppProvider, useCaixa, useSessao } from "@/context/AppContext";
import { rotasEstabelecimento } from "./rotas/estabelecimento";
import { filaOffline } from "@/lib/offline/filaApp";
import { lerSnapshot } from "@/lib/offline/snapshot";
import { getPermissions } from "@/constants/roles";
import { saveSession } from "@/utils/session";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";

// Largura da tela: é por ela que o app sabe que está num celular.
const COMPUTADOR = 1280;
const CELULAR = 390;
const CELULAR_DEITADO = 844;

const ABERTO_ONTEM = "2026-12-21T12:00:00.000Z";
const VENDA_RECENTE = { id: "v1", total: 10, at: new Date().toISOString() };

let banco; // tabela -> linhas, um Error para a leitura falhar, ou uma promessa que não responde
let tenantId;
let tokenDaVez;
let semInternet; // todas as leituras falham por rede
let n = 0;

/** Quem entra no sistema: o cadastro em `users` e o token que o banco lê. */
function entrarComo(cargo, permissions = null) {
  tokenDaVez = tokenDe({ tenantId, cargo, authId: "AUTH1" });
  guardarTokenDeTeste(tokenDaVez);
  banco.users = [{ id: 7, name: "Bia Teste", username: "bia", role: cargo, auth_id: "AUTH1", active: true, permissions }];
  mockSupabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: tokenDaVez, user: { id: "AUTH1" } } } });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.innerWidth = COMPUTADOR;
  semInternet = false;
  filaOffline.limpar();
  tenantId = `t-novo-${++n}`;
  banco = { config: [], vendas: [] };
  mockSupabase.from.mockImplementation((tabela) => {
    let um = false;
    const b = {};
    for (const m of ["select", "eq", "neq", "is", "order", "limit", "gt", "gte", "lt", "lte", "not", "or", "range", "in", "insert", "update", "delete", "upsert"]) b[m] = vi.fn(() => b);
    b.single = b.maybeSingle = vi.fn(() => { um = true; return b; });
    b.then = (ok, falha) => {
      const linhas = semInternet ? new Error("TypeError: Failed to fetch") : banco[tabela] ?? [];
      if (linhas instanceof Promise) return linhas.then(ok, falha);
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
  let tela;
  await act(async () => { tela = render(<AppProvider><Sonda /><RouterProvider router={rotas} /></AppProvider>); });
  await respirar();
  await respirar();
  return {
    ...tela,
    rota: () => rotas.state.location,
    voltar: () => act(async () => { await rotas.navigate(-1); }),
  };
}
const menu = () => within(screen.getByRole("complementary"));
const tocar = (botao) => act(async () => { fireEvent.click(botao); });
const botao = (nome) => screen.queryByRole("button", { name: nome });
const abasDoPalm = () => screen.queryAllByRole("tab");
const telaDeVender = () => screen.queryByLabelText("Buscar comanda pelo número");
const janelaAbrirCaixa = () => screen.queryByPlaceholderText("0,00");

/** O aviso de tela cheia do celular, com o que cada pessoa pode fazer nele. */
function esperarAviso({ texto, abrir }) {
  expect(screen.getByRole("heading", { name: "Caixa fechado" })).toBeInTheDocument();
  expect(screen.getByText(texto)).toBeInTheDocument();
  expect(!!botao("Abrir caixa")).toBe(abrir);
  expect(botao("Verificar de novo")).toBeInTheDocument();
  expect(botao("Sair")).toBeInTheDocument();
  expect(abasDoPalm()).toHaveLength(0);
}
/** Informa o fundo zero na janela que já está na tela e confirma. */
async function abrirComFundoZero() {
  fireEvent.change(janelaAbrirCaixa(), { target: { value: "0" } });
  await tocar(botao("✓ Abrir Caixa"));
  expect(mockSupabase.rpc).toHaveBeenCalledWith("abrir_caixa", { p_fundo: 0 });
}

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
});

// O login em tela pequena leva quem tira pedido direto para o Palm, e lá o aviso
// Caixa fechado toma a tela inteira: sem saída, quem contratou e entrou pelo
// celular não conseguiria fazer nada.
describe("Celular no estabelecimento novo: o aviso Caixa fechado diz a verdade e tem saída", () => {
  it.each([
    ["admin", "em pé", CELULAR], ["gerente", "em pé", CELULAR], ["caixa", "em pé", CELULAR],
    ["admin", "deitado", CELULAR_DEITADO],
  ])("cargo %s, celular %s: o caixa ainda não foi aberto, e dá para abrir ou sair", async (cargo, _posicao, largura) => {
    entrarComo(cargo);
    await abrirOSistema("/palm", largura);
    esperarAviso({ texto: "O caixa ainda não foi aberto.", abrir: true });

    await tocar(botao("Sair"));
    await respirar();
    expect(mockSupabase.auth.signOut).toHaveBeenCalled();
    expect(botao("Entrar")).toBeInTheDocument();
  });

  it.each(["admin", "gerente", "caixa"])("cargo %s: o Abrir caixa do aviso leva à Frente de Caixa já com a janela, e a tela de vender aparece", async (cargo) => {
    entrarComo(cargo);
    const tela = await abrirOSistema("/palm", CELULAR);
    await tocar(botao("Abrir caixa"));
    await respirar();
    expect(tela.rota().pathname).toBe("/app/pdv");
    expect(tela.rota().state).toBeNull(); // o pedido já foi atendido: recarregar não abre a janela de novo
    expect(janelaAbrirCaixa()).toBeInTheDocument();
    expect(telaDeVender()).toBeNull();

    await abrirComFundoZero();
    expect(janelaAbrirCaixa()).toBeNull();
    expect(telaDeVender()).toBeInTheDocument();

    // O voltar do celular leva ao Palm, agora com as abas de sempre.
    await tela.voltar();
    expect(tela.rota().pathname).toBe("/palm");
    expect(screen.getByRole("tab", { name: "Mais" })).toBeInTheDocument();
  });

  it("quem desiste da janela encontra os Primeiros passos, e ela não volta sozinha", async () => {
    entrarComo("admin");
    await abrirOSistema("/palm", CELULAR);
    await tocar(botao("Abrir caixa"));
    await respirar();
    await tocar(botao("Cancelar"));
    await respirar();
    expect(janelaAbrirCaixa()).toBeNull();
    expect(screen.getByRole("heading", { name: "Primeiros passos" })).toBeInTheDocument();
    expect(botao("Cadastrar produtos")).toBeInTheDocument();
  });

  it("sem a permissão da Frente de Caixa: pede ao responsável, sem prometer o botão", async () => {
    entrarComo("caixa", { pdv: false });
    await abrirOSistema("/palm", CELULAR);
    esperarAviso({ texto: "O caixa ainda não foi aberto. Peça ao responsável para abrir.", abrir: false });
  });

  it("login na mesma aba em que outro estabelecimento fechou o caixa: o dono novo lê o texto dele e tem saída", async () => {
    banco.config = [{ key: "caixa_aberto", value: false }, { key: "sessao_aberta_em", value: ABERTO_ONTEM }];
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
    esperarAviso({ texto: "O caixa ainda não foi aberto.", abrir: true });
  });

  // A conferência do guia é outra leitura, depois da abertura. Se ela falha ou
  // demora, a Frente de Caixa mostrava a tela de vender, sem botão de abrir.
  it.each([
    ["falha", () => new Error("sem resposta")],
    ["não responde", () => new Promise(() => {})],
  ])("a conferência do guia %s: a Frente de Caixa segue fechada, e dá para abrir pela tela e pelo menu", async (_nome, vendas) => {
    entrarComo("admin");
    await abrirOSistema("/palm", CELULAR);
    banco.vendas = vendas();
    await tocar(botao("Abrir caixa"));
    await respirar();
    await tocar(botao("Cancelar"));
    expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
    expect(telaDeVender()).toBeNull();
    expect(botao("Abrir caixa")).toBeInTheDocument();

    await tocar(botao("Abrir menu"));
    expect(menu().getByText("Fechado")).toBeInTheDocument();
    expect(menu().queryByRole("button", { name: "Fechar Caixa" })).toBeNull();
    await tocar(menu().getByRole("button", { name: "Abrir Caixa" }));
    await abrirComFundoZero();
    expect(telaDeVender()).toBeInTheDocument();
  });
});

// O mesmo aviso, todo dia depois do fechamento, em quem já vende.
describe("Celular com o caixa fechado de todo dia", () => {
  beforeEach(() => {
    banco.config = [{ key: "caixa_aberto", value: false }, { key: "sessao_aberta_em", value: ABERTO_ONTEM }];
    banco.vendas = [VENDA_RECENTE];
  });

  it.each(["admin", "gerente", "caixa"])("cargo %s: abre o caixa a partir do aviso", async (cargo) => {
    entrarComo(cargo);
    const tela = await abrirOSistema("/palm", CELULAR);
    esperarAviso({ texto: "Para vender, o caixa precisa estar aberto.", abrir: true });
    await tocar(botao("Abrir caixa"));
    await respirar();
    expect(tela.rota().pathname).toBe("/app/pdv");
    await abrirComFundoZero();
    expect(telaDeVender()).toBeInTheDocument();
  });

  it("quem desiste da janela ainda acha o Abrir caixa na tela, sem procurar no menu escondido", async () => {
    entrarComo("caixa");
    await abrirOSistema("/palm", CELULAR);
    await tocar(botao("Abrir caixa"));
    await respirar();
    await tocar(botao("Cancelar"));
    expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
    expect(screen.queryByText(/menu ao lado/)).toBeNull();
    await tocar(botao("Abrir caixa"));
    expect(janelaAbrirCaixa()).toBeInTheDocument();
  });

  // O garçom com a Frente de Caixa liberada na ficha dele ainda é recusado pelo
  // banco (`abrir_caixa` aceita caixa, gerente e administrador).
  it.each([["sem", null], ["com", { pdv: true }]])("garçom %s a Frente de Caixa liberada: pede ao responsável e consegue sair", async (_nome, permissoes) => {
    entrarComo("garcom", permissoes);
    await abrirOSistema("/palm", CELULAR);
    esperarAviso({ texto: "Para vender, o caixa precisa estar aberto. Peça ao responsável para abrir.", abrir: false });
    await tocar(botao("Sair"));
    await respirar();
    expect(botao("Entrar")).toBeInTheDocument();
  });

  it("sair com comanda esperando envio: ela e a cópia deste aparelho continuam guardadas, como nos outros Sair", async () => {
    entrarComo("garcom");
    await abrirOSistema("/palm", CELULAR);
    expect(lerSnapshot(window.localStorage, tenantId)).not.toBeNull();
    filaOffline.enfileirar({ tipo: "insert", payload: { id: "c9", comanda: "9" }, retida: { motivo: "teste" }, __tenant: tenantId });
    await tocar(botao("Sair"));
    await respirar();
    expect(botao("Entrar")).toBeInTheDocument();
    expect(filaOffline.listar().map((op) => op.payload.id)).toEqual(["c9"]);
    expect(lerSnapshot(window.localStorage, tenantId)).not.toBeNull();
  });
});

// Sem internet, o caixa fechado vem da cópia do aparelho, e abrir pede internet
// (`abrirCaixa` não guarda nada na fila).
describe("Celular reaberto sem internet, com o caixa fechado na cópia", () => {
  it("a internet cai com o aviso na tela: o Abrir caixa sai, e volta quando ela volta", async () => {
    entrarComo("admin");
    await abrirOSistema("/palm", CELULAR);
    await act(async () => { window.dispatchEvent(new Event("offline")); });
    expect(botao("Abrir caixa")).toBeNull();
    expect(screen.getByText(/^Sem internet, não dá para abrir o caixa/)).toBeInTheDocument();
    await act(async () => { window.dispatchEvent(new Event("online")); });
    esperarAviso({ texto: "O caixa ainda não foi aberto.", abrir: true });
  });

  it.each([["nunca aberto", [], []], ["fechado ontem", [{ key: "caixa_aberto", value: false }], [VENDA_RECENTE]]])("%s: diz que falta internet, não oferece abrir, e tem Verificar de novo e Sair", async (_nome, config, vendas) => {
    banco.config = config;
    banco.vendas = vendas;
    entrarComo("admin");
    const { unmount } = await abrirOSistema("/palm", CELULAR);
    unmount();
    semInternet = true;
    await abrirOSistema("/palm", CELULAR);
    esperarAviso({
      texto: "Sem internet, não dá para abrir o caixa nem ver se ele já foi aberto. Quando ela voltar, toque em Verificar de novo.",
      abrir: false,
    });
    await tocar(botao("Sair"));
    await respirar();
    expect(botao("Entrar")).toBeInTheDocument();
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

  it.each(["/app/pdv", "/palm"])("a configuração não veio, em %s: não dá para dizer que é novo, e nada muda", async (endereco) => {
    banco.config = new Error("sem resposta");
    entrarComo("admin");
    await abrirOSistema(endereco);
    expect(app.caixaAberto).toBe(true);
    expect(screen.queryByText("Caixa fechado")).toBeNull();
    expect(screen.queryByText(/Primeiros passos/)).toBeNull();
  });

  it("a internet caiu na abertura e o aparelho não tem cópia: nada muda", async () => {
    semInternet = true;
    entrarComo("admin");
    saveSession({ ...banco.users[0], permissions: getPermissions("admin") });
    await abrirOSistema("/palm", CELULAR);
    expect(app.caixaAberto).toBe(true);
    expect(screen.getByRole("tab", { name: "Mais" })).toBeInTheDocument();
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
