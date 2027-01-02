// @vitest-environment jsdom
//
// Rodadas 318 (TD081) e 319 (TD113), decisões do dono de 2026-12-29 e 2026-12-30: o que
// não funciona para o cargo some das permissões, e quem tinha ligado deixa de ver a
// tela. O app é o de verdade (provedores, rotas, menu e o Palm); de mentira, só o
// Supabase.
import { describe, it, expect, vi, beforeEach } from "vitest";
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

import { AppProvider, useSessao } from "@/context/AppContext";
import { rotasEstabelecimento } from "./rotas/estabelecimento";
import { filaOffline } from "@/lib/offline/filaApp";
import MODULOS from "@/constants/modulos";
import { getPermissions } from "@/constants/roles";
import { saveSession } from "@/utils/session";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";

const COMPUTADOR = 1280;
const CELULAR = 390;
const ABERTO_HOJE = "2026-12-29T12:00:00.000Z";
const PIZZA = { id: 101, name: "Pizza da casa", price: 45.9, category: "Pizzas", active: true };

let banco;
let tenantId;
let gravacoes; // tudo o que o app mandou gravar, por tabela
let semInternet;
let n = 0;

/** Quem entra: o cadastro (com o ajuste da pessoa), e a matriz do estabelecimento para o cargo dela. */
function entrarComo(cargo, { ajuste = null, matriz = null } = {}) {
  const token = tokenDe({ tenantId, cargo, authId: "AUTH1" });
  guardarTokenDeTeste(token);
  banco.users = [{ id: 7, name: "Bia Teste", username: "bia", role: cargo, auth_id: "AUTH1", active: true, permissions: ajuste }];
  banco.role_permissions = matriz ? [{ role: cargo, permissions: matriz }] : [];
  mockSupabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: token, user: { id: "AUTH1" } } } });
}

/** A sessão que uma versão anterior deixou guardada na aba: a permissão ligada, já calculada. */
const guardarSessaoDeAntes = (cargo, ligadas = { produtos: true }) => saveSession({
  id: 7, name: "Bia Teste", username: "bia", role: cargo, auth_id: "AUTH1", active: true,
  permissoesOverride: ligadas, permissions: { ...getPermissions(cargo), ...ligadas },
});

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  semInternet = false;
  gravacoes = [];
  filaOffline.limpar();
  tenantId = `t-cardapio-${++n}`;
  banco = {
    config: [{ key: "caixa_aberto", value: true }, { key: "sessao_aberta_em", value: ABERTO_HOJE }],
    vendas: [{ id: "v1", total: 10, at: ABERTO_HOJE }],
    products: [PIZZA],
  };
  mockSupabase.from.mockImplementation((tabela) => {
    let um = false;
    const b = {};
    for (const m of ["select", "eq", "neq", "is", "order", "limit", "gt", "gte", "lt", "lte", "not", "or", "range", "in"]) b[m] = vi.fn(() => b);
    for (const m of ["insert", "update", "delete", "upsert"]) b[m] = vi.fn(() => { gravacoes.push(`${m} ${tabela}`); return b; });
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
    return { data: null, error: null };
  });
  mockBootstrapTenant.mockImplementation(async () => ({
    data: { id: tenantId, nome: "Casa Nova", tema: {}, planoCodigo: "avancado", modulosDisponiveis: Object.values(MODULOS), addonsAtivos: [], assinatura: { status: "ativo", dataVencimento: "2030-01-01" } },
    error: null,
  }));
});

const respirar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

let sessao;
function Sonda() {
  sessao = useSessao();
  return null;
}

async function abrirOSistema(endereco, largura = COMPUTADOR) {
  window.innerWidth = largura;
  window.history.replaceState(null, "", endereco);
  const rotas = createMemoryRouter(rotasEstabelecimento, { initialEntries: [endereco] });
  await act(async () => { render(<AppProvider><Sonda /><RouterProvider router={rotas} /></AppProvider>); });
  for (let i = 0; i < 4; i++) await respirar();
  return { rota: () => rotas.state.location.pathname };
}
const menu = () => within(screen.getByRole("complementary"));
const itemDoMenu = () => menu().queryByRole("link", { name: /Cadastro Produtos/ });
const telaDeProdutos = () => document.querySelector(".produtos-view");
const TUDO_LIGADO = { ajuste: { produtos: true, relatorio: true }, matriz: { produtos: true, estoque: true } };
const semGravarPermissao = () => expect(gravacoes.filter((g) => /users|role_permissions/.test(g))).toEqual([]);

