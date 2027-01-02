// @vitest-environment jsdom
//
// Rodada 341, pedido do dono de 2026-12-30: os manuais abrem para toda a equipe, cada cargo só
// com os dele. O app é o de verdade (provedores, rotas, menu e o Palm); de mentira, só o
// Supabase. As regras estão em regras/cargosDoManual.test.js.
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
import { rotasEstabelecimento } from "@/app/rotas/estabelecimento";
import { filaOffline } from "@/lib/offline/filaApp";
import MODULOS from "@/constants/modulos";
import { getPermissions } from "@/constants/roles";
import { saveSession } from "@/utils/session";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";

const COMPUTADOR = 1280;
const CELULAR = 360;
const HOJE = "2026-12-30T12:00:00.000Z";
const CARGOS = ["garcom", "caixa", "gerente", "admin"];

let banco;
let tenantId;
let assinatura;
let semInternet;
let n = 0;

function entrarComo(cargo, ajuste = null) {
  const token = tokenDe({ tenantId, cargo, authId: "AUTH1" });
  guardarTokenDeTeste(token);
  banco.users = [{ id: 7, name: "Bia Teste", username: "bia", role: cargo, auth_id: "AUTH1", active: true, permissions: ajuste }];
  mockSupabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: token, user: { id: "AUTH1" } } } });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  semInternet = false;
  assinatura = "ativo";
  filaOffline.limpar();
  tenantId = `t-manuais-${++n}`;
  banco = {
    config: [{ key: "caixa_aberto", value: true }, { key: "sessao_aberta_em", value: HOJE }],
    vendas: [{ id: "v1", total: 10, at: HOJE }],
    products: [{ id: 101, name: "Pizza da casa", price: 45.9, category: "Pizzas", active: true }],
  };
  mockSupabase.from.mockImplementation((tabela) => {
    let um = false;
    const b = {};
    for (const m of ["select", "eq", "neq", "is", "order", "limit", "gt", "gte", "lt", "lte", "not", "or", "range", "in", "insert", "update", "delete", "upsert"]) b[m] = vi.fn(() => b);
    b.single = b.maybeSingle = vi.fn(() => { um = true; return b; });
    b.then = (ok, falha) => {
      const linhas = banco[tabela] ?? [];
      const r = semInternet
        ? { data: null, error: { message: "TypeError: Failed to fetch" } }
        : { data: um ? linhas[0] ?? null : linhas, error: null };
      return Promise.resolve(r).then(ok, falha);
    };
    return b;
  });
  mockSupabase.rpc.mockImplementation(async (nome) => ({
    data: { sincronizar_status_assinatura: assinatura, assinatura_atual_ativa: assinatura === "ativo" }[nome] ?? null, error: null,
  }));
  mockBootstrapTenant.mockImplementation(async () => ({
    data: { id: tenantId, nome: "Casa Nova", tema: {}, planoCodigo: "avancado", modulosDisponiveis: Object.values(MODULOS), addonsAtivos: [], assinatura: { status: assinatura, dataVencimento: "2030-01-01" } },
    error: null,
  }));
});

const respirar = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const clicar = async (el) => { await act(async () => { fireEvent.click(el); }); await respirar(); };

let sessao;
function Sonda() {
  sessao = useSessao();
  return null;
}

async function abrirOSistema(endereco, largura = COMPUTADOR) {
  window.innerWidth = largura;
  window.history.replaceState(null, "", endereco.pathname ?? endereco);
  // O Console é outra superfície: aqui só o lugar dele, para a conta da plataforma ter aonde ir.
  const rotas = createMemoryRouter([...rotasEstabelecimento, { path: "/console", element: <p>Console</p> }], { initialEntries: [endereco] });
  await act(async () => { render(<AppProvider><Sonda /><RouterProvider router={rotas} /></AppProvider>); });
  await respirar();
  return { rota: () => rotas.state.location.pathname, ir: async (para) => { await act(async () => { await rotas.navigate(para); }); await respirar(); } };
}

