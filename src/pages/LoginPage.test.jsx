// @vitest-environment jsdom
//
// Run 5, leva 8 — os pips de tentativa na tela de login.
//
// Os pips são a única pista visível de que o bloqueio está chegando. Eles
// contavam em cima de um `attempts + 1` do próprio componente, o que dava duas
// mentiras:
//   1. Recarregar a página zerava os pips, embora o contador do navegador
//      seguisse em 4 — a tela dizia "nenhuma tentativa" e o clique seguinte
//      respondia "conta bloqueada".
//   2. Erro que não é de senha (link do estabelecimento torto, leva 7) acendia
//      um pip por uma tentativa que nunca foi gasta.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, act, render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { readFileSync } from "fs";
import { resolve } from "path";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
// A tela busca a marca do estabelecimento na abertura; sem tenant nenhum o
// login normal aparece, que é o cenário aqui.
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBrandingPorSlug: vi.fn(() => Promise.resolve({ data: null, error: null })),
}));

// `consoleAtivo` lê VITE_ROOT_DOMAIN/VITE_CONSOLE_SUBDOMAIN, que não existem no
// ambiente de teste — sem dublê só daria para exercitar o caminho "console no
// mesmo host". A lógica de host em si tem teste próprio em consoleHost.test.js.
const { mockConsoleAtivo } = vi.hoisted(() => ({ mockConsoleAtivo: vi.fn(() => false) }));
vi.mock("@/features/console/regras/consoleHost", () => ({
  consoleAtivo: mockConsoleAtivo,
  ehConsoleHost: vi.fn(() => false),
}));

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import { buscarBrandingPorSlug } from "@/features/tenant/dados/tenant";
import { lerBrandingCache } from "@/lib/brandingCache";
import { setAttempts, clearAttempts, MAX_ATTEMPTS } from "@/utils/session";
import LoginPage from "./LoginPage";

const pipsAcesos = () => document.querySelectorAll(".login-page__attempt-pip--usada").length;
const pipsTotais = () => document.querySelectorAll(".login-page__attempt-pip").length;

const abrir = async () => {
  await act(async () => { renderWithProviders(<LoginPage />, { route: "/login" }); });
};

const digitar = (rotulo, valor) => {
  fireEvent.change(screen.getByPlaceholderText(rotulo), { target: { value: valor } });
};

