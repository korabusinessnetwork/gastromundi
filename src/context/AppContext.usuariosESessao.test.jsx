// @vitest-environment jsdom
//
// Rodada 297: usuários e sessão. O AppProvider, a rota protegida e a tela de
// login são os de verdade; só o Supabase é falso (o banco em memória da rodada
// 235, com a matriz "Permissões por cargo" do estabelecimento A).
//
// g17: recarregar a página não apaga a permissão dada pela matriz, nem abre por
//      um instante a tela que a matriz tirou.
// g21: quem perde o cargo de administrador estando logado deixa de ver as telas
//      de administrador sem recarregar: na renovação do token e quando uma
//      gravação volta recusada por permissão, a sessão relê o próprio cadastro.
// g28: a conta da plataforma, que não tem estabelecimento, não manda linha para
//      o histórico de operadores (o banco recusava com 403).
// Ajuste da revisão: a gravação recusada numa aba com o token de outra conta não
//      derruba a outra conta; a matriz que a carga não leu não vira o padrão de
//      fábrica; a sessão que abriu sem internet relê o cadastro quando o aparelho
//      reconecta; a edição que tenta mudar o login é recusada sem ir ao banco.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, screen, cleanup } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";

vi.mock("@/lib/supabase", async () => ({ supabase: (await import("./bancoDaTrocaDeLogin")).supabaseFalso }));
vi.mock("@/features/console/regras/consoleHost", async (original) => ({ ...(await original()), consoleAtivo: () => false }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));

import { AppProvider, useSessao } from "./AppContext";
import LoginPage from "@/pages/LoginPage";
import PrivateRoute from "@/routes/PrivateRoute";
import { filaOffline } from "@/lib/offline/filaApp";
import { banco, A, B, CHAVE_TOKEN, criarToken } from "./bancoDaTrocaDeLogin";
import { CHAVE_ATIVIDADE } from "@/utils/session";

const respirar = async (vezes = 10) => { for (let i = 0; i < vezes; i++) await act(async () => {}); };
const esperarUmTurno = () => act(async () => { await new Promise((ok) => { setTimeout(ok, 5); }); });

// Toda tela que chegou a ser desenhada, em ordem: a tela que a pessoa não pode
// abrir não pode aparecer nem por um instante.
let vistas = [];
function Tela({ nome }) {
  vistas.push(nome);
  const { currentUser } = useSessao();
  return <p>{nome} de {currentUser?.name} ({currentUser?.role})</p>;
}

const sessao = { atual: null };
function Sonda() {
  sessao.atual = useSessao();
  return null;
}

const protegida = (caminho, permissao, nome) => ({
  path: caminho,
  element: <PrivateRoute requiredPermission={permissao}><Tela nome={nome} /></PrivateRoute>,
});

async function abrir(caminho) {
  const router = createMemoryRouter([
    { path: "/login", element: <LoginPage /> },
    { path: "/console", element: <Tela nome="Console" /> },
    { path: "/app", element: <PrivateRoute><Tela nome="Início" /></PrivateRoute> },
    protegida("/app/pdv", "pdv", "Frente de Caixa"),
    protegida("/app/relatorio", "relatorio", "Relatório"),
    protegida("/app/cozinha", "cozinha", "Cozinha"),
    protegida("/app/configuracoes", "configuracoes", "Configurações"),
    protegida("/palm", "palm", "Palm"),
  ], { initialEntries: [caminho] });
  let tela;
  await act(async () => { tela = render(<AppProvider><Sonda /><RouterProvider router={router} /></AppProvider>); });
  await respirar();
  return { router, tela };
}

async function entrar(login) {
  let r;
  await act(async () => { r = await sessao.atual.login(login, "SenhaCerta#123"); });
  await respirar();
  return r;
}

/** Recarregar a página: o que está em memória some, o que está no navegador fica. */
async function recarregar(app, caminho) {
  app.tela.unmount();
  vistas = [];
  return abrir(caminho);
}

/** Outra aba: o token do navegador é o mesmo, a sessão da aba não. */
async function abrirOutraAba(app, caminho) {
  app.tela.unmount();
  window.sessionStorage.clear();
  vistas = [];
  return abrir(caminho);
}