const menu = () => within(screen.getByRole("complementary"));
const itemDoMenu = () => menu().queryByRole("link", { name: "Manuais" });
const titulos = () => screen.queryAllByRole("article").map((a) => within(a).getByRole("button").textContent);
const botao = (nome) => screen.getByRole("button", { name: nome });
const DO_CAIXA = "Abrir o caixa";
const DO_GARCOM = "Lançar um pedido pelo celular";
const DO_ADMINISTRADOR = "Criar um usuário para um funcionário";
const DA_GERENCIA = "Montar combos";
const DE_CADA_UM = {
  garcom: { ve: [DO_GARCOM], naoVe: [DO_CAIXA, DA_GERENCIA, DO_ADMINISTRADOR] },
  caixa: { ve: [DO_CAIXA], naoVe: [DO_GARCOM, DA_GERENCIA, DO_ADMINISTRADOR] },
  gerente: { ve: [DO_CAIXA, DO_GARCOM, DA_GERENCIA], naoVe: [DO_ADMINISTRADOR] },
  admin: { ve: [DO_CAIXA, DO_GARCOM, DA_GERENCIA, DO_ADMINISTRADOR], naoVe: [] },
};
const conferirLista = (cargo) => {
  for (const t of DE_CADA_UM[cargo].ve) expect(titulos(), `${cargo} vê ${t}`).toContain(t);
  for (const t of DE_CADA_UM[cargo].naoVe) expect(titulos(), `${cargo} não vê ${t}`).not.toContain(t);
};

describe("no computador", () => {
  it.each([["garcom", "/app/cozinha"], ["caixa", "/app/pdv"], ["gerente", "/app/pdv"], ["admin", "/app/pdv"]])("o %s tem um item Manuais no menu, que abre os dele", async (cargo, onde) => {
    entrarComo(cargo);
    const tela = await abrirOSistema(onde);
    expect(menu().getAllByRole("link", { name: "Manuais" })).toHaveLength(1);
    await clicar(itemDoMenu());
    expect(tela.rota()).toBe("/app/manuais");
    expect(screen.getByRole("heading", { level: 1, name: "Manuais" })).toBeInTheDocument();
    conferirLista(cargo);
  });

  it.each(CARGOS)("abrindo o endereço direto, o %s também só vê os dele", async (cargo) => {
    entrarComo(cargo);
    const tela = await abrirOSistema("/app/manuais");
    expect(tela.rota()).toBe("/app/manuais");
    conferirLista(cargo);
  });

  it("o cartão Manuais da Gestão leva ao mesmo endereço", async () => {
    entrarComo("gerente");
    const tela = await abrirOSistema("/app/admin");
    await clicar(within(document.querySelector(".admin-view")).getByText("Manuais"));
    expect(tela.rota()).toBe("/app/manuais");
    conferirLista("gerente");
  });

  // Ajuste da revisão: com um manual aberto, o toque em "Manuais" não fazia nada.
  it("com um manual aberto, tocar em Manuais no menu volta à lista, do começo e sem a busca", async () => {
    entrarComo("caixa");
    const tela = await abrirOSistema("/app/manuais");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "gaveta" } });
    await clicar(botao("Fechar o caixa e conferir a gaveta"));
    expect(screen.queryByRole("searchbox")).toBeNull();
    // Quem está no fim do artigo volta ao alto da lista, e não ao meio dela.
    const rolagem = () => document.querySelector(".pagina-dos-manuais");
    rolagem().scrollTop = 900;
    await clicar(itemDoMenu());
    expect(rolagem().scrollTop).toBe(0);
    expect(tela.rota()).toBe("/app/manuais");
    expect(screen.getByRole("heading", { level: 1, name: "Manuais" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveValue("");
    conferirLista("caixa");
    // O "Voltar aos manuais" continua devolvendo a busca como estava.
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "gaveta" } });
    await clicar(botao("Fechar o caixa e conferir a gaveta"));
    await clicar(botao("Voltar aos manuais"));
    expect(screen.getByRole("searchbox")).toHaveValue("gaveta");
  });

  it("do manual se vai à tela, e a seção da Gestão já vem aberta", async () => {
    entrarComo("garcom");
    const tela = await abrirOSistema("/app/manuais");
    await clicar(botao("Usar o painel de produção da cozinha"));
    await clicar(botao("Ir para Cozinha"));
    expect(tela.rota()).toBe("/app/cozinha");
    cleanup();

    entrarComo("admin");
    const outra = await abrirOSistema("/app/manuais");
    await clicar(botao("Cadastrar fornecedores"));
    await clicar(botao("Ir para Fornecedores"));
    expect(outra.rota()).toBe("/app/admin");
    expect(screen.getByText("Contatos e cadastro de fornecedores")).toBeInTheDocument();
  });

  it("funciona sem internet: o conteúdo já vem no app", async () => {
    entrarComo("caixa");
    saveSession({ id: 7, name: "Bia Teste", username: "bia", role: "caixa", auth_id: "AUTH1", active: true, permissions: getPermissions("caixa") });
    semInternet = true;
    await abrirOSistema("/app/manuais");
    conferirLista("caixa");
    await clicar(botao(DO_CAIXA));
    expect(screen.getByRole("heading", { level: 1, name: DO_CAIXA })).toBeInTheDocument();
  });
});