describe("LoginPage, pips de tentativa (Run 5, leva 8)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    setAppMock({ currentUser: null, login: vi.fn(() => Promise.resolve({ ok: true })) });
  });

  it("navegador limpo não mostra pip nenhum", async () => {
    await abrir();
    digitar("Digite seu usuário", "maria");
    expect(pipsTotais()).toBe(0);
  });

  it("mostra as tentativas que o navegador já contou para o usuário digitado", async () => {
    setAttempts("maria", { count: 4, lockedUntil: null });
    await abrir();

    // Só de digitar o usuário — sem clicar em Entrar — a tela já conta a
    // verdade. Antes ela abria em zero e o próximo clique bloqueava a conta.
    digitar("Digite seu usuário", "maria");

    expect(pipsTotais()).toBe(MAX_ATTEMPTS);
    expect(pipsAcesos()).toBe(4);
  });

  it("cada usuário tem os seus pips, trocar o nome troca a contagem", async () => {
    setAttempts("maria", { count: 3, lockedUntil: null });
    await abrir();

    digitar("Digite seu usuário", "maria");
    expect(pipsAcesos()).toBe(3);

    digitar("Digite seu usuário", "joao");
    expect(pipsTotais()).toBe(0);

    digitar("Digite seu usuário", "maria");
    expect(pipsAcesos()).toBe(3);
  });

  it("senha errada acende o pip que o contador do navegador registrou", async () => {
    // É o que o AppContext faz no caminho de senha errada.
    const login = vi.fn(async (u) => {
      setAttempts(u, { count: 1, lockedUntil: null });
      return { error: "Usuário ou senha incorretos. 4 tentativa(s) restante(s)." };
    });
    setAppMock({ currentUser: null, login });
    await abrir();

    digitar("Digite seu usuário", "maria");
    digitar("Digite sua senha", "chute");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Entrar" })); });

    expect(pipsAcesos()).toBe(1);
    expect(screen.getByText(/senha incorretos/i)).toBeInTheDocument();
  });

  it("erro que não gasta tentativa não acende pip, o link torto não é chute de senha", async () => {
    // Guarda da leva 7: endereço de acesso inválido nem chega à senha, então
    // não consome tentativa e não pode acender pip.
    const login = vi.fn(async () => ({ error: "Endereço de acesso inválido. Confira o link do estabelecimento." }));
    setAppMock({ currentUser: null, login });
    await abrir();

    digitar("Digite seu usuário", "maria");
    digitar("Digite sua senha", "SenhaCerta#123");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Entrar" })); });

    expect(screen.getByText(/Endereço de acesso inválido/i)).toBeInTheDocument();
    expect(pipsTotais()).toBe(0);
  });

  it("conta bloqueada abre com os cinco pips acesos, antes de qualquer clique", async () => {
    setAttempts("maria", { count: MAX_ATTEMPTS, lockedUntil: Date.now() + 60_000 });
    await abrir();

    digitar("Digite seu usuário", "maria");

    // O bloqueio veio de outra aba. A tela avisa que o limite acabou em vez de
    // deixar a pessoa clicar em Entrar para descobrir.
    expect(pipsAcesos()).toBe(MAX_ATTEMPTS);
  });

  it("contador limpo pelo login certo deixa a tela sem pip na volta", async () => {
    setAttempts("maria", { count: 4, lockedUntil: null });
    clearAttempts("maria"); // é o que o login bem-sucedido faz
    await abrir();

    digitar("Digite seu usuário", "maria");
    expect(pipsTotais()).toBe(0);
  });
});

// Run 5, leva 11 — a marca na porta de entrada.
//
// A tela de login é a primeira coisa que um estabelecimento novo vê, e ela
// abre ANTES de existir tenant carregado. Enquanto o fallback do sistema era
// a marca de um cliente específico, todo mundo lia o nome de outra empresa na
// própria porta de entrada (decisão 017).
describe("LoginPage, marca da porta de entrada (Run 5, leva 11)", () => {
  const titulo    = () => document.querySelector(".login-page__brand-title").textContent;
  const subtitulo = () => document.querySelector(".login-page__brand-subtitle").textContent;

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    mockConsoleAtivo.mockReturnValue(false);
    // `mockImplementation` explícito em vez de reset: o dublê é criado com
    // implementação na fábrica do vi.mock, e reset a descartaria.
    buscarBrandingPorSlug.mockImplementation(() => Promise.resolve({ data: null, error: null }));
    setAppMock({ currentUser: null, login: vi.fn(() => Promise.resolve({ ok: true })) });
  });

  it("sem estabelecimento resolvido, mostra a marca da PLATAFORMA, nunca a de outro cliente", async () => {
    await abrir();

    expect(titulo()).toBe("KORA");
    expect(titulo()).not.toContain("GASTROMUNDI");
    // A tela neutra já É a plataforma; assinar de novo leria "KORA / by Kora".
    expect(subtitulo()).toBe("Acesso ao Sistema");
  });

  it("com estabelecimento resolvido, a porta de entrada é dele, assinada pela plataforma", async () => {
    // Sem `nome_exibicao` no tema: cai no nome CADASTRADO, não no fallback.
    buscarBrandingPorSlug.mockImplementation(() =>
      Promise.resolve({ data: { nome: "Casa Coffee", tema: {} }, error: null }));

    await abrir();

    expect(titulo()).toBe("CASA COFFEE");
    expect(subtitulo()).toBe("by Kora · Acesso ao Sistema");
  });

  it("estabelecimento ainda sem nome não é assinado nem gravado no cache como se fosse", async () => {
    // Contrapeso do teste acima: "não sei o nome dele" não pode virar "o nome
    // dele é Kora" — senão a próxima abertura desta origem pinta a plataforma
    // como se fosse a marca do estabelecimento.
    buscarBrandingPorSlug.mockImplementation(() =>
      Promise.resolve({ data: { nome: null, tema: {} }, error: null }));

    await abrir();

    expect(titulo()).toBe("KORA");
    expect(subtitulo()).toBe("Acesso ao Sistema");
    expect(lerBrandingCache()?.nome ?? null).toBe(null);
  });
});