const ir = async (app, caminho) => { await act(async () => { await app.router.navigate(caminho); }); await respirar(); };
const ondeEsta = (app) => app.router.state.location.pathname;
/** Espera o pedido chegar ao banco e ficar preso, para responder por ele. */
const quandoChegar = async (presa) => { for (let i = 0; i < 50 && presa.quantas() === 0; i++) await Promise.resolve(); };
const operatorLogs = () => banco.gravacoes.filter((g) => g.tabela === "operator_logs");

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  banco.reiniciar();
  vistas = [];
  sessao.atual = null;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("recarregar a página com permissão dada pela matriz por cargo (rodada 297, g17)", () => {
  // A matriz do A dá Relatórios ao garçom, que de fábrica não tem.
  it("o F5 na tela liberada pela matriz continua nela", async () => {
    let app = await abrir("/login");
    expect(await entrar("garcom-a")).toEqual({ ok: true });
    await ir(app, "/app/relatorio");
    expect(screen.getByText("Relatório de Garçom do A (garcom)")).toBeTruthy();

    app = await recarregar(app, "/app/relatorio");

    expect(ondeEsta(app)).toBe("/app/relatorio");
    expect(screen.getByText("Relatório de Garçom do A (garcom)")).toBeTruthy();
    expect(vistas).not.toContain("Palm");
  });

  it("digitar o endereço numa aba nova, sem a sessão guardada na aba, também abre", async () => {
    let app = await abrir("/login");
    await entrar("garcom-a");

    // A carga do estabelecimento demora, como na rede de verdade.
    const presa = banco.prender("products");
    app = await abrirOutraAba(app, "/app/relatorio");
    await act(async () => { presa.soltar(); });
    await respirar();

    expect(ondeEsta(app)).toBe("/app/relatorio");
    expect(screen.getByText("Relatório de Garçom do A (garcom)")).toBeTruthy();
    expect(vistas).not.toContain("Palm");
  });

  it("a permissão que a matriz deu depois do login aparece no F5, sem mandar para outra tela antes", async () => {
    banco.tabelas[A].role_permissions = [];
    let app = await abrir("/login");
    await entrar("garcom-a");
    expect(sessao.atual.currentUser.permissions.relatorio).toBe(false);

    // O administrador liga Relatórios para o garçom em outro aparelho.
    banco.tabelas[A].role_permissions = [{ role: "garcom", permissions: { palm: true, relatorio: true } }];
    app = await recarregar(app, "/app/relatorio");

    expect(ondeEsta(app)).toBe("/app/relatorio");
    expect(vistas).not.toContain("Palm");
  });

  it("a tela que a matriz tirou não aparece nem por um instante ao abrir", async () => {
    // A matriz tira a Cozinha do garçom, que de fábrica tem.
    banco.tabelas[A].role_permissions = [{ role: "garcom", permissions: { palm: true, cozinha: false } }];
    let app = await abrir("/login");
    await entrar("garcom-a");

    const presa = banco.prender("products");
    app = await abrirOutraAba(app, "/app/cozinha");
    await act(async () => { presa.soltar(); });
    await respirar();

    expect(vistas).not.toContain("Cozinha");
    expect(ondeEsta(app)).toBe("/palm");
  });

  it("enquanto a carga não termina, a rota espera em vez de mandar para outra tela", async () => {
    banco.tabelas[A].role_permissions = [];
    let app = await abrir("/login");
    await entrar("garcom-a");
    banco.tabelas[A].role_permissions = [{ role: "garcom", permissions: { palm: true, relatorio: true } }];

    const presa = banco.prender("products");
    app = await recarregar(app, "/app/relatorio");
    // A sessão já foi relida, com a matriz: a tela abre mesmo com a carga presa.
    expect(ondeEsta(app)).toBe("/app/relatorio");
    expect(screen.getByText("Relatório de Garçom do A (garcom)")).toBeTruthy();
    await act(async () => { presa.soltar(); });
    await respirar();
    expect(ondeEsta(app)).toBe("/app/relatorio");
    expect(vistas).not.toContain("Palm");
  });
});