describe("no computador, quem tinha o Cadastro de produtos ligado e não é da gerência (rodada 318)", () => {
  it("o caixa não vê o item no menu, e o endereço da tela leva à Frente de Caixa, sem erro e sem gravar nada", async () => {
    entrarComo("caixa", { ajuste: TUDO_LIGADO.ajuste, matriz: { ...getPermissions("caixa"), ...TUDO_LIGADO.matriz } });
    const tela = await abrirOSistema("/app/produtos");

    expect(tela.rota()).toBe("/app/pdv");
    expect(telaDeProdutos()).toBeNull();
    expect(itemDoMenu()).toBeNull();
    expect(menu().getByRole("link", { name: /Frente de Caixa/ })).toBeInTheDocument();
    // As outras permissões que ele tinha, da matriz e da pessoa, continuam.
    expect(menu().getByRole("link", { name: /Estoque/ })).toBeInTheDocument();
    expect(menu().getByRole("link", { name: /Painel/ })).toBeInTheDocument();
    // O Delivery do caixa não depende dela (rodada 291).
    expect(menu().getByRole("link", { name: /Delivery/ })).toBeInTheDocument();
    expect(sessao.currentUser.permissoesOverride).toEqual(TUDO_LIGADO.ajuste);
    expect(screen.queryByRole("alert")).toBeNull();
    semGravarPermissao();
  });

  it("o garçom vai para o Palm", async () => {
    entrarComo("garcom", { ajuste: { produtos: true } });
    const tela = await abrirOSistema("/app/produtos");
    expect(tela.rota()).toBe("/palm");
    expect(telaDeProdutos()).toBeNull();
    semGravarPermissao();
  });

  it("quem só tinha essa tela lê que ainda não tem acesso, e não fica numa tela em branco", async () => {
    entrarComo("garcom", { ajuste: { produtos: true, palm: false, cozinha: false } });
    await abrirOSistema("/app");
    expect(screen.getByText("Você ainda não tem acesso a nenhuma tela")).toBeInTheDocument();
  });

  it.each(["gerente", "admin"])("o %s continua com o item no menu e com a tela", async (cargo) => {
    entrarComo(cargo);
    const tela = await abrirOSistema("/app/produtos");
    expect(tela.rota()).toBe("/app/produtos");
    expect(telaDeProdutos()).not.toBeNull();
    expect(itemDoMenu()).toBeInTheDocument();
    expect(screen.getByText("+ Novo Produto")).toBeInTheDocument();
  });

  it("o gerente a quem o administrador tirou a permissão continua sem ela", async () => {
    entrarComo("gerente", { ajuste: { produtos: false } });
    const tela = await abrirOSistema("/app/produtos");
    expect(tela.rota()).toBe("/app/pdv");
    expect(itemDoMenu()).toBeNull();
  });
});

// A sessão guardada na aba traz as permissões já calculadas. A de antes desta
// versão ainda diz sim, e ela vale até o cadastro ser relido (e sem internet não é).
describe("a sessão guardada na aba por uma versão anterior (rodada 318)", () => {
  it("com o cadastro ainda sendo lido, a tela de produtos não aparece nem por um instante", async () => {
    entrarComo("caixa", { ajuste: { produtos: true } });
    guardarSessaoDeAntes("caixa");
    banco.users = new Promise(() => {});
    await abrirOSistema("/app/produtos");
    expect(telaDeProdutos()).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Conferindo o seu acesso…");
  });

  it("sem internet, o caixa vai para a Frente de Caixa", async () => {
    entrarComo("caixa", { ajuste: { produtos: true } });
    guardarSessaoDeAntes("caixa");
    semInternet = true;
    const tela = await abrirOSistema("/app/produtos");
    expect(tela.rota()).toBe("/app/pdv");
    expect(itemDoMenu()).toBeNull();
  });

  it("sem internet, o gerente continua com a tela", async () => {
    entrarComo("gerente");
    guardarSessaoDeAntes("gerente");
    semInternet = true;
    const tela = await abrirOSistema("/app/produtos");
    expect(tela.rota()).toBe("/app/produtos");
    expect(telaDeProdutos()).not.toBeNull();
  });
});