describe("o endereço dos manuais não muda o resto do sistema", () => {
  it.each(CARGOS)("não é a tela inicial do %s", async (cargo) => {
    for (const largura of [COMPUTADOR, CELULAR]) {
      entrarComo(cargo);
      const tela = await abrirOSistema("/app", largura);
      expect(tela.rota(), `${largura}`).toBe(largura === CELULAR || cargo === "garcom" ? "/palm" : "/app/pdv");
      cleanup();
    }
  });

  it("quem não tem nenhuma tela continua lendo isso, sem o item no menu e sem voltas", async () => {
    for (const cargo of ["garcom", "gerente"]) for (const endereco of ["/app", "/app/manuais"]) {
      entrarComo(cargo, Object.fromEntries(Object.keys(getPermissions("admin")).map((k) => [k, false])));
      const tela = await abrirOSistema(endereco);
      // O gerente sem permissão nenhuma ainda abre o Delivery, pelo cargo (rodada 291).
      if (cargo === "gerente") { cleanup(); continue; }
      expect(screen.getByText("Você ainda não tem acesso a nenhuma tela")).toBeInTheDocument();
      expect(tela.rota()).toBe(endereco);
      expect(itemDoMenu()).toBeNull();
      expect(titulos()).toEqual([]);
      cleanup();
    }
  });

  it("com a assinatura bloqueada, os manuais também esperam", async () => {
    assinatura = "bloqueado";
    entrarComo("caixa");
    await abrirOSistema("/app/manuais");
    expect(titulos()).toEqual([]);
    expect(screen.queryByRole("heading", { level: 1, name: "Manuais" })).toBeNull();
  });

  it("a conta da plataforma e um cargo que o sistema não conhece não leem nada", async () => {
    for (const cargo of ["plataforma", "estagiario"]) for (const naAba of [false, true]) {
      entrarComo(cargo);
      // Com a sessão já na aba, a pessoa entra no app sem passar pelo login.
      if (naAba) saveSession({ id: 7, name: "Bia Teste", username: "bia", role: cargo, auth_id: "AUTH1", active: true, permissions: getPermissions(cargo) });
      await abrirOSistema("/app/manuais");
      expect(titulos(), cargo).toEqual([]);
      expect(screen.queryByRole("link", { name: "Manuais" }), cargo).toBeNull();
      expect(screen.queryByRole("heading", { name: "Manuais" }), cargo).toBeNull();
      cleanup();
      window.sessionStorage.clear();
    }
  });

  it("sem login, vai para a entrada", async () => {
    mockSupabase.auth.getSession.mockResolvedValue({ data: { session: null } });
    const tela = await abrirOSistema("/app/manuais");
    expect(tela.rota()).toBe("/login");
  });

  // Só os Manuais abrem pedindo só o login. Uma tela nova sem permissão reprova aqui.
  it("é o único endereço do app sem permissão, e por ele só abre a página dos manuais", () => {
    const { children } = rotasEstabelecimento.find((r) => r.path === "/app");
    const semPermissao = children.filter((r) => !r.index && ![].concat(r.element.props.requiredPermission ?? []).length).map((r) => r.path);
    expect(semPermissao).toEqual(["manuais"]);
    const pagina = children.find((r) => r.path === "manuais").element.props.children;
    expect(pagina.type.name).toBe("PaginaDosManuais");
    expect(pagina.props).toEqual({});
  });
});