describe("quem perde o cargo de administrador estando logado (rodada 297, g21)", () => {
  const rebaixarAdminDoB = () => { banco.tabelas[B].users[0].role = "gerente"; };

  it("na renovação do token, a sessão relê o cadastro e tira as telas de administrador", async () => {
    const app = await abrir("/login");
    await entrar("admin-b");
    await ir(app, "/app/configuracoes");
    expect(screen.getByText("Configurações de Admin do B (admin)")).toBeTruthy();

    rebaixarAdminDoB();
    await act(async () => { banco.renovar(); });
    await esperarUmTurno();
    await respirar();

    expect(sessao.atual.currentUser.role).toBe("gerente");
    expect(sessao.atual.currentUser.permissions.configuracoes).toBe(false);
    expect(sessao.atual.users.find((u) => u.id === 50)?.role).toBe("gerente");
    expect(ondeEsta(app)).not.toBe("/app/configuracoes");
    expect(screen.queryByText(/Configurações de Admin do B/)).toBeNull();
  });

  it("a gravação recusada por permissão relê o cadastro na hora, sem esperar a renovação", async () => {
    const app = await abrir("/login");
    await entrar("admin-b");
    await ir(app, "/app/configuracoes");
    rebaixarAdminDoB();

    const presa = banco.prender("gravar:role_permissions");
    let resposta;
    await act(async () => {
      const salvando = sessao.atual.salvarPermissoesCargo("caixa", { pdv: true });
      await quandoChegar(presa);
      presa.soltarCom({ data: null, error: { code: "42501", message: "new row violates row-level security policy" } });
      resposta = await salvando;
    });
    await esperarUmTurno();
    await respirar();

    expect(resposta.error.code).toBe("42501");
    expect(sessao.atual.currentUser.role).toBe("gerente");
    expect(ondeEsta(app)).not.toBe("/app/configuracoes");
  });

  it("a edição de usuário que volta sem linha nenhuma também relê o cadastro", async () => {
    await abrir("/login");
    await entrar("admin-b");
    rebaixarAdminDoB();

    const presa = banco.prender("gravar:users");
    await act(async () => {
      const salvando = sessao.atual.updateUser(50, { name: "Admin do B" });
      await quandoChegar(presa);
      presa.soltarCom({ data: [], error: null });
      await salvando;
    });
    await esperarUmTurno();
    await respirar();

    expect(sessao.atual.currentUser.role).toBe("gerente");
  });

  it("na renovação, o cadastro desligado em outro aparelho leva ao login", async () => {
    await abrir("/login");
    await entrar("gerente-a");
    banco.tabelas[A].users[0].active = false;

    await act(async () => { banco.renovar(); });
    await esperarUmTurno();
    await respirar();

    expect(sessao.atual.currentUser).toBeNull();
  });

  it("a renovação sem mudança nenhuma não mexe em quem está logado nem na tela", async () => {
    const app = await abrir("/login");
    await entrar("admin-b");
    await ir(app, "/app/configuracoes");

    await act(async () => { banco.renovar(); });
    await esperarUmTurno();
    await respirar();

    expect(sessao.atual.currentUser.role).toBe("admin");
    expect(ondeEsta(app)).toBe("/app/configuracoes");
  });

  it("a renovação sem mudança não troca quem está logado nem a lista, e nada redesenha à toa", async () => {
    const app = await abrir("/login");
    await entrar("admin-b");
    await ir(app, "/app/configuracoes");
    const antes = { quem: sessao.atual.currentUser, lista: sessao.atual.users };

    await act(async () => { banco.renovar(); });
    await esperarUmTurno();
    await respirar();

    expect(sessao.atual.currentUser).toBe(antes.quem);
    expect(sessao.atual.users).toBe(antes.lista);
  });

  it("a releitura que chega depois de a pessoa sair não religa a sessão", async () => {
    await abrir("/login");
    await entrar("admin-b");
    const presa = banco.prender("users");
    await act(async () => { banco.renovar(); });
    await esperarUmTurno();
    await act(async () => { await sessao.atual.logout(); });
    await respirar();
    await act(async () => { presa.soltar(); });
    await respirar();

    expect(sessao.atual.currentUser).toBeNull();
  });
});

