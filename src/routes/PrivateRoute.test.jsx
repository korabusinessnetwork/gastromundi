// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { Routes, Route } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import PrivateRoute from "./PrivateRoute";

const gerente = { id: 1, name: "Gerente Teste", username: "gerente1", role: "gerente", permissions: { pdv: true, financeiro: true } };

function renderRota(overrides = {}, routeProps = {}) {
  setAppMock({ currentUser: gerente, moduloHabilitado: () => true, ...overrides });
  return renderWithProviders(
    <Routes>
      <Route path="/" element={<PrivateRoute {...routeProps}><div>Conteúdo protegido</div></PrivateRoute>} />
      <Route path="/app/pdv" element={<div>Frente de Caixa</div>} />
      <Route path="/login" element={<div>Tela de login</div>} />
    </Routes>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("PrivateRoute, Fase 5 (bloqueio total por assinatura, ADR-006 §4)", () => {
  it("assinatura ativa: renderiza o conteúdo normalmente", () => {
    renderRota({ assinatura: { status: "ativo", diasParaVencer: 20, statusConfirmado: true } });

    expect(screen.getByText("Conteúdo protegido")).toBeInTheDocument();
  });

  it("assinatura em carência: ainda renderiza o conteúdo (só bloqueado impede)", () => {
    renderRota({ assinatura: { status: "carencia", diasParaVencer: -1, statusConfirmado: true } });

    expect(screen.getByText("Conteúdo protegido")).toBeInTheDocument();
  });

  it("assinatura bloqueada: mostra a tela de aviso em vez do conteúdo, mesmo tendo permissão/módulo", () => {
    renderRota({ assinatura: { status: "bloqueado", diasParaVencer: -10, statusConfirmado: true } }, { requiredPermission: "pdv" });

    expect(screen.queryByText("Conteúdo protegido")).not.toBeInTheDocument();
    expect(screen.getByText(/sua mensalidade está atrasada/i)).toBeInTheDocument();
  });

  it("assinatura bloqueada tem prioridade sobre a checagem de módulo (não mostra convite a upgrade, mostra o bloqueio)", () => {
    renderRota(
      { assinatura: { status: "bloqueado", diasParaVencer: -10, statusConfirmado: true }, moduloHabilitado: () => false },
      { requiredModulo: "financeiro", moduloLabel: "Financeiro" },
    );

    expect(screen.queryByText(/não está no seu plano/i)).not.toBeInTheDocument();
    expect(screen.getByText(/sua mensalidade está atrasada/i)).toBeInTheDocument();
  });

  it("sem tenant/assinatura carregada ainda (null): não bloqueia, evita falso positivo antes do bootstrap terminar", () => {
    renderRota({ assinatura: null });

    expect(screen.getByText("Conteúdo protegido")).toBeInTheDocument();
  });

  it("status ainda NÃO confirmado pelo banco: não bloqueia, mesmo o cálculo local dizendo 'bloqueado'", () => {
    // O bloqueio falso do relatório de testes: o status calculado no
    // navegador dizia 'bloqueado' e a tela cheia aparecia logo após o
    // login, sumindo ao recarregar. Enquanto o banco não confirma, o app
    // segue normal — quem barra de verdade é a RLS.
    renderRota({ assinatura: { status: "bloqueado", diasParaVencer: -10, statusConfirmado: false } });

    expect(screen.getByText("Conteúdo protegido")).toBeInTheDocument();
    expect(screen.queryByText(/sua mensalidade está atrasada/i)).not.toBeInTheDocument();
  });

  it("bootstrap ainda em voo (loading): não bloqueia nem com status confirmado", () => {
    renderRota({ loading: true, assinatura: { status: "bloqueado", diasParaVencer: -10, statusConfirmado: true } });

    expect(screen.getByText("Conteúdo protegido")).toBeInTheDocument();
  });

  it("a tela de bloqueio oferece saída (Sair), nunca é um beco sem saída", () => {
    renderRota({ assinatura: { status: "bloqueado", diasParaVencer: -10, statusConfirmado: true } });

    expect(screen.getByRole("button", { name: /sair/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /já paguei/i })).toBeInTheDocument();
  });

  it("continua redirecionando para /login quando não autenticado, independente da assinatura", () => {
    renderRota({ currentUser: null, assinatura: { status: "bloqueado", diasParaVencer: -10, statusConfirmado: true } });

    expect(screen.getByText("Tela de login")).toBeInTheDocument();
  });
});

describe("PrivateRoute, gating de módulo por plano (ADR-005, camada 1)", () => {
  it("módulo incluído no plano: renderiza o conteúdo", () => {
    renderRota({ moduloHabilitado: (m) => m === "financeiro" }, { requiredModulo: "financeiro", moduloLabel: "Financeiro" });

    expect(screen.getByText("Conteúdo protegido")).toBeInTheDocument();
  });

  it("módulo fora do plano: convida ao upgrade nomeando a tela, sem quebrar nem redirecionar", () => {
    renderRota({ moduloHabilitado: () => false }, { requiredModulo: "financeiro", moduloLabel: "Financeiro" });

    expect(screen.queryByText("Conteúdo protegido")).not.toBeInTheDocument();
    expect(screen.getByText(/Financeiro não está no seu plano atual/i)).toBeInTheDocument();
    // Redirecionar aqui geraria laço (a rota de destino pode ter o mesmo gate).
    expect(screen.queryByText("Frente de Caixa")).not.toBeInTheDocument();
  });

  it("sem rótulo, o convite fala de 'Este recurso', nunca 'undefined' na tela", () => {
    renderRota({ moduloHabilitado: () => false }, { requiredModulo: "financeiro" });

    expect(screen.getByText(/Este recurso não está no seu plano atual/i)).toBeInTheDocument();
    expect(screen.queryByText(/undefined/i)).not.toBeInTheDocument();
  });

  it("falta de permissão é resolvida antes do plano: redireciona em vez de convidar ao upgrade", () => {
    // Ordem importa: o gerente sem a permissão da rota é levado para a casa
    // dele. Convidar ao upgrade quem nem podia entrar na tela sugeriria que
    // pagar mais resolveria — e não resolve, o que falta é permissão.
    renderRota(
      { moduloHabilitado: () => false },
      { requiredPermission: "clientes", requiredModulo: "clientes", moduloLabel: "Clientes" },
    );

    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
    expect(screen.queryByText(/não está no seu plano/i)).not.toBeInTheDocument();
  });
});

// Rotas suficientes para observar PARA ONDE a negação de permissão redireciona.
function renderComDestinos(overrides = {}, routeProps = {}) {
  setAppMock({ currentUser: gerente, moduloHabilitado: () => true, ...overrides });
  return renderWithProviders(
    <Routes>
      <Route path="/app/clientes" element={<PrivateRoute {...routeProps}><div>Conteúdo protegido</div></PrivateRoute>} />
      <Route path="/app/pdv" element={<div>Frente de Caixa</div>} />
      <Route path="/palm" element={<div>Tela do Palm</div>} />
      <Route path="/login" element={<div>Tela de login</div>} />
    </Routes>,
    { route: "/app/clientes" },
  );
}

describe("PrivateRoute, negação de permissão manda para casa acessível (anti-laço)", () => {
  it("gerente (pdv) sem a permissão da rota vai para o PDV, sua primeira casa", () => {
    renderComDestinos({}, { requiredPermission: "clientes" });

    expect(screen.queryByText("Conteúdo protegido")).not.toBeInTheDocument();
    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
  });

  it("garçom (palm, sem pdv) sem a permissão da rota vai para o Palm, não para o PDV (o laço antigo)", () => {
    const garcom = { id: 2, name: "Garçom", username: "garcom1", role: "garcom", permissions: { palm: true } };
    renderComDestinos({ currentUser: garcom }, { requiredPermission: "clientes" });

    expect(screen.getByText("Tela do Palm")).toBeInTheDocument();
    expect(screen.queryByText("Frente de Caixa")).not.toBeInTheDocument();
  });

  it("usuário sem nenhuma permissão de navegação vê 'sem acesso' em vez de entrar em laço de redirecionamento", () => {
    const semNada = { id: 3, name: "Sem Acesso", username: "vazio", role: "garcom", permissions: {} };
    renderComDestinos({ currentUser: semNada }, { requiredPermission: "clientes" });

    expect(screen.getByText(/ainda não tem acesso/i)).toBeInTheDocument();
    expect(screen.queryByText("Frente de Caixa")).not.toBeInTheDocument();
    expect(screen.queryByText("Tela do Palm")).not.toBeInTheDocument();
  });
});

// Rodada 280 (TD068, item 4): a Gestão abre para quem tem qualquer uma das
// permissões das seções dela. A rota aceita a lista e confere uma de cada vez.
describe("PrivateRoute, rota que abre por uma permissão entre várias", () => {
  it("abre quando a pessoa tem uma das permissões da lista", () => {
    renderRota({}, { requiredPermission: ["configuracoes", "financeiro", "relatorio"] });
    expect(screen.getByText("Conteúdo protegido")).toBeInTheDocument();
  });

  it("devolve à tela inicial quando não tem nenhuma", () => {
    renderRota({}, { requiredPermission: ["configuracoes", "relatorio"] });
    expect(screen.queryByText("Conteúdo protegido")).not.toBeInTheDocument();
    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
  });
});

// Rodada 290 (g17): ao recarregar a página, a sessão era aberta com as
// permissões do padrão do cargo, e a matriz "Permissões por cargo" do
// estabelecimento só chegava com a carga. Nesse intervalo a rota redirecionava
// quem tinha a permissão pela matriz (o caixa com Cadastro de produtos voltava
// para a Frente de Caixa no F5 do Delivery). Enquanto a carga do
// estabelecimento não termina, a falta de permissão ainda não é certa: a rota
// espera, sem mostrar a tela e sem mandar para outra.
describe("PrivateRoute, a permissão que ainda pode chegar com a carga (rodada 290)", () => {
  const caixa = { id: 5, name: "Carla Caixa", username: "carla", role: "caixa", permissions: { pdv: true, palm: true } };

  it("com a carga em andamento, a falta de permissão espera, sem a tela e sem redirecionar", () => {
    renderComDestinos({ currentUser: caixa, loading: true }, { requiredPermission: "clientes" });

    expect(screen.getByRole("status")).toHaveTextContent("Conferindo o seu acesso…");
    expect(screen.queryByText("Conteúdo protegido")).not.toBeInTheDocument();
    expect(screen.queryByText("Frente de Caixa")).not.toBeInTheDocument();
  });

  it("quando a carga termina sem a permissão, aí sim manda para a primeira tela que a pessoa abre", () => {
    renderComDestinos({ currentUser: caixa, loading: false }, { requiredPermission: "clientes" });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
  });

  it("com a permissão em mãos, a tela abre mesmo com a carga em andamento", () => {
    renderComDestinos({ currentUser: { ...caixa, permissions: { ...caixa.permissions, clientes: true } }, loading: true }, { requiredPermission: "clientes" });

    expect(screen.getByText("Conteúdo protegido")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("sem login, a carga em andamento não segura ninguém fora da tela de login", () => {
    renderComDestinos({ currentUser: null, loading: true }, { requiredPermission: "clientes" });

    expect(screen.getByText("Tela de login")).toBeInTheDocument();
  });
});
