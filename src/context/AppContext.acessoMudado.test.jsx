// @vitest-environment jsdom
//
// Rodada 300: quem perde o cargo com a tela aberta. O AppProvider, a rota
// protegida e a tela de login são os de verdade; só o Supabase é falso (o banco
// em memória da rodada 235).
//
// Item 1: a gravação do Cadastro de Produtos recusada por permissão (preço,
//         produto novo, À venda, excluir) pede a releitura do cadastro, como em
//         Usuários (rodada 297, g21), e a tela se ajusta ao cargo novo.
// Item 2: a recusa chega à tela com a frase da main, nunca com o texto do banco.
// Item 3: quando a releitura muda o cargo (ou desliga a pessoa) e a tira de uma
//         tela, a tela seguinte diz por quê.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, screen, cleanup, fireEvent } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";

vi.mock("@/lib/supabase", async () => ({ supabase: (await import("./bancoDaTrocaDeLogin")).supabaseFalso }));
vi.mock("@/features/console/regras/consoleHost", async (original) => ({ ...(await original()), consoleAtivo: () => false }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));

import { AppProvider, useSessao, useCatalogo } from "./AppContext";
import LoginPage from "@/pages/LoginPage";
import CardapioModulo from "@/pages/mobile/modulos/cardapio/CardapioModulo";
import PrivateRoute from "@/routes/PrivateRoute";
import { filaOffline } from "@/lib/offline/filaApp";
import { banco, A, B, CHAVE_TOKEN } from "./bancoDaTrocaDeLogin";

const respirar = async (vezes = 10) => { for (let i = 0; i < vezes; i++) await act(async () => {}); };
const esperarUmTurno = () => act(async () => { await new Promise((ok) => { setTimeout(ok, 5); }); });

const COMO_SAIR = "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.";
const RLS_DO_INSERT = {
  code: "42501",
  message: 'new row violates row-level security policy "products_insert_so_gestao_ativa" for table "products"',
};

function Tela({ nome }) {
  const { currentUser } = useSessao();
  return <p>{nome} de {currentUser?.name} ({currentUser?.role})</p>;
}

const app = { sessao: null, catalogo: null };
function Sonda() {
  app.sessao = useSessao();
  app.catalogo = useCatalogo();
  return null;
}

const protegida = (caminho, permissao, nome) => ({
  path: caminho,
  element: <PrivateRoute requiredPermission={permissao}><Tela nome={nome} /></PrivateRoute>,
});

async function abrir(caminho) {
  const router = createMemoryRouter([
    { path: "/login", element: <LoginPage /> },
    { path: "/app", element: <PrivateRoute><Tela nome="Início" /></PrivateRoute> },
    protegida("/app/pdv", "pdv", "Frente de Caixa"),
    protegida("/app/produtos", "produtos", "Cadastro de Produtos"),
    protegida("/app/configuracoes", "configuracoes", "Configurações"),
    protegida("/palm", "palm", "Palm"),
    { path: "/celular/cardapio", element: <PrivateRoute><CardapioModulo onVoltar={() => {}} /></PrivateRoute> },
  ], { initialEntries: [caminho] });
  await act(async () => { render(<AppProvider><Sonda /><RouterProvider router={router} /></AppProvider>); });
  await respirar();
  return router;
}

async function entrar(login) {
  await act(async () => { await app.sessao.login(login, "SenhaCerta#123"); });
  await respirar();
}

const ir = async (router, caminho) => { await act(async () => { await router.navigate(caminho); }); await respirar(); };
const ondeEsta = (router) => router.state.location.pathname;
const quandoChegar = async (presa) => { for (let i = 0; i < 50 && presa.quantas() === 0; i++) await Promise.resolve(); };

/** Grava pelo catálogo com a resposta do banco trocada pela recusa. */
async function gravarRecusado(alvo, gravar, recusa) {
  const presa = banco.prender(alvo);
  let resposta;
  await act(async () => {
    const gravando = gravar();
    await quandoChegar(presa);
    presa.soltarCom(recusa);
    resposta = await gravando;
  });
  await esperarUmTurno();
  await respirar();
  return resposta;
}

/** O aviso da sessão, e não o erro de uma tela: é o alerta que fala de cargo ou de acesso. */
const aviso = () => screen.queryAllByRole("alert").find((el) => /cargo|acesso/i.test(el.textContent)) ?? null;