describe("a releitura com a matriz por cargo fora do ar (ajuste 1 da revisão da rodada 297)", () => {
  // O banco responde o cadastro, mas a leitura da matriz falha (a internet que
  // acabou de voltar, ainda instável). As permissões montadas pelo padrão do
  // cargo não valem como a matriz do estabelecimento.
  const matrizForaDoAr = () => { banco.erros.role_permissions = { code: "57014", message: "canceling statement due to statement timeout" }; };
  const renovarEEsperar = async () => {
    await act(async () => { banco.renovar(); });
    await esperarUmTurno();
    await respirar();
  };

  it("a renovação com a matriz fora do ar mantém a tela que a matriz liberou", async () => {
    const app = await abrir("/login");
    await entrar("garcom-a");
    await ir(app, "/app/relatorio");
    const antes = sessao.atual.currentUser;

    matrizForaDoAr();
    await renovarEEsperar();

    expect(sessao.atual.currentUser.permissions.relatorio).toBe(true);
    expect(sessao.atual.currentUser).toBe(antes);
    expect(ondeEsta(app)).toBe("/app/relatorio");
    expect(vistas).not.toContain("Palm");
  });

  it("a renovação com a matriz fora do ar não devolve o acesso que a matriz tirou", async () => {
    banco.tabelas[A].role_permissions = [{ role: "garcom", permissions: { palm: true, cozinha: false } }];
    await abrir("/login");
    await entrar("garcom-a");
    expect(sessao.atual.currentUser.permissions.cozinha).toBe(false);

    matrizForaDoAr();
    await renovarEEsperar();

    expect(sessao.atual.currentUser.permissions.cozinha).toBe(false);
    expect(sessao.atual.users.find((u) => u.id === 2)?.permissions.cozinha).toBe(false);
  });

  it("o cargo que mudou com a matriz fora do ar usa a matriz já carregada do estabelecimento", async () => {
    await abrir("/login");
    await entrar("gerente-a");
    // O administrador passa o gerente para garçom em outro aparelho. No A, a
    // matriz dá Relatórios ao garçom, que de fábrica não tem.
    banco.tabelas[A].users[0].role = "garcom";

    matrizForaDoAr();
    await renovarEEsperar();

    expect(sessao.atual.currentUser.role).toBe("garcom");
    expect(sessao.atual.currentUser.permissions.relatorio).toBe(true);
    expect(sessao.atual.currentUser.permissions.pdv).toBe(false);
  });

  it("com a matriz de volta, a renovação seguinte aplica o que mudou nela", async () => {
    await abrir("/login");
    await entrar("garcom-a");
    matrizForaDoAr();
    await renovarEEsperar();

    banco.erros = {};
    banco.tabelas[A].role_permissions = [{ role: "garcom", permissions: { palm: true, relatorio: false } }];
    await renovarEEsperar();

    expect(sessao.atual.currentUser.permissions.relatorio).toBe(false);
  });
});

describe("o login não muda depois de criado, nem pela sessão (ajuste 1 da revisão da rodada 297, g16)", () => {
  const edicoesDeUsuario = () => banco.gravacoes.filter((g) => g.tabela === "users" && g.operacao === "update");

  it("a edição que tenta mudar o login é recusada com a frase, sem ir ao banco", async () => {
    await abrir("/login");
    await entrar("admin-b");

    let resposta;
    await act(async () => { resposta = await sessao.atual.updateUser(50, { name: "Outro nome", username: "outro-login" }); });
    await respirar();

    // Antes do ajuste da revisão, o login saía do pedido sem aviso e o resto ia
    // ao banco; só com o login, o pedido ia vazio e voltava como sucesso.
    expect(resposta.error?.message).toBe("O login não muda depois de criado. Para outro login, crie outro usuário.");
    expect(edicoesDeUsuario()).toEqual([]);
    expect(sessao.atual.users.find((u) => u.id === 50)?.name).toBe("Admin do B");
    expect(sessao.atual.currentUser.username).toBe("admin-b");
  });

  it("a edição sem nada para gravar devolve erro, sem ir ao banco", async () => {
    await abrir("/login");
    await entrar("admin-b");

    let resposta;
    await act(async () => { resposta = await sessao.atual.updateUser(50, { id: 50 }); });

    expect(resposta.error?.message).toBe("Nada para gravar nesta edição.");
    expect(edicoesDeUsuario()).toEqual([]);
  });

  it("a edição do nome, do cargo e dos acessos continua gravando", async () => {
    await abrir("/login");
    await entrar("admin-b");

    let resposta;
    await act(async () => { resposta = await sessao.atual.updateUser(50, { name: "Admin do B", role: "admin", permissions: null }); });

    expect(resposta.error).toBeNull();
    expect(edicoesDeUsuario().map((g) => g.linha)).toEqual([{ name: "Admin do B", role: "admin", permissions: null }]);
  });

  it("o cadastro novo continua gravando o login", async () => {
    await abrir("/login");
    await entrar("admin-b");

    await act(async () => { await sessao.atual.addUser({ name: "Caixa do B", username: "caixa.b", role: "caixa", active: true, permissions: null }); });

    const gravada = banco.gravacoes.find((g) => g.tabela === "users" && g.operacao === "insert");
    expect(gravada.linha.username).toBe("caixa.b");
  });
});