describe("no celular (rodada 318)", () => {
  async function abrirOMais(cargo, extra) {
    entrarComo(cargo, extra);
    await abrirOSistema("/palm", CELULAR);
    await act(async () => { fireEvent.click(screen.getByRole("tab", { name: "Mais" })); });
    await respirar();
  }
  const cartao = (nome) => screen.queryByRole("button", { name: new RegExp(`^${nome}`) });

  it.each(["caixa", "garcom"])("o Mais do %s não tem o cartão Cardápio, e os outros continuam", async (cargo) => {
    await abrirOMais(cargo, { ajuste: { produtos: true, clientes: true } });
    expect(cartao("Cardápio")).toBeNull();
    expect(cartao("Cozinha")).toBeInTheDocument();
    expect(cartao("Clientes")).toBeInTheDocument();
    semGravarPermissao();
  });

  it("o do gerente continua com o Cardápio", async () => {
    await abrirOMais("gerente");
    expect(cartao("Cardápio")).toBeInTheDocument();
  });
});

// O que o caixa e o garçom faziam de verdade por aquela tela era consultar o preço e
// avisar que o prato voltou. Os dois continuam, por onde eles já trabalham.
describe("por onde o caixa e o garçom continuam consultando o preço e avisando que voltou (rodada 318)", () => {
  it.each(["caixa", "garcom"])("o %s vê o preço na aba Pedido do celular, sem escolher comanda", async (cargo) => {
    entrarComo(cargo);
    await abrirOSistema("/palm", CELULAR);
    const produto = screen.getByRole("button", { name: /Pizza da casa/ });
    expect(produto).toHaveTextContent(/45,90/);
  });

  it.each(["caixa", "garcom"])("o %s abre a Cozinha no computador e tem o Voltou do prato que acabou", async (cargo) => {
    entrarComo(cargo);
    banco.produtos_em_falta = [{ id: "f1", produto_id: 101, acabou_em: ABERTO_HOJE, acabou_por: "Rui", volta_em: null, voltou_em: null }];
    const tela = await abrirOSistema("/app/cozinha");
    expect(tela.rota()).toBe("/app/cozinha");
    expect(screen.getByRole("button", { name: /Voltou/ })).toBeInTheDocument();
    // Não está no menu do computador, a pedido do dono. Se voltar, o manual do cardápio
    // (cardapio-tirar-do-cardapio) e o da cozinha, que dizem isso, mudam junto.
    expect(menu().queryByRole("link", { name: /Cozinha/ })).toBeNull();
  });
});