// Run 5, leva 11 — a conta da plataforma batendo na porta do estabelecimento.
//
// Com o Console em endereço próprio, essa sessão é recusada. A recusa era
// SILENCIOSA: quem digitava a senha certa via o botão voltar de "Verificando..."
// para "Entrar" e mais nada — sem erro, sem tentativa gasta, sem pista.
describe("LoginPage, conta da plataforma na porta do estabelecimento (Run 5, leva 11)", () => {
  const PLATAFORMA = { id: 99, name: "Dono da Plataforma", username: "dono", role: "plataforma", permissions: {} };

  // `setAppMock` não dispara re-render, então não dá para simular a TRANSIÇÃO
  // de null para logado: monta já com a sessão de plataforma em pé, que é o
  // estado em que o efeito roda. As rotas-marcador tornam a navegação
  // observável (mesmo padrão de ConsoleRoute.test.jsx).
  const abrirComRotas = async () => {
    const appMock = setAppMock({ currentUser: PLATAFORMA, login: vi.fn(() => Promise.resolve({ ok: true })) });
    await act(async () => {
      renderWithProviders(
        <Routes>
          <Route path="/login"   element={<LoginPage />} />
          <Route path="/console" element={<div>PAINEL DA PLATAFORMA</div>} />
          <Route path="/app"     element={<div>SISTEMA DO ESTABELECIMENTO</div>} />
        </Routes>,
        { route: "/login" },
      );
    });
    return appMock;
  };

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    buscarBrandingPorSlug.mockImplementation(() => Promise.resolve({ data: null, error: null }));
  });

  it("com Console em endereço próprio, a recusa aparece na tela e a sessão é encerrada", async () => {
    mockConsoleAtivo.mockReturnValue(true);

    const appMock = await abrirComRotas();

    expect(screen.getByText(/conta é da plataforma/i)).toBeInTheDocument();
    expect(appMock.logout).toHaveBeenCalled();
    expect(screen.queryByText("PAINEL DA PLATAFORMA")).not.toBeInTheDocument();
  });

  it("sem Console em endereço próprio, a conta da plataforma continua entrando pelo Console", async () => {
    // Contrapeso: a recusa é do cenário "Console tem endereço próprio", não da
    // conta de plataforma em si. Sem este teste, bloquear sempre passaria.
    mockConsoleAtivo.mockReturnValue(false);

    const appMock = await abrirComRotas();

    expect(screen.getByText("PAINEL DA PLATAFORMA")).toBeInTheDocument();
    expect(appMock.logout).not.toHaveBeenCalled();
  });
});