const rebaixarGerenteDoA = (cargo = "caixa") => { banco.tabelas[A].users[0].role = cargo; };

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  banco.reiniciar();
  app.sessao = null;
  app.catalogo = null;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("o gerente rebaixado com o Cadastro de Produtos aberto (rodada 300, itens 1 e 3)", () => {
  it("o preço recusado relê o cadastro, a tela sai do cadastro e diz que o cargo mudou", async () => {
    const router = await abrir("/login");
    await entrar("gerente-a");
    await ir(router, "/app/produtos");
    expect(screen.getByText("Cadastro de Produtos de Gerente do A (gerente)")).toBeTruthy();

    rebaixarGerenteDoA();
    const resposta = await gravarRecusado("gravar:products",
      () => app.catalogo.updateProduct("prod-a", { price: 0.01 }), { data: [], error: null });

    expect(resposta.error.code).toBe("no_rows_updated");
    expect(resposta.error.message).toBe(COMO_SAIR);
    expect(app.sessao.currentUser.role).toBe("caixa");
    expect(app.sessao.currentUser.permissions.produtos).toBe(false);
    expect(ondeEsta(router)).not.toBe("/app/produtos");
    expect(screen.queryByText(/Cadastro de Produtos de/)).toBeNull();
    expect(aviso()).toHaveTextContent("Seu cargo mudou para Caixa. Algumas telas saíram do seu menu.");
  });

  it("o produto novo recusado com o texto do banco em inglês volta com a frase da main e relê o cadastro", async () => {
    const router = await abrir("/login");
    await entrar("gerente-a");
    await ir(router, "/app/produtos");

    rebaixarGerenteDoA();
    const resposta = await gravarRecusado("gravar:products",
      () => app.catalogo.addProduct({ name: "Suco", price: 9, category: "Bebidas" }), { data: null, error: RLS_DO_INSERT });

    expect(resposta.error.message).toBe(COMO_SAIR);
    expect(resposta.error.message).not.toMatch(/row-level|policy/);
    expect(app.sessao.currentUser.role).toBe("caixa");
    expect(ondeEsta(router)).not.toBe("/app/produtos");
    expect(aviso()).toHaveTextContent("Seu cargo mudou para Caixa.");
  });

  it("a exclusão sem linha nenhuma também relê o cadastro", async () => {
    await abrir("/login");
    await entrar("gerente-a");

    rebaixarGerenteDoA();
    const resposta = await gravarRecusado("gravar:products", () => app.catalogo.removeProduct("prod-a"), { data: [], error: null });

    expect(resposta.error.code).toBe("no_rows_deleted");
    expect(resposta.error.message).toBe(COMO_SAIR);
    expect(app.sessao.currentUser.role).toBe("caixa");
  });

  // Ajuste da revisão (segurança B-1): o banco de hoje NÃO recusa esta gravação.
  // categoria_grupo e grupos_categoria só têm a regra que olha o cargo do token
  // (20260732), sem a trava do cadastro (a 20270331 não as incluiu): o rebaixado
  // com o token antigo grava, e nada é relido. O teste simula uma recusa que o
  // banco ainda não faz, para a releitura ficar pronta para quando ele fizer
  // (specs/so-gestao-ativa-muda-a-config.md, §11; rodada própria, com migration).
  it("o tipo da categoria, se um dia for recusado (o banco ainda não recusa), relê o cadastro", async () => {
    await abrir("/login");
    await entrar("gerente-a");

    rebaixarGerenteDoA();
    await gravarRecusado("gravar:categoria_grupo",
      () => app.catalogo.setCategoriaGrupo("Pratos do A", 1),
      { data: null, error: { code: "42501", message: 'new row violates row-level security policy for table "categoria_grupo"' } });

    expect(app.sessao.currentUser.role).toBe("caixa");
  });

  // Ajuste da revisão, ponto 4: a mensalidade vencida com a tela aberta. A regra
  // products_assinatura_insert (20260720) recusa o insert com o nome dela, e a
  // tela mandava sair e entrar de novo e relia o cadastro, que não mudou.
  it("o produto novo recusado pela mensalidade diz a frase da mensalidade e não relê o cadastro", async () => {
    await abrir("/login");
    await entrar("gerente-a");
    const releitura = banco.prender("users");

    const resposta = await gravarRecusado("gravar:products",
      () => app.catalogo.addProduct({ name: "Suco", price: 9, category: "Bebidas" }),
      { data: null, error: { code: "42501", message: 'new row violates row-level security policy "products_assinatura_insert" for table "products"' } });

    expect(resposta.error.message).toBe("O sistema está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.");
    expect(resposta.error.message).not.toMatch(/acesso/);
    expect(releitura.quantas()).toBe(0);
    expect(aviso()).toBeNull();
  });

  it("o gerente desligado vai para o login, e o login diz por quê", async () => {
    const router = await abrir("/login");
    await entrar("gerente-a");
    await ir(router, "/app/produtos");

    banco.tabelas[A].users[0].active = false;
    await gravarRecusado("gravar:products", () => app.catalogo.updateProduct("prod-a", { active: false }), { data: [], error: null });
    await esperarUmTurno();
    await respirar();

    expect(app.sessao.currentUser).toBeNull();
    expect(ondeEsta(router)).toBe("/login");
    expect(aviso()).toHaveTextContent("Seu acesso a este estabelecimento foi desligado. Para voltar a entrar, fale com o administrador.");
  });

  it("a recusa sem mudança no cadastro (o produto já tinha sido excluído) não avisa nada nem mexe na tela", async () => {
    const router = await abrir("/login");
    await entrar("gerente-a");
    await ir(router, "/app/produtos");
    const antes = app.sessao.currentUser;

    const resposta = await gravarRecusado("gravar:products",
      () => app.catalogo.updateProduct("prod-sumiu", { price: 1 }), { data: [], error: null });

    expect(resposta.error.message).toBe(COMO_SAIR);
    expect(app.sessao.currentUser).toBe(antes);
    expect(ondeEsta(router)).toBe("/app/produtos");
    expect(aviso()).toBeNull();
  });

  it("a falha de rede não relê o cadastro nem troca a frase", async () => {
    await abrir("/login");
    await entrar("gerente-a");
    rebaixarGerenteDoA();
    const releitura = banco.prender("users");

    const resposta = await gravarRecusado("gravar:products",
      () => app.catalogo.updateProduct("prod-a", { price: 1 }), { data: null, error: { message: "TypeError: Failed to fetch" } });

    expect(resposta.error.message).toBe("TypeError: Failed to fetch");
    expect(releitura.quantas()).toBe(0);
    expect(app.sessao.currentUser.role).toBe("gerente");
  });
});

