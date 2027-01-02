// @vitest-environment jsdom
//
// Rodada 234: os Primeiros passos só aparecem com certeza, e cada certeza vem de
// um provedor diferente (o login do navegador, a configuração lida do banco, a
// mensalidade confirmada, a equipe). Uma porta ligada errado deixaria o guia
// escondido para sempre sem nenhum teste de tela notar. Aqui o AppProvider é o de
// verdade; de mentira, só o Supabase.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, act, cleanup, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const { mockSupabase, mockBootstrapTenant } = vi.hoisted(() => ({
  mockBootstrapTenant: vi.fn(),
  mockSupabase: {
    from: vi.fn(),
    rpc: vi.fn(),
    channel: vi.fn(() => { const ch = { on: vi.fn(() => ch), subscribe: vi.fn(() => ch) }; return ch; }),
    removeChannel: vi.fn(),
    auth: {
      getSession: vi.fn(),
      signOut: vi.fn(() => Promise.resolve({ error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}));

vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn() }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", async () => {
  const real = await vi.importActual("@/features/tenant/dados/tenant");
  return { ...real, buscarBootstrapTenant: mockBootstrapTenant };
});

import { AppProvider } from "./AppContext";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";
import { usePrimeirosPassos } from "@/features/configuracoes/hooks/usePrimeirosPassos";
import PDVView from "@/features/pdv/desktop";

const DONA = { id: 7, name: "Dona Teste", username: "dona", role: "admin", auth_id: "AUTH1", active: true, permissions: null };

let banco; // tabela -> linhas, um Error para a leitura falhar, ou uma função das colunas pedidas
let semEquipe; // a lista da equipe falha, mas o login de quem entrou é lido
let statusDaMensalidade; // o que o banco responde ao confirmar, ou um Error
let ativaNoBanco; // o que as regras do banco usam para mostrar ou esconder as linhas
let tenantId;
let n = 0;

function entrarComo(cargo) {
  const token = tokenDe({ tenantId, cargo, authId: "AUTH1" });
  guardarTokenDeTeste(token);
  mockSupabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: token, user: { id: "AUTH1", app_metadata: {} } } } });
}

/** O app abre com a sessão boa; dali em diante, a sessão é esta. */
function sessaoDepoisDeAbrir(session) {
  const abertura = mockBootstrapTenant.getMockImplementation();
  mockBootstrapTenant.mockImplementation(async () => {
    mockSupabase.auth.getSession.mockResolvedValue({ data: { session } });
    return abertura();
  });
}

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  tenantId = `t-real-${++n}`;
  statusDaMensalidade = "ativo";
  ativaNoBanco = true;
  semEquipe = false;
  banco = { users: [DONA], config: [], products: [], vendas: [] };
  mockSupabase.from.mockImplementation((tabela) => {
    let um = false;
    let colunas = "";
    const b = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "gte", "lte", "not", "or", "range", "in", "insert", "update", "delete", "upsert"]) b[m] = vi.fn(() => b);
    b.select = vi.fn((c) => { colunas = c; return b; });
    b.single = b.maybeSingle = vi.fn(() => { um = true; return b; });
    b.then = (ok, falha) => {
      const doBanco = typeof banco[tabela] === "function" ? banco[tabela](colunas) : banco[tabela];
      const linhas = tabela === "users" && semEquipe && !um ? new Error("sem resposta") : doBanco ?? [];
      const r = linhas instanceof Error ? { data: null, error: { message: linhas.message } } : { data: um ? linhas[0] ?? null : linhas, error: null };
      return Promise.resolve(r).then(ok, falha);
    };
    return b;
  });
  mockSupabase.rpc.mockImplementation(async (nome) => {
    if (nome === "sincronizar_status_assinatura") {
      return statusDaMensalidade instanceof Error ? { data: null, error: { message: statusDaMensalidade.message } } : { data: statusDaMensalidade, error: null };
    }
    if (nome === "assinatura_atual_ativa") return { data: ativaNoBanco, error: null };
    if (nome === "abrir_caixa") return { data: { aberto: true, fundo: 0, sessao_aberta_em: "2026-12-22T12:00:00.000Z" }, error: null };
    return { data: null, error: null };
  });
  mockBootstrapTenant.mockImplementation(async () => ({
    data: { id: tenantId, nome: "Casa Nova", tema: {}, planoCodigo: "avancado", modulosDisponiveis: ["pdv"], addonsAtivos: [], assinatura: { status: "ativo", dataVencimento: "2030-01-01" } },
    error: null,
  }));
  entrarComo("admin");
});