// Rodada 297 (g27 e g22): os rótulos Usuário e Senha não estavam ligados aos
// campos (o leitor de tela lia só o texto de exemplo), e o botão Mostrar senha
// tinha cerca de 25 px de área de toque. O design system pede 44 x 44 px em
// interface de toque (docs/02_DESIGN_SYSTEM/ESPACAMENTOS.md).
describe("LoginPage, campos com rótulo e olho com alvo de toque (rodada 297)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    setAppMock({ currentUser: null, login: vi.fn(() => Promise.resolve({ ok: true })) });
  });

  it("os rótulos Usuário e Senha dão nome aos campos", async () => {
    await abrir();
    expect(screen.getByLabelText("Usuário")).toBe(screen.getByPlaceholderText("Digite seu usuário"));
    expect(screen.getByLabelText("Senha")).toBe(screen.getByPlaceholderText("Digite sua senha"));
  });

  it("o botão Mostrar senha continua fora do rótulo, com nome próprio", async () => {
    await abrir();
    const olho = screen.getByRole("button", { name: "Mostrar senha" });
    expect(olho.closest("label")).toBeNull();
    fireEvent.click(olho);
    expect(screen.getByLabelText("Senha")).toHaveAttribute("type", "text");
  });

  it("o botão do olho tem pelo menos 44 x 44 px, e o campo reserva o espaço dele", () => {
    const css = readFileSync(resolve(process.cwd(), "src/pages/LoginPage.css"), "utf8");
    const regra = (seletor) => css.match(new RegExp(`^${seletor.replace(/[.]/g, "\\.")} \\{([^}]*)\\}`, "m"))?.[1] ?? "";
    const olho = regra(".login-page__olho");
    expect(olho).toMatch(/min-width:\s*44px/);
    expect(olho).toMatch(/min-height:\s*44px/);
    const direita = Number(olho.match(/right:\s*(\d+)px/)?.[1] ?? NaN);
    const reserva = Number(regra(".login-page__input--senha").match(/padding-right:\s*(\d+)px/)?.[1] ?? NaN);
    expect(reserva).toBeGreaterThanOrEqual(direita + 44);
  });
});

// Rodada 341: os Manuais abrem pedindo só o login. Quem saiu com eles abertos deixava o
// endereço para quem entra depois, que caía nos manuais em vez da tela inicial do cargo.
describe("LoginPage, para onde vai quem entra", () => {
  const BIA = { id: 1, name: "Bia", username: "bia", role: "caixa", permissions: { pdv: true } };
  const tela = (pathname) => (
    <MemoryRouter initialEntries={[{ pathname: "/login", state: { from: { pathname } } }]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/app" element={<p>Tela inicial</p>} />
        <Route path="/app/manuais" element={<p>Os Manuais</p>} />
        <Route path="/app/clientes" element={<p>Os Clientes</p>} />
      </Routes>
    </MemoryRouter>
  );

  /** Entra pelo formulário: a sessão nasce com o login ainda respondendo, como no app. */
  async function entrarPelaSenha(vindoDe) {
    let rerender;
    const login = vi.fn(() => { setAppMock({ currentUser: BIA, login }); rerender(tela(vindoDe)); return new Promise(() => {}); });
    setAppMock({ currentUser: null, login });
    await act(async () => { ({ rerender } = render(tela(vindoDe))); });
    digitar("Digite seu usuário", "bia");
    digitar("Digite sua senha", "SenhaCerta#123");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Entrar/ })); });
    expect(login).toHaveBeenCalledTimes(1);
  }

  // Ajuste da revisão: o roteador abre os manuais também com a barra no fim e com maiúscula, e
  // esses dois endereços escapavam da regra.
  it.each(["/app/manuais", "/app/manuais/", "/app/Manuais"])("quem entra pela senha depois de alguém que saiu dos manuais (%s) vai para a tela inicial", async (endereco) => {
    await entrarPelaSenha(endereco);
    expect(screen.getByText("Tela inicial")).toBeInTheDocument();
  });

  it("vindo de outra tela, volta a ela, como antes", async () => {
    await entrarPelaSenha("/app/clientes");
    expect(screen.getByText("Os Clientes")).toBeInTheDocument();
  });

  it("a sessão que só voltou, numa aba nova, segue para os manuais que a pessoa abriu", async () => {
    setAppMock({ currentUser: BIA });
    await act(async () => { render(tela("/app/manuais")); });
    expect(screen.getByText("Os Manuais")).toBeInTheDocument();
  });
});
