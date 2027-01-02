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
import { PERMISSION_KEYS } from "@/constants/roles";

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
/** A frase do aviso, inteira: o toHaveTextContent com texto aceita um pedaço dela. */
const fraseDoAviso = () => aviso()?.querySelector(".aviso-acesso__texto")?.textContent ?? null;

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

  // Integração das rodadas 330 a 336 (27/12/2026, resíduo 1 da rodada 332): tirar
  // o tipo ("Outro") é um DELETE, e a regra que recusa um DELETE só esconde a
  // linha: o banco volta zero linhas, sem erro. A tela mostrava a categoria sem
  // tipo como se tivesse gravado, e nada mudava no banco.
  it("o Outro recusado (zero linhas apagadas onde havia uma) volta com a frase, relê o cadastro e o tipo fica", async () => {
    await abrir("/login");
    await entrar("gerente-a");
    expect(app.catalogo.categoriaGrupos).toEqual([{ category: "Pratos do A", grupo_id: 1 }]);

    rebaixarGerenteDoA();
    const resposta = await gravarRecusado("gravar:categoria_grupo",
      () => app.catalogo.setCategoriaGrupo("Pratos do A", null), { data: [], error: null });

    expect(resposta.error.code).toBe("no_rows_deleted");
    expect(resposta.error.message).toBe(COMO_SAIR);
    expect(app.sessao.currentUser.role).toBe("caixa");
    expect(app.catalogo.categoriaGrupos).toEqual([{ category: "Pratos do A", grupo_id: 1 }]);
  });

  it("o Outro que apagou a linha sai sem erro, e o Outro de categoria que já estava sem tipo não é recusa", async () => {
    await abrir("/login");
    await entrar("gerente-a");

    const apagou = await gravarRecusado("gravar:categoria_grupo",
      () => app.catalogo.setCategoriaGrupo("Pratos do A", null), { data: [{ category: "Pratos do A" }], error: null });
    expect(apagou.error).toBeNull();
    expect(app.catalogo.categoriaGrupos).toEqual([]);

    const semTipo = await gravarRecusado("gravar:categoria_grupo",
      () => app.catalogo.setCategoriaGrupo("Bebidas do A", null), { data: [], error: null });
    expect(semTipo.error).toBeNull();
    expect(app.sessao.currentUser.role).toBe("gerente");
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

// Reteste 3 pela tela (rodada 300): o aviso do cargo mudado sumia com um F5, sem
// ninguém tocar em Entendi. A sessão seguia como caixa, com o menu menor, e a
// explicação se perdia: ele morava só no estado do SessaoProvider. Agora ele fica
// guardado na aba até o Entendi, só para o mesmo login e o mesmo estabelecimento,
// e só volta se a releitura do cadastro trouxer o mesmo cargo.
describe("o aviso de cargo mudado sobrevive ao F5 (reteste 3 pela tela da rodada 300)", () => {
  // A frase da tela antes do F5. Depois dele volta só a do cargo, montada pelo cargo
  // guardado (segundo ajuste da revisão do reteste 3): a parte do menu vinha da
  // comparação com a tela de antes do F5, e só ela a confirmava (sonda R1).
  const FRASE = "Seu cargo mudou para Caixa. Algumas telas saíram do seu menu.";
  const DEPOIS_DO_F5 = "Seu cargo mudou para Caixa.";

  /** O F5: a página sobe do zero na mesma aba, com a sessão da aba e o login guardados. */
  async function recarregar(router) {
    const caminho = ondeEsta(router);
    cleanup();
    app.sessao = null;
    app.catalogo = null;
    const depois = await abrir(caminho);
    await esperarUmTurno();
    await respirar(20);
    return depois;
  }

  /** [chave, valor] de cada valor de um armazenamento que passa no filtro. */
  const procurar = (armazenamento, filtro) => {
    const achados = [];
    for (let i = 0; i < armazenamento.length; i++) {
      const chave = armazenamento.key(i);
      const valor = armazenamento.getItem(chave);
      if (filtro(valor)) achados.push([chave, valor]);
    }
    return achados;
  };
  /** O aviso que a aba guarda, onde quer que esteja: o valor com o cargo e a conta de quem o viu. */
  const ehAvisoGuardado = (valor) => {
    try {
      const lido = JSON.parse(valor);
      return lido !== null && typeof lido === "object" && "cargo" in lido && "conta" in lido;
    } catch {
      return false;
    }
  };
  const guardadosNaAba = () => procurar(window.sessionStorage, ehAvisoGuardado);
  /** A frase de algum aviso de acesso guardada na aba (desde o segundo ajuste da revisão do reteste 3, nenhuma). */
  const frasesNaAba = () => procurar(window.sessionStorage, (valor) => /cargo mudou|mudou o seu acesso|seu menu/i.test(valor));

  /** O gerente do A rebaixado a caixa no Cadastro de Produtos, com o aviso na tela. */
  async function gerenteRebaixadoComAviso() {
    const router = await abrir("/login");
    await entrar("gerente-a");
    await ir(router, "/app/produtos");
    rebaixarGerenteDoA();
    await gravarRecusado("gravar:products", () => app.catalogo.updateProduct("prod-a", { price: 0.01 }), { data: [], error: null });
    expect(fraseDoAviso()).toBe(FRASE);
    expect(ondeEsta(router)).not.toBe("/app/produtos");
    return router;
  }

  it("o F5 com o aviso à vista traz o aviso de volta, na mesma tela, com o cargo novo", async () => {
    const antes = await gerenteRebaixadoComAviso();
    const tela = ondeEsta(antes);

    const router = await recarregar(antes);

    expect(app.sessao.currentUser.role).toBe("caixa");
    expect(ondeEsta(router)).toBe(tela);
    expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);

    // E segue até o Entendi, de F5 em F5.
    const deNovo = await recarregar(router);
    expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);
    expect(ondeEsta(deNovo)).toBe(tela);
  });

  // Segundo ajuste da revisão do reteste 3: a frase deixou de ser guardada, porque
  // depois do F5 ela é montada pelo cargo guardado.
  it("a aba guarda só o cargo novo e de quem é, sem a frase: nada de token, e-mail, login ou permissão", async () => {
    await gerenteRebaixadoComAviso();

    const guardados = guardadosNaAba();
    expect(guardados).toHaveLength(1);
    const [, bruto] = guardados[0];
    const guardado = JSON.parse(bruto);
    expect(Object.keys(guardado).sort()).toEqual(["cargo", "conta", "estabelecimento"]);
    expect(guardado).toEqual({ conta: "auth-gerente-a", estabelecimento: A, cargo: "caixa" });
    expect(frasesNaAba()).toEqual([]);
    const token = JSON.parse(window.localStorage.getItem(CHAVE_TOKEN)).access_token;
    expect(bruto).not.toContain(token);
    // Nem o login ("gerente-a"), nem o nome, nem o e-mail, nem as permissões.
    expect(bruto).not.toMatch(/@|"gerente-a"|Gerente do A|permiss|"pdv"|"produtos"|SenhaCerta/i);
    // Nada disso vai para o localStorage, que é de todas as abas.
    expect(procurar(window.localStorage, ehAvisoGuardado)).toEqual([]);
    expect(procurar(window.localStorage, (valor) => /cargo mudou|seu menu/i.test(valor))).toEqual([]);
  });

  it("Entendi tira o aviso da aba também: o F5 seguinte não o traz de volta", async () => {
    let router = await gerenteRebaixadoComAviso();
    router = await recarregar(router);
    expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);

    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    await respirar();
    expect(aviso()).toBeNull();
    expect(guardadosNaAba()).toEqual([]);

    await recarregar(router);
    expect(app.sessao.currentUser.role).toBe("caixa");
    expect(aviso()).toBeNull();
  });

  it("o Entendi antes de qualquer F5 também vale: o F5 não traz o aviso", async () => {
    const router = await gerenteRebaixadoComAviso();
    expect(guardadosNaAba()).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    await respirar();
    expect(guardadosNaAba()).toEqual([]);

    await recarregar(router);
    expect(app.sessao.currentUser.role).toBe("caixa");
    expect(aviso()).toBeNull();
  });

  it("outro login na mesma aba não vê o aviso de quem estava, nem depois do F5", async () => {
    let router = await gerenteRebaixadoComAviso();
    router = await recarregar(router);
    expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);

    // Outra pessoa do mesmo estabelecimento entra na mesma aba, sem o Sair.
    await entrar("garcom-a");
    expect(app.sessao.currentUser.name).toBe("Garçom do A");
    expect(aviso()).toBeNull();
    expect(guardadosNaAba()).toEqual([]);

    await recarregar(router);
    expect(app.sessao.currentUser.name).toBe("Garçom do A");
    expect(aviso()).toBeNull();
  });

  it("o aviso guardado de outra conta não aparece para quem está na aba, mesmo com o cargo igual", async () => {
    let router = await gerenteRebaixadoComAviso();
    router = await recarregar(router);
    expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);
    const [[chave, doGerente]] = guardadosNaAba();

    // O garçom do A também vira caixa. Mesmo que o aviso do gerente sobrasse na
    // aba, ele é de outro login, e não aparece.
    banco.tabelas[A].users[1].role = "caixa";
    await entrar("garcom-a");
    window.sessionStorage.setItem(chave, doGerente);
    await recarregar(router);

    expect(app.sessao.currentUser.name).toBe("Garçom do A");
    expect(app.sessao.currentUser.role).toBe("caixa");
    expect(aviso()).toBeNull();
    expect(guardadosNaAba()).toEqual([]);
  });

  it("o login de outro estabelecimento na mesma aba também não vê o aviso", async () => {
    let router = await gerenteRebaixadoComAviso();
    router = await recarregar(router);
    expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);

    await entrar("admin-b");
    expect(app.sessao.currentUser.name).toBe("Admin do B");
    expect(aviso()).toBeNull();

    await recarregar(router);
    expect(app.sessao.currentUser.name).toBe("Admin do B");
    expect(aviso()).toBeNull();
  });

  it("o Sair leva o aviso guardado junto: a mesma pessoa, entrando de novo, não o vê", async () => {
    let router = await gerenteRebaixadoComAviso();
    router = await recarregar(router);
    expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);

    await act(async () => { await app.sessao.logout(); });
    await respirar();
    expect(aviso()).toBeNull();
    expect(guardadosNaAba()).toEqual([]);

    await entrar("gerente-a");
    expect(app.sessao.currentUser.role).toBe("caixa");
    expect(aviso()).toBeNull();
    await recarregar(router);
    expect(aviso()).toBeNull();
  });

  it("o fim da sessão por outra aba também apaga o aviso guardado", async () => {
    await recarregar(await gerenteRebaixadoComAviso());
    expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);

    await act(async () => {
      const antes = window.localStorage.getItem(CHAVE_TOKEN);
      window.localStorage.removeItem(CHAVE_TOKEN);
      window.dispatchEvent(new StorageEvent("storage", { key: CHAVE_TOKEN, oldValue: antes, newValue: null }));
    });
    await respirar();

    expect(app.sessao.currentUser).toBeNull();
    expect(aviso()).toBeNull();
    expect(guardadosNaAba()).toEqual([]);
  });

  it.each([
    ["a garçom", "garcom", "Garçom do A"],
    ["de volta a gerente", "gerente", "Gerente do A"],
  ])("o cargo que mudou de novo (%s) antes do F5: o aviso de caixa não volta, vale a releitura", async (_nome, cargo) => {
    let router = await gerenteRebaixadoComAviso();
    router = await recarregar(router);
    expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);

    rebaixarGerenteDoA(cargo);
    await recarregar(router);

    expect(app.sessao.currentUser.role).toBe(cargo);
    expect(screen.queryByText(/Seu cargo mudou para Caixa/)).toBeNull();
    expect(guardadosNaAba()).toEqual([]);
  });

  // Ajuste da revisão do reteste 3: a abertura sem internet já não espera a
  // releitura para trazer o aviso (o teste dizia que ele só voltava com a internet).
  it("o F5 sem internet traz o aviso que bate com a sessão da aba; quando a internet volta, a releitura confirma o cargo e ele fica", async () => {
    const router = await gerenteRebaixadoComAviso();
    banco.online = false;
    await recarregar(router);
    expect(app.sessao.currentUser.role).toBe("caixa");
    expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);

    banco.online = true;
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await esperarUmTurno();
    await respirar();

    expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);
    expect(guardadosNaAba()).toHaveLength(1);
  });

  // Ajuste da revisão do reteste 3 (rodada 300), ponto 1: o reteste 3 guardava também
  // o aviso de telas mudadas sem mudança de cargo, e só conferia o cargo. Com o
  // administrador desfazendo a mudança antes do F5, a frase "Algumas telas saíram do
  // seu menu." voltava com o menu já inteiro, presa até o Entendi. Agora a aba guarda
  // só o aviso que muda o cargo, e o de telas fica só na tela, como antes.
  describe("só o aviso que muda o cargo fica guardado (ajuste da revisão do reteste 3, ponto 1)", () => {
    const TELAS_SAIRAM = "O administrador mudou o seu acesso. Algumas telas saíram do seu menu.";
    const sobrescreverGerenteDoA = (permissoes) => { banco.tabelas[A].users[0].permissions = permissoes; };
    const renovarOLogin = async () => {
      await act(async () => { banco.renovar(); });
      await esperarUmTurno();
      await respirar();
    };

    /** O gerente do A, no Cadastro de Produtos, perde a tela pela exceção dele (o cargo segue gerente). */
    async function gerenteSemProdutosComAviso() {
      const router = await abrir("/login");
      await entrar("gerente-a");
      await ir(router, "/app/produtos");
      sobrescreverGerenteDoA({ produtos: false });
      await renovarOLogin();
      expect(app.sessao.currentUser.role).toBe("gerente");
      expect(app.sessao.currentUser.permissions.produtos).toBe(false);
      expect(aviso()).toHaveTextContent(TELAS_SAIRAM);
      return router;
    }

    it("a sonda P1: o administrador desfaz a exceção antes do F5, e a frase de telas não volta com o menu já inteiro", async () => {
      const router = await gerenteSemProdutosComAviso();

      sobrescreverGerenteDoA(null);
      await recarregar(router);

      expect(app.sessao.currentUser.role).toBe("gerente");
      expect(app.sessao.currentUser.permissions.produtos).toBe(true);
      expect(aviso()).toBeNull();
      expect(guardadosNaAba()).toEqual([]);
    });

    it("o aviso de telas mudadas sem mudar o cargo fica só na tela: a aba não o guarda, e o F5 o perde com o menu relido", async () => {
      const router = await gerenteSemProdutosComAviso();
      expect(guardadosNaAba()).toEqual([]);

      await recarregar(router);

      expect(app.sessao.currentUser.permissions.produtos).toBe(false);
      expect(aviso()).toBeNull();
    });

    it("o aviso de telas que toma o lugar do de cargo na tela tira o de cargo da aba: o F5 não traz frase nenhuma", async () => {
      const router = await gerenteRebaixadoComAviso();
      expect(guardadosNaAba()).toHaveLength(1);

      // O caixa ganha os Relatórios pela exceção: o cargo não muda. (Até a rodada
      // 318 o exemplo era o Cadastro de Produtos, que o caixa não pode mais ter.)
      sobrescreverGerenteDoA({ relatorio: true });
      await renovarOLogin();
      expect(aviso()).toHaveTextContent("O administrador mudou o seu acesso. Novas telas entraram no seu menu.");
      expect(guardadosNaAba()).toEqual([]);

      // A renovação seguinte, sem mudança, não troca a frase da tela pela de antes.
      await renovarOLogin();
      expect(aviso()).toHaveTextContent("Novas telas entraram no seu menu.");

      await recarregar(router);
      expect(app.sessao.currentUser.role).toBe("caixa");
      expect(app.sessao.currentUser.permissions.relatorio).toBe(true);
      expect(aviso()).toBeNull();
    });

    it("o aviso que muda o cargo continua guardado, com o cargo relido", async () => {
      await gerenteRebaixadoComAviso();

      expect(guardadosNaAba().map(([, bruto]) => JSON.parse(bruto))).toEqual([
        { conta: "auth-gerente-a", estabelecimento: A, cargo: "caixa" },
      ]);
    });
  });

  // Ajuste da revisão do reteste 3 (rodada 300), ponto 2: aberta com o link do
  // provedor caído e o navigator.onLine ainda true, a aba não recebe o evento
  // "online" quando o link volta, e o aviso só voltava com a renovação do login (até
  // uma hora), uma gravação recusada ou outro F5. Agora a abertura sem internet traz o
  // aviso guardado que bate com a sessão da aba: a mesma conta e o mesmo cargo com que
  // a aba segue, e o estabelecimento do login. Sem releitura possível, a aba já roda
  // com esse cargo, e nenhuma frase de cargo antigo pisca.
  describe("a abertura sem internet traz o aviso guardado da sessão da aba (ajuste da revisão do reteste 3, ponto 2)", () => {
    const GUARDADO = { conta: "auth-gerente-a", estabelecimento: A, cargo: "caixa" };
    const trocarOGuardado = (mudanca) => {
      const [[chave]] = guardadosNaAba();
      window.sessionStorage.setItem(chave, JSON.stringify({ ...GUARDADO, ...mudanca }));
    };

    it("a sonda P5: com o banco fora e sem o evento \"online\", o aviso aparece já na abertura e fica quando o banco volta", async () => {
      const router = await gerenteRebaixadoComAviso();
      banco.online = false;
      await recarregar(router);

      expect(app.sessao.currentUser.role).toBe("caixa");
      expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);

      // O link volta sem o navegador avisar: nada muda até a releitura.
      banco.online = true;
      await respirar();
      expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);

      // A renovação do login relê o cadastro, confirma o cargo, e o aviso fica.
      await act(async () => { banco.renovar(); });
      await esperarUmTurno();
      await respirar();
      expect(app.sessao.currentUser.role).toBe("caixa");
      expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);
      expect(guardadosNaAba()).toHaveLength(1);
    });

    it("também com o login vencido sem internet (a abertura pela cópia do aparelho)", async () => {
      const router = await gerenteRebaixadoComAviso();
      Object.assign(banco, { online: false, tokenVencido: true });
      await recarregar(router);

      expect(app.sessao.currentUser.role).toBe("caixa");
      expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);
    });

    it.each([
      ["de outra conta", { conta: "auth-garcom-a" }],
      ["de outro estabelecimento", { estabelecimento: B }],
      ["de outro cargo", { cargo: "garcom" }],
    ])("não traz o aviso guardado %s, e ele sai da aba", async (_caso, mudanca) => {
      const router = await gerenteRebaixadoComAviso();
      trocarOGuardado(mudanca);
      banco.online = false;
      await recarregar(router);

      expect(app.sessao.currentUser.name).toBe("Gerente do A");
      expect(app.sessao.currentUser.role).toBe("caixa");
      expect(aviso()).toBeNull();
      expect(guardadosNaAba()).toEqual([]);
    });

    it("a releitura que vem depois com outro cargo troca o aviso trazido na abertura", async () => {
      const router = await gerenteRebaixadoComAviso();
      banco.online = false;
      await recarregar(router);
      expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);

      // Com a aba sem internet, o administrador muda o cargo de novo.
      rebaixarGerenteDoA("garcom");
      banco.online = true;
      await act(async () => { banco.renovar(); });
      await esperarUmTurno();
      await respirar();

      expect(app.sessao.currentUser.role).toBe("garcom");
      expect(aviso()).toHaveTextContent("Seu cargo mudou para Garçom.");
      expect(screen.queryByText(/Seu cargo mudou para Caixa/)).toBeNull();
      expect(guardadosNaAba().map(([, bruto]) => JSON.parse(bruto).cargo)).toEqual(["garcom"]);
    });
  });

  // Segundo ajuste da revisão do reteste 3 (rodada 300): o cargo guardado diz se a
  // frase do cargo ainda é verdade, mas não a do menu. Sonda R1 da revisão: antes do
  // F5, o administrador dá ao caixa uma exceção com todas as telas; depois do F5 ele é
  // caixa com mais telas do que o gerente tinha, e "Algumas telas saíram do seu menu."
  // voltava, presa até o Entendi. Agora o aviso que volta da aba é só a frase do
  // cargo, montada pelo cargo guardado; antes do F5, a frase da tela segue inteira.
  describe("depois do F5 volta só a frase do cargo (segundo ajuste da revisão do reteste 3)", () => {
    const TODAS_AS_TELAS = Object.fromEntries(PERMISSION_KEYS.map((chave) => [chave, true]));
    const renovarOLogin = async () => {
      await act(async () => { banco.renovar(); });
      await esperarUmTurno();
      await respirar();
    };

    it("a sonda R1: o caixa ganha todas as telas antes do F5, e a frase do menu não volta", async () => {
      const router = await gerenteRebaixadoComAviso();

      banco.tabelas[A].users[0].permissions = TODAS_AS_TELAS;
      await recarregar(router);

      expect(app.sessao.currentUser.role).toBe("caixa");
      // Todas menos as que o caixa não pode ter (rodadas 318 e 319).
      expect(app.sessao.currentUser.permissions).toEqual({ ...TODAS_AS_TELAS, produtos: false, financeiro: false, configuracoes: false, jarvas: false });
      expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);
      expect(screen.queryByText(/seu menu/)).toBeNull();

      // A renovação seguinte, sem mudança, não traz a frase do menu de volta.
      await renovarOLogin();
      expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);

      // E o Entendi tira o aviso, como sempre.
      fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
      await respirar();
      expect(aviso()).toBeNull();
      expect(guardadosNaAba()).toEqual([]);
    });

    it("antes do F5, a renovação sem mudança deixa a frase inteira na tela", async () => {
      await gerenteRebaixadoComAviso();

      await renovarOLogin();

      expect(app.sessao.currentUser.role).toBe("caixa");
      expect(fraseDoAviso()).toBe(FRASE);
      expect(guardadosNaAba()).toHaveLength(1);
    });

    it.each([
      ["com internet", {}],
      ["sem internet", { online: false }],
      ["com o login vencido sem internet", { online: false, tokenVencido: true }],
    ])("o aviso guardado no formato de antes, com a frase inteira, volta %s só com a frase do cargo", async (_caso, rede) => {
      const router = await gerenteRebaixadoComAviso();
      const [[chave, bruto]] = guardadosNaAba();
      window.sessionStorage.setItem(chave, JSON.stringify({ ...JSON.parse(bruto), mensagem: FRASE }));

      Object.assign(banco, rede);
      await recarregar(router);

      expect(app.sessao.currentUser.role).toBe("caixa");
      expect(fraseDoAviso()).toBe(DEPOIS_DO_F5);
    });
  });
});