describe("a conta da plataforma e o histórico de operadores (rodada 297, g28)", () => {
  it("entrar e sair com a conta da plataforma não manda nada para o histórico", async () => {
    await abrir("/login");
    expect(await entrar("plataforma")).toEqual({ ok: true });
    expect(sessao.atual.currentUser.role).toBe("plataforma");
    await act(async () => { await sessao.atual.logout(); });
    await respirar();

    expect(operatorLogs()).toEqual([]);
  });

  it("quem trabalha no estabelecimento continua indo para o histórico ao entrar e sair", async () => {
    await abrir("/login");
    await entrar("gerente-a");
    await act(async () => { await sessao.atual.logout(); });
    await respirar();

    expect(operatorLogs().map((g) => [g.linha.action_type, g.tenant])).toEqual([["auth:login", A], ["auth:logout", A]]);
  });
});

// A RLS de users como no banco (users_select_self e users_select_admin): quem não
// é administrador pelo token lê só a própria linha.
function rlsDeUsers(estabelecimento) {
  const linhas = banco.tabelas[estabelecimento].users;
  Object.defineProperty(banco.tabelas[estabelecimento], "users", {
    configurable: true,
    get() {
      const eu = banco.quem();
      if (!eu) return [];
      return eu.cargo === "admin" ? linhas : linhas.filter((l) => l.auth_id === eu.sub);
    },
  });
}

/** Grava `recusa` como resposta da gravação em `alvo` feita por `gravar`. */
async function gravarRecusada(alvo, recusa, gravar) {
  await act(async () => {
    if (!alvo) { gravar(); return; }
    const presa = banco.prender(alvo);
    const gravando = gravar();
    for (let i = 0; i < 60 && presa.quantas() === 0; i++) await Promise.resolve();
    presa.soltarCom(recusa);
    await gravando;
  });
  for (let i = 0; i < 2; i++) { await esperarUmTurno(); await respirar(); }
}