async function abrirOSistema() {
  const guia = { atual: null, vistos: [] };
  const Sonda = () => { guia.atual = usePrimeirosPassos(); guia.vistos.push(guia.atual.mostra); return null; };
  await act(async () => { render(<AppProvider><Sonda /></AppProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return guia;
}

describe("Primeiros passos com o contexto de verdade", () => {
  it("dono que acabou de contratar vê o guia, com nada feito", async () => {
    const guia = await abrirOSistema();
    expect(guia.atual).toMatchObject({ mostra: true, feitos: 0, total: 4 });
    expect(guia.atual.proximo.chave).toBe("cardapio");
  });

  it("confirmar o atendimento e pular a equipe avançam o guia", async () => {
    banco.products = [{ id: 1, name: "Café", price: 8, category: "Cafés", active: true, tenant_id: tenantId }];
    const guia = await abrirOSistema();
    expect(guia.atual.proximo.chave).toBe("atendimento");
    await act(async () => { await guia.atual.confirmarAtendimento("salao"); });
    expect(guia.atual.proximo.chave).toBe("equipe");
    await act(async () => { await guia.atual.pularEquipe(); });
    expect(guia.atual.proximo.chave).toBe("venda");
  });

  it("o que foi respondido volta feito ao reabrir", async () => {
    banco.config = [{ key: "modo_pdv", value: "salao" }, { key: "primeiros_passos_equipe_pulada", value: true }];
    const guia = await abrirOSistema();
    expect(guia.atual.passos.filter((p) => p.feito).map((p) => p.chave)).toEqual(["atendimento", "equipe"]);
  });

  // Restaurante que já opera nunca pode ver o guia, nem por um instante.
  it.each([
    ["já tem venda", () => { banco.vendas = [{ id: "v1", total: 10, at: "2026-12-01T12:00:00Z" }]; }],
    ["as vendas não puderam ser lidas", () => { banco.vendas = new Error("sem resposta"); }],
    ["a configuração não pôde ser lida", () => { banco.config = new Error("sem resposta"); }],
    ["a equipe não pôde ser lida", () => { semEquipe = true; }],
    ["a mensalidade está bloqueada, e o banco esconde as vendas", () => { statusDaMensalidade = "bloqueado"; }],
    // Ajuste 1 da revisão: sem a confirmação, vale o status calculado no
    // navegador, que não conhece o cancelamento e depende do relógio do aparelho.
    ["a confirmação da mensalidade falhou, e o banco esconde as vendas", () => { statusDaMensalidade = new Error("sem resposta"); ativaNoBanco = false; }],
    ["o login do navegador não lê as vendas", () => entrarComo("garcom")],
    ["o login do navegador veio sem cargo, e o banco esconde as vendas", () => entrarComo(undefined)],
    // Ajuste da revisão: depois de aberto, a sessão venceu e não renovou (as leituras
    // vão como visitante e voltam vazias, sem erro), ou outra aba entrou em outro.
    ["a sessão venceu e não renovou, e o banco esconde as vendas", () => sessaoDepoisDeAbrir(null)],
    ["a sessão em uso passou a ser de outro estabelecimento", () => sessaoDepoisDeAbrir({ access_token: tokenDe({ tenantId: "t-outro", cargo: "admin" }) })],
  ])("%s: o guia não aparece em momento nenhum", async (_nome, preparar) => {
    preparar();
    const guia = await abrirOSistema();
    expect(guia.vistos).not.toContain(true);
    expect(guia.atual.verificando).toBe(false);
  });
});

// Ajuste 1 da revisão: a contratação não grava a chave `caixa_aberto`. Aqui a Frente
// de Caixa é a de verdade, porque foi na junção dela com o contexto que o quadro
// sumia. O menu, o cargo caixa e o celular estão em
// src/app/CoordenacaoDaCarga.caixaNovo.test.jsx.
describe("Frente de Caixa do estabelecimento recém-contratado, com o contexto de verdade", () => {
  async function abrirFrenteDeCaixa() {
    await act(async () => { render(<AppProvider><MemoryRouter><PDVView notify={vi.fn()} /></MemoryRouter></AppProvider>); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  }
  const tocar = (nome) => act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });

  it("configuração vazia: o quadro ocupa a tela, em vez da tela de vender", async () => {
    await abrirFrenteDeCaixa();
    expect(screen.getByRole("heading", { name: "Primeiros passos" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cadastrar produtos" })).toBeInTheDocument();
    expect(screen.queryByText("Frente de Caixa")).toBeNull();
  });

  it("no passo 4, o botão é Abrir caixa; depois de aberto, a tela de vender aparece com Nova comanda", async () => {
    banco.products = [{ id: 1, name: "Café", price: 8, category: "Cafés", active: true, tenant_id: tenantId }];
    banco.config = [{ key: "modo_pdv", value: "salao" }, { key: "primeiros_passos_equipe_pulada", value: true }];
    await abrirFrenteDeCaixa();
    expect(screen.getByText("Abrir o caixa e fazer a primeira venda")).toBeInTheDocument();
    expect(screen.queryByText(/O caixa já está aberto/)).toBeNull();

    await tocar("Abrir caixa");
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "0" } });
    await tocar("✓ Abrir Caixa");
    expect(mockSupabase.rpc).toHaveBeenCalledWith("abrir_caixa", { p_fundo: 0 });
    expect(screen.queryByPlaceholderText("0,00")).toBeNull();
    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
    await tocar("Primeiros passos, 3 de 4");
    expect(screen.getByText("Fazer a primeira venda")).toBeInTheDocument();
  });

  // Ajuste da revisão: a leitura das vendas da abertura falhou, e a do guia, logo
  // depois, respondeu. É o caso em que a abertura não tem como dizer que é novo.
  it.each([
    ["nenhuma venda: o quadro, sem passar pela tela de vender", [], "Primeiros passos"],
    ["só venda antiga: a tela de vender, sem passar por Caixa fechado", [{ id: "antiga" }], "Frente de Caixa"],
  ])("as vendas não vieram na abertura e o banco responde depois, %s", async (_nome, vendas, titulo) => {
    banco.vendas = (colunas) => (colunas === "id" ? vendas : new Error("sem resposta"));
    const vistos = new Set();
    const olho = new MutationObserver(() => {
      for (const t of ["Primeiros passos", "Frente de Caixa", "Caixa fechado"]) if (screen.queryByText(t)) vistos.add(t);
    });
    olho.observe(document.body, { childList: true, subtree: true, characterData: true });
    await abrirFrenteDeCaixa();
    olho.disconnect();
    expect([...vistos]).toEqual([titulo]);
  });

  // Protege quem já opera assim. Tratar também este como caixa fechado é decisão do
  // dono (ver "Ajuste da revisão" em specs/primeiros-passos.md).
  it("restaurante que já vende sem nunca ter aberto o caixa continua na tela de vender", async () => {
    banco.vendas = [{ id: "v1", total: 10, at: new Date().toISOString() }];
    await abrirFrenteDeCaixa();
    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
    expect(screen.queryByText("Caixa fechado")).toBeNull();
    expect(screen.queryByText(/Primeiros passos/)).toBeNull();
  });
});
