// @vitest-environment jsdom
//
// Ajuste da rodada 291. O banco aceita qualquer texto como id da venda. Uma venda
// de id "constructor" fazia a leitura das vendas falhar em toda abertura do app: o
// restaurante inteiro ficava sem Fechar Caixa, sem Retirar / Colocar Dinheiro, sem
// Saldo do dia e sem o cálculo das taxas. Cancelar a venda não resolvia. O app é o
// de verdade, com os provedores, as rotas e as telas; de mentira, só o Supabase.
//
// Segundo ajuste: as tabelas da venda são lidas pelo cliente de verdade, contra um
// PostgREST de mentira, porque o id também vai no endereço do pedido.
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

import { AppProvider, useCaixa } from "@/context/AppContext";
import { rotasEstabelecimento } from "./rotas/estabelecimento";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";
import { criarPostgrestDeTeste } from "@/test/postgrestDeTeste";

const HORA = 60 * 60 * 1000;
const IDS_ESTRANHOS = ["constructor", "__proto__", "toString"];

let banco; // tabela -> linhas
let tenantId;
let n = 0;

/** Uma venda como o banco devolve: o cabeçalho, um item e um pagamento em dinheiro. */
function gravarVenda(id, valor, extra = {}) {
  banco.vendas.push({
    id, comanda: "7", mesa: null, subtotal: valor, taxa_servico: false, valor_taxa: 0, valor_ajuste: 0, total: valor,
    cashier: "Carla", at: new Date().toISOString(), origem: "pdv", cancelada: false, ...extra,
  });
  banco.venda_itens.push({ venda_id: id, product_id: 1, nome: `Prato de ${valor}`, preco: valor, qtd: 1, cancelado: false });
  banco.venda_pagamentos.push({ venda_id: id, metodo: "dinheiro", valor });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.innerWidth = 1280;
  filaOffline.limpar();
  tenantId = `t-id-estranho-${++n}`;
  const token = tokenDe({ tenantId, cargo: "admin", authId: "AUTH1" });
  guardarTokenDeTeste(token);
  mockSupabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: token, user: { id: "AUTH1" } } } });
  banco = {
    users: [{ id: 7, name: "Bia Teste", username: "bia", role: "admin", auth_id: "AUTH1", active: true, permissions: null }],
    config: [
      { key: "caixa_aberto", value: true },
      { key: "fundo_atual", value: 0 },
      { key: "sessao_aberta_em", value: new Date(Date.now() - HORA).toISOString() },
    ],
    vendas: [], venda_itens: [], venda_pagamentos: [],
  };
  const rest = criarPostgrestDeTeste(banco);
  mockSupabase.from.mockImplementation((tabela) => {
    if (tabela.startsWith("venda")) return rest.cliente.from(tabela);
    let um = false;
    const b = {};
    for (const m of ["select", "eq", "neq", "is", "order", "limit", "gt", "gte", "lt", "lte", "not", "or", "range", "in", "insert", "update", "delete", "upsert"]) b[m] = vi.fn(() => b);
    b.single = b.maybeSingle = vi.fn(() => { um = true; return b; });
    b.then = (ok, falha) => {
      const linhas = banco[tabela] ?? [];
      return Promise.resolve({ data: um ? linhas[0] ?? null : linhas, error: null }).then(ok, falha);
    };
    return b;
  });
  mockSupabase.rpc.mockImplementation(async (nome) => {
    if (nome === "sincronizar_status_assinatura") return { data: "ativo", error: null };
    if (nome === "assinatura_atual_ativa") return { data: true, error: null };
    return { data: null, error: null };
  });
  mockBootstrapTenant.mockImplementation(async () => ({
    data: { id: tenantId, nome: "Casa Teste", tema: {}, planoCodigo: "avancado", modulosDisponiveis: null, addonsAtivos: [], assinatura: { status: "ativo", dataVencimento: "2030-01-01" } },
    error: null,
  }));
});

const respirar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

let caixa; // o que o contexto diz, para o que não tem lugar na tela
function Sonda() {
  caixa = useCaixa();
  return null;
}

async function abrirOSistema() {
  window.history.replaceState(null, "", "/app/pdv");
  const rotas = createMemoryRouter(rotasEstabelecimento, { initialEntries: ["/app/pdv"] });
  await act(async () => { render(<AppProvider><Sonda /><RouterProvider router={rotas} /></AppProvider>); });
  await respirar();
  await respirar();
}
const tocarNoMenu = (nome) => act(async () => {
  fireEvent.click(within(screen.getByRole("complementary")).getByRole("button", { name: nome }));
});