describe("a gravação recusada numa aba com o token de outra conta (ajuste da revisão da rodada 297, B-1 e A-1)", () => {
  // Outra aba do mesmo navegador entrou com outra conta do mesmo estabelecimento.
  // Esta aba continua com quem estava nela (rodada 235), e o token guardado, que é
  // um só para todas as abas, passa a ser o da outra conta. A gravação daqui vai
  // com ele e o banco recusa; a releitura do cadastro não acha a linha de quem
  // está aqui (a RLS mostra ao outro só a própria) e não pode concluir nada disso.
  const RECUSA_DA_RLS = { code: "42501", message: "new row violates row-level security policy" };
  const CAMINHOS = [
    ["salvar a matriz por cargo", "gravar:role_permissions", { data: null, error: RECUSA_DA_RLS }, (s) => s.salvarPermissoesCargo("caixa", { pdv: true })],
    ["editar um usuário (sem linha)", "gravar:users", { data: [], error: null }, (s) => s.updateUser(2, { name: "Outro nome" })],
    ["excluir um usuário (sem linha)", "gravar:users", { data: [], error: null }, (s) => s.removeUser(2)],
    ["criar um usuário", "gravar:users", { data: null, error: RECUSA_DA_RLS }, (s) => s.addUser({ name: "Novo", username: "novo", role: "garcom" })],
    ["a função do servidor (criar a conta, trocar a senha, excluir)", null, null, (s) => s.conferirMeuCadastro()],
  ];

  for (const [caminho, alvo, recusa, gravar] of CAMINHOS) {
    it(`${caminho}: o garçom da outra aba continua com o login, em todos os aparelhos, e esta aba fica`, async () => {
      banco.tabelas[A].users[0].role = "admin";
      rlsDeUsers(A);
      const app = await abrir("/login");
      expect(await entrar("gerente-a")).toEqual({ ok: true });
      await ir(app, "/app/configuracoes");

      banco.guardarToken("garcom-a");
      await act(async () => { banco.avisar("SIGNED_IN"); });
      await respirar();
      expect(sessao.atual.currentUser?.name).toBe("Gerente do A");
      const saidasAntes = banco.pedidosDeSaida;

      await gravarRecusada(alvo, recusa, () => gravar(sessao.atual));

      // Antes do ajuste: um pedido de saída com escopo global, o token do garçom
      // apagado e esta aba no login.
      expect(banco.pedidosDeSaida - saidasAntes).toBe(0);
      expect(banco.quem()?.sub).toBe("auth-garcom-a");
      expect(sessao.atual.currentUser?.name).toBe("Gerente do A");
    });
  }

  it("com o caixa trabalhando na outra aba, a recusa não o tira do caixa", async () => {
    banco.tabelas[B].users.push({ id: 51, name: "Caixa do B", username: "caixa-b", role: "caixa", auth_id: "auth-caixa-b", active: true, permissions: null });
    rlsDeUsers(B);
    await abrir("/login");
    expect(await entrar("admin-b")).toEqual({ ok: true });

    window.localStorage.setItem(CHAVE_TOKEN, JSON.stringify({ access_token: criarToken({ sub: "auth-caixa-b", tenant: B, cargo: "caixa" }) }));
    const usos = JSON.parse(window.localStorage.getItem(CHAVE_ATIVIDADE) ?? "{}");
    window.localStorage.setItem(CHAVE_ATIVIDADE, JSON.stringify({ ...usos, "aba-do-caixa": { conta: "auth-caixa-b", em: Date.now() } }));
    await act(async () => { banco.avisar("SIGNED_IN"); });
    await respirar();
    expect(sessao.atual.currentUser?.role).toBe("admin");
    const saidasAntes = banco.pedidosDeSaida;

    await gravarRecusada("gravar:users", { data: null, error: RECUSA_DA_RLS }, () => sessao.atual.removeUser(51));

    expect(banco.pedidosDeSaida - saidasAntes).toBe(0);
    expect(banco.quem()?.sub).toBe("auth-caixa-b");
    expect(sessao.atual.currentUser?.role).toBe("admin");
  });

  it("com o próprio token, o cadastro desligado de verdade continua levando ao login", async () => {
    rlsDeUsers(B);
    await abrir("/login");
    await entrar("admin-b");
    banco.tabelas[B].users[0].active = false;

    await gravarRecusada("gravar:users", { data: [], error: null }, () => sessao.atual.updateUser(50, { name: "Admin do B" }));

    expect(sessao.atual.currentUser).toBeNull();
  });
});

