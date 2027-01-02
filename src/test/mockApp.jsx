import { vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { render } from "@testing-library/react";

/**
 * Helper de render para testes de componente do PDV/DesktopLayout.
 *
 * Escolha de design: contexto FAKE em vez do AppProvider real.
 *
 * O AppProvider real dispara side effects pesados no mount (sessão do
 * Supabase Auth, 3 canais Realtime, bootstrap com ~7 queries em
 * paralelo) que não interessam a estes testes e tornariam a suíte
 * lenta e instável (setup assíncrono, timing de useEffect). Como os
 * componentes só consomem o *shape* de `useApp()`, substituir o
 * módulo inteiro (`vi.mock("@/context/AppContext", ...)`) por um
 * `useApp()` que devolve um objeto controlado pelo teste é mais
 * simples e determinístico — e ainda exercita o código real dos
 * componentes/hooks do PDV, que é o que importa para essas suítes.
 *
 * Uso (cada arquivo de teste precisa chamar vi.mock, pois o mock é
 * por módulo e hoisted pelo Vitest):
 *
 *   vi.mock("@/context/AppContext", async () => {
 *     const { ganchosDoMock } = await import("@/test/mockApp");
 *     return { ...ganchosDoMock, AppProvider: ({ children }) => children };
 *   });
 *
 *   import { setAppMock } from "@/test/mockApp";
 *   setAppMock({ currentUser: {...}, addSale: vi.fn(), ... });
 */

let currentMock = null;

export function mockUseApp() {
  if (!currentMock) {
    throw new Error("setAppMock(...) precisa ser chamado antes de renderizar (veja src/test/mockApp.jsx)");
  }
  return currentMock;
}

/** Valores/spies padrão — suficiente para a maioria dos testes; sobrescreva o que precisar. */
/**
 * Todos os ganchos do contexto apontando para o mesmo mock (fase 2 do plano de
 * refatoração). O mock é um superconjunto: cada gancho devolve o objeto
 * inteiro, e a tela lê só o que precisa. Uso no `vi.mock` do teste:
 *
 *   return { ...ganchosDoMock, AppProvider: ({ children }) => children };
 */
export const ganchosDoMock = {
  useSessao: mockUseApp,
  useOffline: mockUseApp,
  useConfig: mockUseApp,
  useCatalogo: mockUseApp,
  useComandas: mockUseApp,
  useCaixa: mockUseApp,
};

export function createAppMockValue(overrides = {}) {
  const valor = criarValorDoMock(overrides);
  // Ajuste 2 da revisão da rodada 212: o cargo com que a fila e o aviso das
  // vendas guardadas decidem. Sem token nos testes de tela, é o da aba, como no
  // OfflineProvider; o teste que quer o token de outro cargo o passa.
  return "cargoDaSessao" in overrides ? valor : { ...valor, cargoDaSessao: valor.currentUser?.role ?? null };
}

function criarValorDoMock(overrides) {
  return {
    loading: false,
    products: [],
    pending: [],
    sales: [],
    users: [],
    fechamentos: [],
    fundoAtual: 0,
    caixaAberto: true,
    sessaoAbertaEm: null,
    meiosPagamento: ["dinheiro", "credito", "debito", "pix"],
    // Fase 2 — camada de comercialização: por padrão nos testes, todos os
    // módulos habilitados (equivalente ao tenant real hoje, plano avançado)
    // — sobrescreva `tenant`/`moduloHabilitado` nos testes de gating.
    tenant: { id: "t1", nome: "GastroMundi", slug: "gastromundi", tema: {}, planoCodigo: "avancado", modulosDisponiveis: null, addonsAtivos: [] },
    moduloHabilitado: () => true,
    // Fase 3 — add-ons: por padrão nos testes, nenhum ativo (igual ao tenant
    // real hoje) — sobrescreva `addonHabilitado` nos testes de NF-e/TEF.
    addonHabilitado: () => false,
    // Fase 4 — billing: por padrão nos testes, assinatura ativa e em dia
    // (igual ao tenant real hoje) — sobrescreva `assinatura` nos testes de banner.
    assinatura: { status: "ativo", diasParaVencer: 30, carenciaDias: 3, valorMensal: 0, dataVencimento: null },
    estoque: {},
    estoqueMinimos: {},
    currentUser: { id: 1, name: "Operador Teste", username: "teste", role: "admin", permissions: {} },
    isMobile: false,
    lancadas: new Set(),
    addLancada: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    // Escritas devolvem { error: null } — mesmo contrato do AppContext real
    // (Leva 1): o chamador sempre checa o .error do resultado.
    addPending: vi.fn(() => Promise.resolve({ error: null })),
    removePending: vi.fn(() => Promise.resolve({ error: null })),
    updatePending: vi.fn(() => Promise.resolve({ error: null })),
    // TD036 (rodada 207): cancelar comanda e item com a senha conferida no banco.
    cancelarComandaComSenha: vi.fn(() => Promise.resolve({ error: null, itensCancelados: 0, autorizadoPor: null })),
    cancelarItensComSenha: vi.fn(() => Promise.resolve({ error: null, items: [], total: 0, autorizadoPor: null })),
    // Leva 14 — trava de edição de comanda: por padrão os testes adquirem
    // a trava com sucesso (sem bloqueio) — sobrescreva nos testes da trava.
    adquirirTrava: vi.fn(() => Promise.resolve({ ok: true })),
    liberarTrava: vi.fn(() => Promise.resolve({ error: null })),
    renovarTrava: vi.fn(() => Promise.resolve({ ok: true })),
    // Rodada 348: por que a comanda da tela sumiu da lista. Por padrão, porque fechou mesmo.
    conferirSeFechou: vi.fn(() => Promise.resolve({ fechou: true, aberta: null })),
    porNaLista: vi.fn(),
    addProduct: vi.fn(),
    updateProduct: vi.fn(),
    removeProduct: vi.fn(),
    addSale: vi.fn(),
    // Leva 15.3 — cancelamento de venda fechada
    cancelarVendaFechada: vi.fn(() => Promise.resolve({ error: null })),
    addUser: vi.fn(),
    updateUser: vi.fn(),
    removeUser: vi.fn(),
    addFechamento: vi.fn(() => Promise.resolve({ error: null })),
    setFundoAtual: vi.fn(() => Promise.resolve({ error: null })),
    setCaixaAberto: vi.fn(() => Promise.resolve({ error: null })),
    setSessaoAbertaEm: vi.fn(() => Promise.resolve({ error: null })),
    setMeiosPagamento: vi.fn(() => Promise.resolve({ error: null })),
    updateEstoque: vi.fn(() => Promise.resolve({ error: null })),
    baixarEstoque: vi.fn(() => Promise.resolve({ error: null })),
    registrarEntradaNoEstoque: vi.fn(() => Promise.resolve({ error: null })),
    recarregarEstoque: vi.fn(() => Promise.resolve()),
    setMinimoEstoque: vi.fn(() => Promise.resolve({ error: null })),
    taxaServico: false,
    setTaxaServico: vi.fn(() => Promise.resolve({ error: null })),
    modoPdv: "salao",
    setModoPdv: vi.fn(() => Promise.resolve({ error: null })),
    percentualTaxa: 10,
    setPercentualTaxa: vi.fn(() => Promise.resolve({ error: null })),
    metodosCustom: [],
    // Devolve { error } como o AppContext real (gravarConfig) — quem chama
    // desestrutura o retorno, então um vi.fn() "pelado" estouraria.
    setMetodosCustom: vi.fn(() => Promise.resolve({ error: null })),
    // Leva 12 — offline-first no checkout: por padrão os testes rodam
    // "online" com TEF no crédito/débito (igual ao default real).
    redeOnline: true,
    metodosTef: ["credito", "debito"],
    setMetodosTef: vi.fn(() => Promise.resolve({ error: null })),
    enfileirarOffline: vi.fn(),
    pendenciasOffline: 0,
    // Rodada 210: nenhuma venda guardada esperando um gerente.
    vendasGuardadas: [],
    opsGuardadas: 0,
    esperaDaFila: { motivo: null, quantidade: 0 },
    pendenciasDaSessao: 0,
    liberarVendaGuardada: vi.fn(),
    // Rodada 317: a venda do cliente excluído sobe sem ele, ou com outro.
    trocarClienteDaVendaGuardada: vi.fn(() => ({ error: null })),
    loginEhODaTela: vi.fn(() => true),
    // F005 — sangria/suprimento: por padrão nenhum movimento na sessão e o
    // limite padrão de retirada sem autorização.
    movimentosCaixa: [],
    faltamVendas: false,
    registrarMovimentoCaixa: vi.fn(() => Promise.resolve({ error: null })),
    conferirCaixaAberto: vi.fn(() => Promise.resolve({})),
    // Rodada 235: ninguém saiu nem entrou nesta aba.
    aindaNesteEstabelecimento: vi.fn(() => true),
    aindaComQuemPediu: vi.fn(() => true),
    limiteSangria: 200,
    setLimiteSangria: vi.fn(() => Promise.resolve({ error: null })),
    ...overrides,
  };
}

/** Define (ou redefine) o valor que os ganchos do contexto devolvem neste teste. */
export function setAppMock(overrides = {}) {
  currentMock = createAppMockValue(overrides);
  return currentMock;
}

export function renderWithProviders(ui, { route = "/" } = {}) {
  return render(<MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>);
}