describe("o administrador rebaixado em Usuários (rodada 300, item 3)", () => {
  it("a matriz recusada leva à primeira tela dele, e a tela diz que o cargo mudou", async () => {
    const router = await abrir("/login");
    await entrar("admin-b");
    await ir(router, "/app/configuracoes");
    banco.tabelas[B].users[0].role = "gerente";

    await gravarRecusado("gravar:role_permissions",
      () => app.sessao.salvarPermissoesCargo("caixa", { pdv: true }),
      { data: null, error: { code: "42501", message: "new row violates row-level security policy" } });

    expect(ondeEsta(router)).not.toBe("/app/configuracoes");
    expect(aviso()).toHaveTextContent("Seu cargo mudou para Gerente. Algumas telas saíram do seu menu.");
  });

  it("Entendi tira o aviso, e ele não volta sozinho", async () => {
    const router = await abrir("/login");
    await entrar("admin-b");
    await ir(router, "/app/configuracoes");
    banco.tabelas[B].users[0].role = "gerente";
    await gravarRecusado("gravar:role_permissions",
      () => app.sessao.salvarPermissoesCargo("caixa", { pdv: true }),
      { data: null, error: { code: "42501", message: "permission denied" } });

    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    await respirar();

    expect(aviso()).toBeNull();
  });

  it("na renovação do token o cargo novo também chega com o aviso", async () => {
    const router = await abrir("/login");
    await entrar("admin-b");
    await ir(router, "/app/configuracoes");
    banco.tabelas[B].users[0].role = "gerente";

    await act(async () => { banco.renovar(); });
    await esperarUmTurno();
    await respirar();

    expect(ondeEsta(router)).not.toBe("/app/configuracoes");
    expect(aviso()).toHaveTextContent("Seu cargo mudou para Gerente.");
  });

  it("a renovação sem mudança não mostra aviso nenhum", async () => {
    const router = await abrir("/login");
    await entrar("admin-b");
    await ir(router, "/app/configuracoes");

    await act(async () => { banco.renovar(); });
    await esperarUmTurno();
    await respirar();

    expect(aviso()).toBeNull();
  });

  it("o aviso de quem foi desligado sai quando outra pessoa entra", async () => {
    await abrir("/login");
    await entrar("gerente-a");
    banco.tabelas[A].users[0].active = false;
    await gravarRecusado("gravar:products", () => app.catalogo.updateProduct("prod-a", { price: 1 }), { data: [], error: null });
    await esperarUmTurno();
    await respirar();
    expect(aviso()).not.toBeNull();

    await entrar("admin-b");

    expect(app.sessao.currentUser.role).toBe("admin");
    expect(aviso()).toBeNull();
  });
});