describe("a matriz por cargo que a carga não conseguiu ler (ajuste da revisão da rodada 297)", () => {
  const TEMPO_ESGOTADO = { code: "57014", message: "canceling statement due to statement timeout" };

  it("no F5, a matriz que a carga não leu não tira a permissão que a sessão leu", async () => {
    let app = await abrir("/login");
    await entrar("garcom-a");
    await ir(app, "/app/relatorio");

    // A leitura da matriz junto com o cadastro dá certo; a da carga, logo depois, não.
    const presa = banco.prender("role_permissions");
    app = await recarregar(app, "/app/relatorio");
    banco.erros.role_permissions = TEMPO_ESGOTADO;
    await act(async () => { presa.soltar(); });
    await esperarUmTurno();
    await respirar();

    // Antes do ajuste: '/palm', com a lista de usuários refeita pelo padrão de fábrica.
    expect(sessao.atual.loading).toBe(false);
    expect(sessao.atual.currentUser.permissions.relatorio).toBe(true);
    expect(ondeEsta(app)).toBe("/app/relatorio");
    expect(vistas).not.toContain("Palm");
    expect(sessao.atual.users.find((u) => u.id === 2)?.permissions.relatorio).toBe(true);
    expect(sessao.atual.rolePermissions.garcom.relatorio).toBe(true);
  });

  it("a releitura com a matriz fora do ar usa a matriz lida no login, e não o padrão de fábrica da carga que falhou", async () => {
    const app = await abrir("/login");
    const presa = banco.prender("role_permissions");
    let resposta;
    await act(async () => {
      const entrando = sessao.atual.login("garcom-a", "SenhaCerta#123");
      for (let i = 0; i < 200 && presa.quantas() === 0; i++) await Promise.resolve();
      // Na carga, falham a matriz e a lista de usuários.
      banco.erros.role_permissions = TEMPO_ESGOTADO;
      banco.erros.users = TEMPO_ESGOTADO;
      presa.soltar();
      resposta = await entrando;
    });
    await respirar();
    expect(resposta).toEqual({ ok: true });
    await ir(app, "/app/relatorio");
    expect(ondeEsta(app)).toBe("/app/relatorio");

    banco.erros = { role_permissions: TEMPO_ESGOTADO };
    await act(async () => { banco.renovar(); });
    await esperarUmTurno();
    await respirar();

    // Antes do ajuste: false e '/palm'.
    expect(sessao.atual.currentUser.permissions.relatorio).toBe(true);
    expect(ondeEsta(app)).toBe("/app/relatorio");
  });

  it("sem matriz lida nenhuma, a carga não põe o padrão de fábrica no lugar dela", async () => {
    // A leitura da matriz falha no login e na carga.
    banco.erros.role_permissions = TEMPO_ESGOTADO;
    await abrir("/login");
    await entrar("gerente-a");

    // Antes do ajuste: o padrão de fábrica de todos os cargos, como se fosse a matriz.
    expect(sessao.atual.rolePermissions).toEqual({});
    expect(sessao.atual.currentUser.permissions.pdv).toBe(true);
  });

  // Segunda volta do ajuste da revisão: a saída zerava só o estado da matriz, e a
  // referência que a carga consulta só voltava a vazio depois da pintura.
  it("a troca de estabelecimento pelo login, sem pintura entre a saída e a carga, não usa a matriz do anterior", async () => {
    await abrir("/login");
    await entrar("gerente-a");
    // A matriz do A dá Relatórios e Financeiro ao garçom; o padrão de fábrica, não.
    expect(sessao.atual.rolePermissions.garcom).toMatchObject({ relatorio: true, financeiro: true });

    banco.tabelas[B].users.push({ id: 52, name: "Garçom do B", username: "garcom-b", role: "garcom", auth_id: "auth-garcom-b", active: true, permissions: null });
    banco.erros.role_permissions = TEMPO_ESGOTADO;
    // Entrar com a sessão do A em uso passa pela saída dela, e tudo no mesmo ato:
    // o React não pinta entre a saída e a carga do B.
    let resposta;
    await act(async () => { resposta = await sessao.atual.login("admin-b", "SenhaCerta#123"); });
    await respirar();

    expect(resposta).toEqual({ ok: true });
    expect(sessao.atual.currentUser.name).toBe("Admin do B");
    expect(sessao.atual.rolePermissions).toEqual({});
    // Antes do ajuste: true e true, da matriz do A.
    const garcomDoB = sessao.atual.users.find((u) => u.id === 52);
    expect(garcomDoB.permissions.relatorio).toBe(false);
    expect(garcomDoB.permissions.financeiro).toBe(false);
  });

  // Integração da rodada 297 (revisão do segundo ajuste): o login só passava
  // pela saída quando já havia sessão marcada em uso, e a marca só nasce depois
  // da pintura. Dois logins seguidos no mesmo ato deixavam a matriz do primeiro
  // estabelecimento valendo no segundo quando a do segundo não era lida.
  it("dois logins seguidos sem pintura no meio: a matriz do primeiro estabelecimento não fica para o segundo", async () => {
    await abrir("/login");
    banco.tabelas[B].users.push({ id: 52, name: "Garçom do B", username: "garcom-b", role: "garcom", auth_id: "auth-garcom-b", active: true, permissions: null });
    // A matriz do B fora do ar; a do A no ar.
    Object.defineProperty(banco.erros, "role_permissions", {
      configurable: true, enumerable: true,
      get: () => (banco.quem()?.tenant === B ? TEMPO_ESGOTADO : undefined),
    });
    let primeiro, segundo;
    await act(async () => {
      primeiro = await sessao.atual.login("gerente-a", "SenhaCerta#123");
      segundo = await sessao.atual.login("admin-b", "SenhaCerta#123");
    });
    await respirar();

    expect(primeiro).toEqual({ ok: true });
    expect(segundo).toEqual({ ok: true });
    expect(sessao.atual.currentUser.name).toBe("Admin do B");
    // Antes: a matriz do A (o garçom com Relatórios e Financeiro).
    expect(sessao.atual.rolePermissions).toEqual({});
    const garcomDoB = sessao.atual.users.find((u) => u.id === 52);
    expect(garcomDoB.permissions.relatorio).toBe(false);
    expect(garcomDoB.permissions.financeiro).toBe(false);
  });

  it("a troca de estabelecimento pelo Sair e depois o login também não usa a matriz do anterior", async () => {
    await abrir("/login");
    await entrar("gerente-a");
    await act(async () => { await sessao.atual.logout(); });
    await respirar();

    banco.tabelas[B].users.push({ id: 52, name: "Garçom do B", username: "garcom-b", role: "garcom", auth_id: "auth-garcom-b", active: true, permissions: null });
    banco.erros.role_permissions = TEMPO_ESGOTADO;
    expect(await entrar("admin-b")).toEqual({ ok: true });

    expect(sessao.atual.rolePermissions).toEqual({});
    const garcomDoB = sessao.atual.users.find((u) => u.id === 52);
    expect(garcomDoB.permissions.relatorio).toBe(false);
    expect(garcomDoB.permissions.financeiro).toBe(false);
  });
});