// Ajuste 1 da revisão: o que o Caixa que tinha a opção ligada continua vendo do
// Delivery sem o Fechamento, que dependia dela. O spec, seção 4, diz o que ele perde.
describe("o dinheiro do delivery para o caixa que tinha a opção ligada (rodada 318, ajuste 1)", () => {
  // Um entregue em dinheiro, um na rua em dinheiro e um entregue em Pix.
  function comTresPedidos() {
    const agora = new Date().toISOString();
    const pedido = (id, cliente_nome, status, total, forma_pagamento) => ({
      id, numero: id, cliente_nome, status, total, forma_pagamento, tipo_entrega: "entrega",
      entregador_id: "e1", valor_entregador: 7, created_at: agora, updated_at: agora,
    });
    banco.delivery_entregadores = [{ id: "e1", nome: "Rafa", ativo: true, valor_por_entrega: 7 }];
    banco.delivery_pedidos = [
      pedido("d1", "Ana", "entregue", 50, "dinheiro"),
      pedido("d2", "Bia", "saiu_entrega", 80, "dinheiro"),
      pedido("d3", "Caio", "entregue", 40, "pix"),
    ];
    // A venda nasce na entrega: a do pedido que está na rua ainda não existe.
    const venda = (id, total) => ({ id, comanda: id, total, subtotal: total, at: agora, origem: "delivery" });
    banco.vendas = [venda("v1", 50), venda("v3", 40), { ...venda("v9", 10), origem: "pdv" }];
    banco.venda_pagamentos = [
      { venda_id: "v1", metodo: "dinheiro", valor: 50 },
      { venda_id: "v3", metodo: "pix", valor: 40 },
      { venda_id: "v9", metodo: "dinheiro", valor: 10 },
    ];
  }

  it("o Delivery abre só com a aba Pedidos, e cada cartão mostra a forma de pagamento, o total, o entregador e a corrida", async () => {
    entrarComo("caixa", { ajuste: { produtos: true } });
    comTresPedidos();
    const tela = await abrirOSistema("/app/delivery");
    expect(tela.rota()).toBe("/app/delivery");
    const abas = within(document.querySelector(".delivery-view__abas")).getAllByRole("button");
    expect(abas.map((b) => b.textContent)).toEqual(["Pedidos"]);

    const cartao = screen.getByText("Ana").closest(".delivery-view__pedido");
    expect(cartao).toHaveTextContent(/Dinheiro/);
    expect(cartao).toHaveTextContent(/50,00/);
    expect(cartao).toHaveTextContent(/Rafa/);
    expect(cartao).toHaveTextContent(/7,00/);
    semGravarPermissao();
  });

  it("com Relatórios, a aba Vendas filtrada por Delivery e Dinheiro soma só o que já foi entregue", async () => {
    entrarComo("caixa", { ajuste: { produtos: true, relatorio: true } });
    comTresPedidos();
    await abrirOSistema("/app/relatorio");
    const arrecadado = () => screen.getByText("Total Arrecadado").closest(".relatorio-view__kpi");
    expect(arrecadado()).toHaveTextContent(/100,00/);
    fireEvent.click(within(screen.getByRole("group", { name: "Filtrar por origem da venda" })).getByRole("button", { name: /Delivery/ }));
    expect(arrecadado()).toHaveTextContent(/90,00/);
    const formas = document.querySelector(".aba-vendas__metodos");
    fireEvent.click(within(formas).getByRole("button", { name: /Dinheiro/ }));
    expect(arrecadado()).toHaveTextContent(/50,00/);
  });
});

// Ajuste 2 da revisão: antes da rodada 291, ligar o Cadastro de produtos era a única
// forma de dar o Delivery a alguém. O Caixa que só cuida do delivery tem isso ligado e
// as outras telas desligadas, e o Delivery dele abre pelo cargo: sem a opção, a tela
// inicial dizia que ele não tinha acesso a nenhuma tela, com o Delivery no menu ao lado.
describe("o caixa que só cuida do delivery entra pelo Delivery (rodada 318, ajuste 2)", () => {
  const SO_DELIVERY = { produtos: true, pdv: false, palm: false, cozinha: false, clientes: false, transferir: false };
  const semAcesso = () => screen.queryByText("Você ainda não tem acesso a nenhuma tela");

  it.each([
    ["no computador", "/app", COMPUTADOR],
    ["no computador", "/app/produtos", COMPUTADOR],
    ["no celular", "/app", CELULAR],
    ["no celular", "/app/produtos", CELULAR],
    ["no celular", "/palm", CELULAR],
  ])("%s, abrindo %s", async (_onde, endereco, largura) => {
    entrarComo("caixa", { ajuste: SO_DELIVERY });
    const tela = await abrirOSistema(endereco, largura);
    expect(semAcesso()).toBeNull();
    expect(tela.rota()).toBe("/app/delivery");
    const abas = within(document.querySelector(".delivery-view__abas")).getAllByRole("button");
    expect(abas.map((b) => b.textContent)).toEqual(["Pedidos"]);
    // Por onde ele ainda responde quanto fica a entrega (spec, seção 4).
    expect(screen.getByRole("button", { name: /Ver cardápio do cliente/ })).toBeInTheDocument();
    semGravarPermissao();
  });

  it("no plano sem delivery não há para onde ir, e a tela diz isso, sem voltas", async () => {
    entrarComo("caixa", { ajuste: SO_DELIVERY });
    mockBootstrapTenant.mockResolvedValue({
      data: { id: tenantId, nome: "Casa Nova", tema: {}, planoCodigo: "essencial", modulosDisponiveis: Object.values(MODULOS).filter((m) => m !== MODULOS.DELIVERY), addonsAtivos: [], assinatura: { status: "ativo", dataVencimento: "2030-01-01" } },
      error: null,
    });
    await abrirOSistema("/app");
    expect(semAcesso()).toBeInTheDocument();
  });
});