// Ajuste da revisão, ponto 7: o aviso só saía no Sair e no login. A sessão que
// terminava por outro caminho (a saída em outra aba, o SIGNED_OUT) deixava a
// frase da pessoa anterior na tela de login de quem vem depois.
describe("o aviso de acesso some em todo fim de sessão (ajuste da revisão da rodada 300)", () => {
  async function adminRebaixadoComAviso() {
    const router = await abrir("/login");
    await entrar("admin-b");
    await ir(router, "/app/configuracoes");
    banco.tabelas[B].users[0].role = "gerente";
    await act(async () => { banco.renovar(); });
    await esperarUmTurno();
    await respirar();
    expect(aviso()).toHaveTextContent("Seu cargo mudou para Gerente.");
    return router;
  }

  it("a sessão que termina pelo aviso de saída do login (SIGNED_OUT) leva o aviso junto", async () => {
    const router = await adminRebaixadoComAviso();

    await act(async () => {
      window.localStorage.removeItem(CHAVE_TOKEN);
      banco.avisar("SIGNED_OUT", null);
    });
    await respirar();

    expect(app.sessao.currentUser).toBeNull();
    expect(ondeEsta(router)).toBe("/login");
    expect(aviso()).toBeNull();
  });

  it("a saída feita em outra aba também leva o aviso junto", async () => {
    const router = await adminRebaixadoComAviso();

    await act(async () => {
      const antes = window.localStorage.getItem(CHAVE_TOKEN);
      window.localStorage.removeItem(CHAVE_TOKEN);
      window.dispatchEvent(new StorageEvent("storage", { key: CHAVE_TOKEN, oldValue: antes, newValue: null }));
    });
    await respirar();

    expect(app.sessao.currentUser).toBeNull();
    expect(ondeEsta(router)).toBe("/login");
    expect(aviso()).toBeNull();
  });
});

// Ajuste 2 da integração das rodadas 299 e 300, ponto 4: no celular (Mais,
// Cardápio), o pausar recusado a quem perdeu o cargo mandava "Toque de novo.", e
// o banco recusaria de novo. O catálogo de verdade já pedia a releitura; agora o
// cartão diz o que resolve, como o "À venda" do computador.
describe("no celular, o pausar recusado a quem perdeu o cargo (ajuste 2 da integração da rodada 300)", () => {
  it("relê o cadastro pelo catálogo, e o cartão diz o que resolve, sem mandar tocar de novo", async () => {
    const router = await abrir("/login");
    await entrar("gerente-a");
    await ir(router, "/celular/cardapio");
    expect(screen.getByText("Prato secreto do A")).toBeTruthy();

    rebaixarGerenteDoA();
    const presa = banco.prender("gravar:products");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Pausar/ }));
      await quandoChegar(presa);
      presa.soltarCom({ data: [], error: null });
    });
    await esperarUmTurno();
    await respirar();

    expect(app.sessao.currentUser.role).toBe("caixa");
    const alertas = screen.getAllByRole("alert");
    const doCartao = alertas.find((el) => el.textContent.includes("Não deu para pausar"));
    expect(doCartao).toHaveTextContent(`Não deu para pausar "Prato secreto do A". ${COMO_SAIR}`);
    expect(doCartao).not.toHaveTextContent(/Toque de novo/);
    expect(alertas.some((el) => el.textContent.includes("Seu cargo mudou para Caixa."))).toBe(true);
  });
});