describe("a sessão que abriu sem internet relê o cadastro quando o aparelho reconecta (ajuste da revisão da rodada 297, A-2)", () => {
  let navegador;
  beforeEach(() => { navegador = vi.spyOn(window.navigator, "onLine", "get").mockImplementation(() => banco.online); });
  afterEach(() => { navegador.mockRestore(); });

  it("a tela que a matriz tirou sai quando a internet volta, sem esperar a renovação do token", async () => {
    let app = await abrir("/login");
    await entrar("garcom-a");
    await ir(app, "/app/relatorio");

    // O administrador tira Relatórios do garçom em outro aparelho, e este cai sem internet.
    banco.tabelas[A].role_permissions = [{ role: "garcom", permissions: { palm: true } }];
    banco.online = false;
    app = await recarregar(app, "/app/relatorio");
    await esperarUmTurno();
    await respirar();
    // Sem internet não há como saber da mudança: a tela guardada na aba fica (resíduo).
    expect(sessao.atual.loading).toBe(false);
    expect(ondeEsta(app)).toBe("/app/relatorio");

    banco.online = true;
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await esperarUmTurno();
    await respirar();

    // Antes do ajuste: continuava em '/app/relatorio' até a renovação do token.
    expect(sessao.atual.currentUser.permissions.relatorio).toBe(false);
    expect(ondeEsta(app)).toBe("/palm");
  });

  it("a volta da internet na sessão que leu o cadastro não relê nada", async () => {
    const app = await abrir("/login");
    await entrar("garcom-a");
    await ir(app, "/app/relatorio");
    const presa = banco.prender("users");

    await act(async () => { window.dispatchEvent(new Event("online")); });
    await esperarUmTurno();

    expect(presa.quantas()).toBe(0);
    presa.parar();
  });
});