describe("trocar de pessoa ou de cargo", () => {
  it("quem entra depois não cai nos manuais de quem saiu: vai para a tela inicial do cargo", async () => {
    entrarComo("admin");
    const tela = await abrirOSistema("/app/manuais");
    await clicar(botao(DO_ADMINISTRADOR));
    await act(async () => { await sessao.logout(); });
    await respirar();
    expect(tela.rota()).toBe("/login");

    entrarComo("garcom");
    mockSupabase.auth.signInWithPassword.mockResolvedValue({ data: { user: { id: "AUTH1" }, session: { access_token: tokenDe({ tenantId, cargo: "garcom", authId: "AUTH1" }) } }, error: null });
    fireEvent.change(screen.getByPlaceholderText("Digite seu usuário"), { target: { value: "bia" } });
    fireEvent.change(screen.getByPlaceholderText("Digite sua senha"), { target: { value: "SenhaCerta#123" } });
    await clicar(screen.getByRole("button", { name: /^Entrar/ }));
    expect(sessao.currentUser.role).toBe("garcom");
    expect(tela.rota()).toBe("/palm");
    await tela.ir("/app/manuais");
    conferirLista("garcom");
  });

  it("o cargo mudado com o manual do caixa aberto: some o artigo, e a lista é a do cargo novo", async () => {
    entrarComo("gerente");
    const tela = await abrirOSistema("/app/manuais");
    await clicar(botao(DO_CAIXA));
    expect(screen.getByRole("heading", { level: 1, name: DO_CAIXA })).toBeInTheDocument();

    banco.users[0].role = "garcom";
    await act(async () => { sessao.conferirMeuCadastro(); await new Promise((ok) => setTimeout(ok, 5)); });
    await respirar();
    expect(sessao.currentUser.role).toBe("garcom");
    expect(tela.rota()).toBe("/app/manuais");
    expect(screen.queryByRole("heading", { level: 1, name: DO_CAIXA })).toBeNull();
    conferirLista("garcom");
  });
});