// Rodada 319 (TD113, decisão do dono de 2026-12-30): Financeiro, Configurações e Jarvas
// só da gerência; Relatórios, Estoque e Frente de Caixa, do caixa para cima.
const TUDO = Object.fromEntries(
  ["pdv", "palm", "transferir", "produtos", "estoque", "cozinha", "clientes", "relatorio", "financeiro", "configuracoes", "jarvas"].map((k) => [k, true]),
);
const COM_TUDO = { ajuste: TUDO, matriz: TUDO };
const NENHUMA = Object.fromEntries(Object.keys(TUDO).map((k) => [k, false]));
const FRASE_SEM_TELA = "Você ainda não tem acesso a nenhuma tela";
const semTela = () => screen.queryByText(FRASE_SEM_TELA);
const nomesDoMenu = () => [...menu().queryAllByRole("link"), ...menu().queryAllByRole("button")].map((e) => e.textContent);
const TELAS_DO_APP = [
  "/app/dashboard", "/app/pdv", "/app/estoque", "/app/relatorio", "/app/financeiro", "/app/configuracoes",
  "/app/admin", "/app/feedbacks", "/app/notas-fiscais", "/app/fiscal",
];

// Integração da rodada 319: fora do computador a tela não tinha nenhum botão, e quem
// entrasse sem tela nenhuma ficava preso nela, sem poder dar o lugar a outra pessoa.
describe("quem não tem tela nenhuma consegue sair", () => {
  it.each(["/palm", "/app"])("em %s há o botão Sair, que volta para a entrada", async (endereco) => {
    entrarComo("garcom", { ajuste: NENHUMA });
    const tela = await abrirOSistema(endereco);
    const cartao = within(screen.getByText(FRASE_SEM_TELA).closest(".sem-acesso"));
    await act(async () => { fireEvent.click(cartao.getByRole("button", { name: "Sair" })); });
    expect(tela.rota()).toBe("/login");
  });
});