describe("Venda com id que todo objeto do JavaScript já tem", () => {
  it.each(IDS_ESTRANHOS)("%s: as duas vendas carregam com itens e pagamentos, e o Fechar Caixa abre com o total certo", async (id) => {
    gravarVenda(id, 20);
    gravarVenda("v-normal", 10);
    await abrirOSistema();

    expect(caixa.faltamVendas).toBe(false);
    expect(caixa.sales.map((v) => [v.id, v.items.map((i) => i.name), v.pagamentos])).toEqual([
      [id, ["Prato de 20"], [{ metodo: "dinheiro", valor: 20 }]],
      ["v-normal", ["Prato de 10"], [{ metodo: "dinheiro", valor: 10 }]],
    ]);

    await tocarNoMenu("Fechar Caixa");
    expect(screen.getByText(/^2 vendas hoje/)).toBeInTheDocument();
    expect(screen.getByText("Total de Vendas (sistema)").parentElement).toHaveTextContent("R$ 30,00");
  });

  it("os três juntos, um deles cancelado e um com data em 2099: a carga termina e o Fechar Caixa abre", async () => {
    gravarVenda("constructor", 20, { cancelada: true, motivo_cancelamento: "Teste" });
    gravarVenda("__proto__", 5, { at: "2099-01-01T12:00:00.000Z" });
    gravarVenda("toString", 3);
    gravarVenda("v-normal", 10);
    await abrirOSistema();

    expect(caixa.faltamVendas).toBe(false);
    expect(caixa.sales.map((v) => [v.id, v.items.length, v.pagamentos.length])).toEqual([
      ["constructor", 1, 1], ["__proto__", 1, 1], ["toString", 1, 1], ["v-normal", 1, 1],
    ]);
    await tocarNoMenu("Fechar Caixa");
    expect(screen.getByText("Total de Vendas (sistema)")).toBeInTheDocument();
  });

  it("venda sem item e sem pagamento gravados continua com as duas listas vazias", async () => {
    gravarVenda("v-normal", 10);
    banco.vendas.push({ ...banco.vendas[0], id: "constructor", total: 0, subtotal: 0 });
    await abrirOSistema();
    expect(caixa.faltamVendas).toBe(false);
    expect(caixa.sales.find((v) => v.id === "constructor")).toMatchObject({ items: [], pagamentos: [] });
  });
});

describe("Venda com id que atrapalha o endereço do pedido", () => {
  // Gravada pela API: total zero, sem item nem pagamento, e a mais recente de todas.
  const gravarVendaFalsa = (id, extra = {}) =>
    banco.vendas.unshift({ ...banco.vendas[0], id, total: 0, subtotal: 0, at: "2099-01-01T12:00:00.000Z", ...extra });
  const linhaDoFechamento = (rotulo) => screen.getByText(rotulo).parentElement;

  it.each([
    ["de 200 mil letras", "x".repeat(200_000), {}],
    ["de 200 mil letras, já cancelada", "x".repeat(200_000), { cancelada: true, motivo_cancelamento: "Teste" }],
    ["com aspa e parêntese", 'x")', {}],
    ["com aspa e parêntese, já cancelada", 'x")', { cancelada: true, motivo_cancelamento: "Teste" }],
  ])("id %s: a venda verdadeira mantém item e pagamento, e o Fechar Caixa espera o dinheiro dela", async (_caso, id, extra) => {
    gravarVenda("v-normal", 35);
    gravarVendaFalsa(id, extra);
    await abrirOSistema();

    expect(caixa.faltamVendas).toBe(false);
    expect(caixa.sales).toHaveLength(2);
    expect(caixa.sales.find((v) => v.id === "v-normal")).toMatchObject({
      items: [{ name: "Prato de 35" }], pagamentos: [{ metodo: "dinheiro", valor: 35 }],
    });
    await tocarNoMenu("Fechar Caixa");
    expect(linhaDoFechamento("Total de Vendas (sistema)")).toHaveTextContent("R$ 35,00");
    expect(linhaDoFechamento("Total Esperado em Caixa")).toHaveTextContent("R$ 35,00");
  });
});