// Ajuste da revisão: a seção era escolhida uma vez, ao montar, com as permissões guardadas na
// aba, e a tela recarregada ficava numa seção que o cadastro já não libera.
describe("a Gestão recarregada numa seção", () => {
  const SECAO = "Contatos e cadastro de fornecedores";
  const GRADE = "Selecione uma área para gerenciar";
  /** Recarrega /app/admin na seção Fornecedores: a aba guarda uma permissão, o cadastro diz outra. */
  async function recarregar({ naAba, noCadastro }) {
    entrarComo("gerente", { configuracoes: noCadastro });
    saveSession({ id: 7, name: "Bia Teste", username: "bia", role: "gerente", auth_id: "AUTH1", active: true, permissions: { ...getPermissions("gerente"), configuracoes: naAba } });
    const vistos = [];
    const olho = new MutationObserver(() => vistos.push(document.querySelector(".admin-view__conteudo")?.textContent ?? ""));
    olho.observe(document.body, { childList: true, subtree: true, characterData: true });
    const tela = await abrirOSistema({ pathname: "/app/admin", state: { secao: "fornecedores" } });
    olho.disconnect();
    expect(tela.rota()).toBe("/app/admin");
    return { mostrouAGrade: vistos.some((texto) => texto.includes("Notas Emitidas")), vistos };
  }

  it("quem perdeu a permissão cai na grade, sem a seção", async () => {
    await recarregar({ naAba: true, noCadastro: false });
    expect(sessao.currentUser.permissions.configuracoes).toBe(false);
    expect(screen.getByText(GRADE)).toBeInTheDocument();
    expect(screen.queryByText(SECAO)).toBeNull();
    expect(screen.queryByRole("button", { name: /novo fornecedor/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Voltar" })).toBeNull();
  });

  it.each([["que a aba já sabia", true], ["que a aba ainda não sabia", false]])("quem tem a permissão, %s, fica na seção, e a grade não pisca antes", async (_qual, naAba) => {
    const { mostrouAGrade, vistos } = await recarregar({ naAba, noCadastro: true });
    expect(screen.getByText(SECAO)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /novo fornecedor/i })).toBeInTheDocument();
    expect(vistos.length).toBeGreaterThan(0);
    expect(mostrouAGrade).toBe(false);
  });
});

describe("no celular", () => {
  async function abrirOMais(cargo, ajuste) {
    entrarComo(cargo, ajuste);
    const tela = await abrirOSistema("/palm", CELULAR);
    await clicar(screen.getByRole("tab", { name: "Mais" }));
    return tela;
  }
  const cartao = () => botao(/^Manuais/);

  it.each(CARGOS)("o %s tem o cartão Manuais na aba Mais, e abre os dele sem sair do Palm", async (cargo) => {
    const tela = await abrirOMais(cargo);
    expect(cartao()).not.toHaveTextContent(/melhor no computador/);
    await clicar(cartao());
    expect(await screen.findByRole("heading", { level: 1, name: "Manuais" })).toBeInTheDocument();
    expect(tela.rota()).toBe("/palm");
    conferirLista(cargo);
    await clicar(botao("Voltar"));
    expect(screen.getByRole("heading", { level: 1, name: "Módulos" })).toBeInTheDocument();
  });

  it("“Voltar aos manuais” volta à lista, e “Ir para” abre a tela do celular, como o cartão dela", async () => {
    const tela = await abrirOMais("garcom");
    await clicar(cartao());
    await screen.findByRole("heading", { level: 1, name: "Manuais" });
    await clicar(botao(DO_GARCOM));
    await clicar(botao("Voltar aos manuais"));
    expect(titulos()).toHaveLength(10);

    await clicar(botao("Usar o painel de produção da cozinha"));
    await clicar(botao("Ir para Cozinha"));
    expect(await screen.findByRole("heading", { level: 1, name: "Cozinha" })).toBeInTheDocument();
    expect(tela.rota()).toBe("/palm");
    await clicar(botao("Voltar"));
    expect(screen.getByRole("heading", { level: 1, name: "Módulos" })).toBeInTheDocument();
  });

  /** Do "Mais" ao fim de um manual, e o toque no botão da tela. */
  async function abrirOFim(cargo, titulo, ajuste) {
    const tela = await abrirOMais(cargo, ajuste);
    await clicar(cartao());
    await screen.findByRole("heading", { level: 1, name: "Manuais" });
    await clicar(botao(titulo));
    return tela;
  }
  const CONVITE = "Agora é só abrir a tela e seguir os passos.";
  const NO_COMPUTADOR = "Este passo a passo é feito na tela do computador.";

  // Ajuste da revisão: a versão do celular da Frente de Caixa é o PDV rápido, que não fecha o
  // caixa. O manual terminava nela.
  it("fechar o caixa não termina no PDV rápido: o fim diz que é no computador, e o botão abre a tela que ele ensina", async () => {
    const tela = await abrirOFim("caixa", "Fechar o caixa e conferir a gaveta");
    expect(screen.getByText(NO_COMPUTADOR)).toBeInTheDocument();
    expect(screen.queryByText(CONVITE)).toBeNull();
    const ir = botao("Ir para Frente de Caixa");
    expect(ir).toHaveAccessibleDescription("melhor no computador");
    await clicar(ir);
    expect(tela.rota()).toBe("/app/pdv");
    expect(screen.queryByText("PDV rápido")).toBeNull();
    await clicar(botao("Abrir menu"));
    expect(menu().getByRole("button", { name: /Fechar Caixa/ })).toBeInTheDocument();
  });

  it("vender no balcão pelo celular termina no PDV rápido, sem sair do Palm", async () => {
    const tela = await abrirOFim("caixa", "Vender no balcão pelo celular");
    expect(screen.getByText(CONVITE)).toBeInTheDocument();
    expect(screen.queryByText(/no computador/)).toBeNull();
    await clicar(botao("Ir para PDV"));
    expect(await screen.findByRole("heading", { level: 1, name: "PDV rápido" })).toBeInTheDocument();
    expect(tela.rota()).toBe("/palm");
  });

  it.each([
    ["gerente", "Lançar uma conta a pagar ou a receber", "Ir para Financeiro", "/app/financeiro"],
    ["gerente", "Cadastrar e editar um produto", "Ir para Cadastro Produtos", "/app/produtos"],
    ["caixa", "Cadastrar e editar um cliente", "Ir para Clientes", "/app/clientes"],
    ["admin", "Criar um usuário para um funcionário", "Ir para Configurações", "/app/configuracoes"],
  ])("o %s, em “%s”: a versão do celular não faz, e o botão abre a do computador, com o aviso", async (cargo, titulo, ir, rota) => {
    const tela = await abrirOFim(cargo, titulo);
    expect(screen.getByText(NO_COMPUTADOR)).toBeInTheDocument();
    expect(botao(ir)).toHaveAccessibleDescription("melhor no computador");
    await clicar(botao(ir));
    expect(tela.rota()).toBe(rota);
  });

  it("Configurações abre a versão do celular quando ela faz o que o manual ensina", async () => {
    const tela = await abrirOFim("admin", "Ligar o Radar de oportunidades do garçom");
    expect(screen.getByText(CONVITE)).toBeInTheDocument();
    await clicar(botao("Ir para Configurações"));
    expect(await screen.findByRole("heading", { level: 1, name: "Configurações" })).toBeInTheDocument();
    expect(tela.rota()).toBe("/palm");
  });

  // A tela que só existe no computador também tira a pessoa do Palm, e o cartão do Mais avisaria.
  it.each([
    ["admin", {}, "Cadastrar fornecedores", "Ir para Fornecedores", "/app/admin"],
    ["caixa", { relatorio: true }, "Consultar e reimprimir as notas emitidas", "Ir para Notas Emitidas", "/app/notas-fiscais"],
    ["caixa", { relatorio: true }, "Ver o resumo do dia no Painel", "Ir para Painel", "/app/dashboard"],
  ])("o %s com %o, em “%s”: a tela só existe no computador, e o aviso é o mesmo", async (cargo, ajuste, titulo, ir, rota) => {
    const tela = await abrirOFim(cargo, titulo, ajuste);
    expect(screen.getByText(NO_COMPUTADOR)).toBeInTheDocument();
    expect(botao(ir)).toHaveAccessibleDescription("melhor no computador");
    await clicar(botao(ir));
    expect(tela.rota()).toBe(rota);
    if (rota === "/app/admin") expect(screen.getByText("Contatos e cadastro de fornecedores")).toBeInTheDocument();
  });

  it("o pedido que o caixa montava no celular continua lá depois de abrir a tela do computador", async () => {
    entrarComo("caixa");
    const tela = await abrirOSistema("/palm", CELULAR);
    await clicar(botao(/Pizza da casa/));
    const carrinho = () => botao("Abrir carrinho do pedido");
    expect(carrinho()).toHaveTextContent("1 item");
    await clicar(screen.getByRole("tab", { name: "Mais" }));
    await clicar(cartao());
    await screen.findByRole("heading", { level: 1, name: "Manuais" });
    await clicar(botao("Fechar o caixa e conferir a gaveta"));
    await clicar(botao("Ir para Frente de Caixa"));
    expect(tela.rota()).toBe("/app/pdv");
    await tela.ir("/palm");
    expect(carrinho()).toHaveTextContent("1 item");
  });

  it("no computador nada muda: o convite de sempre, sem aviso, e o manual do celular sem botão", async () => {
    entrarComo("caixa");
    await abrirOSistema("/app/manuais");
    await clicar(botao("Fechar o caixa e conferir a gaveta"));
    expect(screen.getByText(CONVITE)).toBeInTheDocument();
    expect(screen.queryByText("melhor no computador")).toBeNull();
    await clicar(botao("Voltar aos manuais"));
    await clicar(botao("Vender no balcão pelo celular"));
    expect(screen.queryByRole("button", { name: /^Ir para/ })).toBeNull();
  });
});