describe("com tudo ligado no banco, cada um abre só o que funciona para o cargo (rodada 319)", () => {
  it.each(TELAS_DO_APP)("o garçom que abre %s vai para o Palm, sem gravar nada", async (endereco) => {
    entrarComo("garcom", COM_TUDO);
    const tela = await abrirOSistema(endereco);
    expect(tela.rota()).toBe("/palm");
    expect(screen.getByRole("button", { name: /Pizza da casa/ })).toBeInTheDocument(); // o Palm abre também no computador
    semGravarPermissao();
  });

  it("o menu do garçom só tem Clientes, que o estabelecimento liberou", async () => {
    entrarComo("garcom", COM_TUDO);
    await abrirOSistema("/app/clientes");
    expect(menu().getByRole("link", { name: /Clientes/ })).toBeInTheDocument();
    for (const nome of ["Painel", "Frente de Caixa", "Estoque", "Relatório", "Gestão", "Configurações", "Financeiro", "Cadastro Produtos", "Delivery"]) {
      expect(nomesDoMenu().filter((n) => n.startsWith(nome)), nome).toEqual([]);
    }
  });

  it.each(["/app/financeiro", "/app/configuracoes", "/app/feedbacks", "/app/fiscal"])("o caixa que abre %s vai para a Frente de Caixa", async (endereco) => {
    entrarComo("caixa", COM_TUDO);
    const tela = await abrirOSistema(endereco);
    expect(tela.rota()).toBe("/app/pdv");
    semGravarPermissao();
  });

  it.each(["/app/dashboard", "/app/pdv", "/app/estoque", "/app/relatorio", "/app/admin", "/app/notas-fiscais", "/app/clientes"])("o caixa continua abrindo %s", async (endereco) => {
    entrarComo("caixa", COM_TUDO);
    const tela = await abrirOSistema(endereco);
    expect(tela.rota()).toBe(endereco);
  });

  it("o caixa com Relatórios abre a Gestão, só com Notas Emitidas e Manuais", async () => {
    entrarComo("caixa", { ajuste: { relatorio: true, financeiro: true, configuracoes: true } });
    await abrirOSistema("/app/admin");
    const area = within(document.querySelector(".admin-view"));
    for (const nome of ["Notas Emitidas", "Manuais"]) expect(area.getByText(nome)).toBeInTheDocument();
    for (const nome of ["Financeiro", "Ficha Técnica", "Fornecedores", "Compras", "Impostos", "Notas de Entrada", "Configuração Fiscal", "Feedbacks"]) {
      expect(area.queryByText(nome), nome).toBeNull();
    }
    expect(nomesDoMenu().filter((n) => n.startsWith("Gestão"))).toHaveLength(1);
    expect(nomesDoMenu().filter((n) => n.startsWith("Configurações"))).toEqual([]);
  });

  // Ajuste da rodada 346: os cadastros da Gestão são só da gerência, também no banco. A
  // loja daqui não tem nenhum gravado, e o banco diz que o caixa não é da gerência.
  it("e abre sem aviso de falha: os cadastros que só a gerência lê nem são pedidos", async () => {
    entrarComo("caixa", { ajuste: { relatorio: true } });
    const pedidas = [];
    const deSempre = mockSupabase.from.getMockImplementation();
    mockSupabase.from.mockImplementation((tabela) => {
      const consulta = deSempre(tabela);
      if (tabela === "notas_fiscais") pedidas.push(tabela);
      if (tabela !== "config") return consulta;
      consulta.in = vi.fn((_, chaves) => {
        if (!chaves.includes("fichas_tecnicas")) return consulta;
        pedidas.push(...chaves);
        return Object.assign(Promise.resolve({ data: [], error: null }), { setHeader() { return this; } });
      });
      return consulta;
    });
    await abrirOSistema("/app/admin");
    const area = within(document.querySelector(".admin-view"));
    expect(area.getByText("Notas Emitidas")).toBeInTheDocument();
    expect(area.queryByRole("alert")).toBeNull();
    expect(area.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(pedidas).toEqual([]);
  });

  it("o caixa de fábrica continua com o cadeado do Relatório, que abre com a senha de um gerente", async () => {
    entrarComo("caixa");
    await abrirOSistema("/app/pdv");
    await act(async () => { fireEvent.click(menu().getByText("Relatório")); });
    expect(screen.getByText("Acesso Restrito")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Acessar Relatório" })).toBeInTheDocument();
  });

  it.each(["gerente", "admin"])("o %s com tudo ligado abre todas", async (cargo) => {
    for (const endereco of [...TELAS_DO_APP, "/app/produtos"]) {
      entrarComo(cargo, COM_TUDO);
      const tela = await abrirOSistema(endereco);
      expect(tela.rota(), endereco).toBe(endereco);
      cleanup();
    }
  });
});

describe("quem só tinha uma dessas telas (rodada 319)", () => {
  const SO = (key) => ({ ajuste: { ...NENHUMA, [key]: true } });
  const TELA_DE = { pdv: "/app/pdv", estoque: "/app/estoque", relatorio: "/app/relatorio", financeiro: "/app/financeiro", configuracoes: "/app/configuracoes" };

  it.each(Object.entries(TELA_DE))("o garçom só com %s lê que ainda não tem acesso, na entrada e no endereço da tela, sem voltas", async (key, endereco) => {
    for (const [onde, largura] of [["/app", COMPUTADOR], [endereco, COMPUTADOR], ["/app", CELULAR], [endereco, CELULAR], ["/palm", CELULAR]]) {
      entrarComo("garcom", SO(key));
      const tela = await abrirOSistema(onde, largura);
      expect(semTela(), `${onde} ${largura}`).toBeInTheDocument();
      expect(tela.rota(), `${onde} ${largura}`).toBe(onde);
      cleanup();
    }
    semGravarPermissao();
  });

  // O Delivery do caixa abre pelo cargo (rodada 291): ele nunca fica só com a frase.
  it.each(["financeiro", "configuracoes"])("o caixa só com %s entra pelo Delivery", async (key) => {
    entrarComo("caixa", SO(key));
    const tela = await abrirOSistema(TELA_DE[key]);
    expect(semTela()).toBeNull();
    expect(tela.rota()).toBe("/app/delivery");
  });

  it.each(["pdv", "estoque", "relatorio"])("o caixa só com %s continua entrando nela", async (key) => {
    entrarComo("caixa", SO(key));
    const tela = await abrirOSistema("/app");
    expect(tela.rota()).toBe(TELA_DE[key]);
  });
});

describe("a sessão guardada por uma versão anterior com o que o cargo não pode ter (rodada 319)", () => {
  const LIGADAS = { transferir: true, financeiro: true, configuracoes: true };

  it("com o cadastro ainda sendo lido, o Financeiro não aparece nem por um instante", async () => {
    entrarComo("caixa", { ajuste: LIGADAS });
    guardarSessaoDeAntes("caixa", LIGADAS);
    banco.users = new Promise(() => {});
    await abrirOSistema("/app/financeiro");
    expect(document.querySelector(".financeiro-view")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Conferindo o seu acesso…");
  });

  it("sem internet, o caixa vai para a Frente de Caixa, e o garçom para o Palm", async () => {
    for (const [cargo, destino] of [["caixa", "/app/pdv"], ["garcom", "/palm"]]) {
      entrarComo(cargo, { ajuste: LIGADAS });
      guardarSessaoDeAntes(cargo, LIGADAS);
      semInternet = true;
      const tela = await abrirOSistema("/app/financeiro");
      expect(tela.rota(), cargo).toBe(destino);
      cleanup();
    }
  });

  it("o F5 depois da atualização não diz que o administrador mudou o acesso: ninguém mudou", async () => {
    entrarComo("caixa", { ajuste: LIGADAS });
    guardarSessaoDeAntes("caixa", LIGADAS);
    await abrirOSistema("/app/pdv");
    await act(async () => { sessao.conferirMeuCadastro(); await new Promise((ok) => setTimeout(ok, 5)); });
    await respirar();
    expect(screen.queryByText(/O administrador mudou o seu acesso/)).toBeNull();
  });
});

describe("o Mais do celular com tudo ligado no banco (rodada 319)", () => {
  const CARTOES = ["PDV", "Cardápio", "Estoque", "Cozinha", "Delivery", "Financeiro", "Relatórios", "Clientes"];
  const DO_CARGO = {
    garcom: ["Cozinha", "Clientes"],
    caixa: ["PDV", "Estoque", "Cozinha", "Delivery", "Relatórios", "Clientes"],
    gerente: CARTOES,
    admin: CARTOES,
  };
  it.each(Object.entries(DO_CARGO))("%s: os cartões são %j, e o botão Configurações é só da gerência", async (cargo, esperados) => {
    entrarComo(cargo, COM_TUDO);
    await abrirOSistema("/palm", CELULAR);
    await act(async () => { fireEvent.click(screen.getByRole("tab", { name: "Mais" })); });
    await respirar();
    const tem = (nome) => screen.queryByRole("button", { name: new RegExp(`^${nome}`) }) !== null;
    expect(CARTOES.filter(tem)).toEqual(esperados);
    expect(tem("Configurações")).toBe(["gerente", "admin"].includes(cargo));
  });
});

// "Transferir comandas" não era lida por ninguém: quem tem a Frente de Caixa transfere,
// com a chave antiga ligada, desligada ou ausente no banco.
describe("transferir itens continua sendo da Frente de Caixa (rodada 319)", () => {
  it.each([["caixa", true], ["caixa", false], ["gerente", false], ["admin", undefined]])("o %s com a chave antiga em %s abre a janela Transferir itens", async (cargo, valor) => {
    const chave = valor === undefined ? {} : { transferir: valor };
    entrarComo(cargo, { ajuste: chave, matriz: { ...getPermissions(cargo), ...chave } });
    banco.pending = [{
      id: "p1", comanda: "3", status: "open", total: 45.9, mesa: null, created_at: ABERTO_HOJE, updated_at: ABERTO_HOJE,
      items: [{ uid: "u1", id: 101, name: "Pizza da casa", qty: 1, price: 45.9, launched_at: ABERTO_HOJE }],
    }];
    await abrirOSistema("/app/pdv");
    await act(async () => { fireEvent.click(screen.getAllByText("3")[0]); });
    await respirar();
    const mesa = screen.queryByRole("button", { name: /Entrar na comanda/ });
    if (mesa) { await act(async () => { fireEvent.click(mesa); }); await respirar(); }
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Transferir" })); });
    expect(screen.getByText("Transferir itens")).toBeInTheDocument();
  });
});
