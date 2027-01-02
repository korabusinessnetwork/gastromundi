// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
const logAction = vi.fn();
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: (...a) => logAction(...a) }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));

import { supabase } from "@/lib/supabase";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";
import { setAppMock, renderWithProviders } from "@/test/mockApp";
import PDVView from "./index";

const DONA = { id: 1, name: "Ana", username: "ana", role: "admin", permissions: { pdv: true, produtos: true, configuracoes: true } };
const VENDA = { id: "v1", total: 10, at: new Date().toISOString(), items: [] };
const COMANDA = { id: "c1", comanda: "12", status: "open", items: [{ id: 1, name: "Café", price: 8, qty: 1 }], total: 8 };
/** A tela tem o caixa como aberto e o banco nunca o viu aberto: a leitura das vendas da abertura falhou. */
const NUNCA_ABERTO = { caixaAberto: true, caixaNuncaAberto: true, sessaoAbertaEm: null };

let n = 0;
const tenantDaVez = () => `t-pdv-${n}`;
/** Estabelecimento novo, com o cardápio, o atendimento e a equipe resolvidos. */
function novo(extra = {}) {
  const tenantId = tenantDaVez();
  return {
    currentUser: DONA, users: [DONA], tenant: { id: tenantId }, configLidaDe: tenantId,
    assinatura: { status: "ativo", statusConfirmado: true }, pending: [], sales: [],
    products: [{ id: 1, name: "Café", price: 8, category: "Cafés", active: true, tenant_id: tenantId }],
    modoPdvConfirmado: true, equipePulada: true, ...extra,
  };
}

const notify = vi.fn();
async function abrir(extra) {
  const token = tokenDe({ tenantId: tenantDaVez(), cargo: "admin" });
  guardarTokenDeTeste(token);
  supabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: token } } });
  setAppMock(novo(extra));
  const tela = renderWithProviders(<PDVView notify={notify} />);
  await act(async () => {});
  return {
    ...tela,
    mudar: async (outro) => {
      setAppMock(novo({ ...extra, ...outro }));
      await act(async () => { tela.rerender(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>); });
    },
  };
}
const tocar = (nome) => act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });

beforeEach(() => {
  n += 1;
  vi.clearAllMocks();
  supabase.reset();
  supabase.setRpcResult("assinatura_atual_ativa", { data: true, error: null });
  window.localStorage.clear();
});

describe("Frente de Caixa, Primeiros passos com o caixa fechado", () => {
  it("estabelecimento novo vê o guia no lugar do aviso de caixa fechado", async () => {
    await abrir({ caixaAberto: false, products: [], modoPdvConfirmado: false, equipePulada: false });
    expect(screen.getByRole("heading", { name: "Primeiros passos" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cadastrar produtos" })).toBeInTheDocument();
    expect(screen.queryByText("Caixa fechado")).toBeNull();
  });

  it("recolher traz o aviso de caixa fechado de volta, com o guia numa linha", async () => {
    await abrir({ caixaAberto: false });
    await tocar("Recolher");
    expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Primeiros passos.*3 de 4/ })).toBeInTheDocument();
  });

  // Ajuste 1 da revisão. O aviso mandava procurar o botão no menu; quem pode
  // abrir encontra o botão ali mesmo.
  it("com o guia recolhido, o aviso traz o botão que abre o caixa", async () => {
    await abrir({ caixaAberto: false });
    await tocar("Recolher");
    expect(screen.queryByText(/no fim do menu ao lado/)).toBeNull();
    await tocar("Abrir caixa");
    expect(screen.getByPlaceholderText("0,00")).toBeInTheDocument();
  });

  // Ajuste da revisão: quem tem comanda esperando, ou já quer vender, abre o caixa daqui.
  it("comanda esperando antes da primeira venda: o quadro diz, e o caixa abre dali", async () => {
    await abrir({ caixaAberto: false, products: [], modoPdvConfirmado: false, equipePulada: false, pending: [COMANDA, { ...COMANDA, id: "c2", status: "closed" }] });
    expect(screen.getByText("Há 1 comanda aberta. Abra o caixa para receber.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cadastrar produtos" })).toBeInTheDocument();
    await tocar("Abrir caixa");
    expect(screen.getByPlaceholderText("0,00")).toBeInTheDocument();
  });

  it("com o guia recolhido, o aviso de caixa fechado também diz a comanda que espera", async () => {
    await abrir({ caixaAberto: false, pending: [COMANDA] });
    await tocar("Recolher");
    expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
    expect(screen.getByText("Há 1 comanda aberta. Abra o caixa para receber.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Abrir caixa" })).toHaveLength(1);
  });

  // Ajuste da revisão: a janela entrava como última da tela e tirava do quadro a
  // regra que o centraliza, e ele pulava para baixo por trás dela.
  it("abrir a janela do caixa não tira do quadro o que o mantém no lugar", async () => {
    const { container } = await abrir({ caixaAberto: false });
    const quadro = () => container.querySelector(".pdv__lock-guia").className;
    const antes = quadro();
    expect(antes).toContain("pdv__lock-guia--inteiro");
    await tocar("Abrir caixa");
    expect(screen.getByPlaceholderText("0,00")).toBeInTheDocument();
    expect(quadro()).toBe(antes);
  });

  it("estabelecimento que nunca abriu o caixa vê o quadro, e não a tela de vender", async () => {
    await abrir(NUNCA_ABERTO);
    expect(screen.getByRole("heading", { name: "Primeiros passos" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Abrir caixa" })).toBeInTheDocument();
    expect(screen.queryByText(/O caixa já está aberto/)).toBeNull();
    expect(screen.queryByText("Frente de Caixa")).toBeNull();
  });

  it("no último passo, o caixa abre ali mesmo, com o registro de quem abriu", async () => {
    const abrirCaixa = vi.fn(async () => ({ error: null }));
    await abrir({ caixaAberto: false, abrirCaixa });
    await tocar("Abrir caixa");
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "0" } });
    await tocar("✓ Abrir Caixa");
    expect(abrirCaixa).toHaveBeenCalledWith(0);
    expect(logAction).toHaveBeenCalledWith("ana", "caixa:abrir", expect.objectContaining({ fundo: 0, name: "Ana", role: "admin" }));
    expect(screen.queryByPlaceholderText("0,00")).toBeNull();
  });

  it("se o caixa não abrir, avisa e deixa tentar de novo", async () => {
    const abrirCaixa = vi.fn(async () => ({ error: { code: "falha", message: "Não deu para abrir o caixa." } }));
    await abrir({ caixaAberto: false, abrirCaixa });
    await tocar("Abrir caixa");
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "50" } });
    await tocar("✓ Abrir Caixa");
    expect(notify).toHaveBeenCalledWith("Não deu para abrir o caixa.", "err");
    expect(screen.getByPlaceholderText("0,00")).toBeInTheDocument();
    expect(logAction).not.toHaveBeenCalled();
  });

  it("caixa já aberto em outro aparelho: avisa e a janela sai", async () => {
    const abrirCaixa = vi.fn(async () => ({ error: { code: "caixa_ja_aberto", message: "O caixa já está aberto." } }));
    await abrir({ caixaAberto: false, abrirCaixa });
    await tocar("Abrir caixa");
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "50" } });
    await tocar("✓ Abrir Caixa");
    expect(notify).toHaveBeenCalledWith("O caixa já está aberto.", "err");
    expect(screen.queryByPlaceholderText("0,00")).toBeNull();
  });

  it("aberto em outro aparelho com a janela na tela: avisa, a janela sai e não volta sozinha", async () => {
    const tela = await abrir({ caixaAberto: false });
    await tocar("Abrir caixa");
    await tela.mudar({ caixaAberto: true });
    expect(screen.queryByPlaceholderText("0,00")).toBeNull();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith("O caixa já está aberto.");

    // Vendeu e fechou o caixa pelo menu, com a Frente de Caixa ainda na tela.
    await tela.mudar({ caixaAberto: true, sales: [VENDA] });
    await tela.mudar({ caixaAberto: false, sales: [VENDA] });
    expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("0,00")).toBeNull();
  });

  it("abrir por aqui não diz que o caixa já estava aberto, nem quando a tela muda antes da resposta", async () => {
    let responder;
    const abrirCaixa = vi.fn(() => new Promise((ok) => { responder = ok; }));
    const tela = await abrir({ caixaAberto: false, abrirCaixa });
    await tocar("Abrir caixa");
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "0" } });
    await tocar("✓ Abrir Caixa");
    await tela.mudar({ caixaAberto: true, abrirCaixa });
    await act(async () => { responder({ error: null }); });
    expect(notify).not.toHaveBeenCalled();
    expect(logAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByPlaceholderText("0,00")).toBeNull();
  });

  it.each([
    ["fechado", { caixaAberto: false }],
    ["que nunca foi aberto", NUNCA_ABERTO],
  ])("caixa %s: venda que chega com a janela aberta não fecha a janela de quem está digitando", async (_nome, caixa) => {
    const tela = await abrir(caixa);
    await tocar("Abrir caixa");
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "50" } });
    await tela.mudar({ sales: [VENDA] });
    // O fundo é o campo de dinheiro (rodada 330), que é texto.
    expect(screen.getByPlaceholderText("0,00")).toHaveValue("50");
  });

  it("restaurante que já vende continua com o aviso de sempre", async () => {
    supabase.setTableResult("vendas", { data: [{ id: "antiga" }], error: null });
    await abrir({ caixaAberto: false });
    expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
    expect(screen.getByText(/no fim do menu ao lado/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Abrir caixa" })).toBeNull();
    expect(screen.queryByText("Primeiros passos")).toBeNull();
  });

  // No celular o menu fica escondido atrás de um botão: "ao lado" não há nada.
  it("no celular, restaurante que já vende abre o caixa pelo próprio aviso", async () => {
    const largura = window.innerWidth;
    window.innerWidth = 390;
    try {
      supabase.setTableResult("vendas", { data: [{ id: "antiga" }], error: null });
      await abrir({ caixaAberto: false, pending: [COMANDA] });
      expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
      expect(screen.getByText("Há 1 comanda aberta. Abra o caixa para receber.")).toBeInTheDocument();
      expect(screen.queryByText(/no fim do menu ao lado/)).toBeNull();
      await tocar("Abrir caixa");
      expect(screen.getByPlaceholderText("0,00")).toBeInTheDocument();
    } finally { window.innerWidth = largura; }
  });

  it("no celular, quem o banco não deixa abrir não vê o botão", async () => {
    const largura = window.innerWidth;
    window.innerWidth = 390;
    try {
      await abrir({ caixaAberto: false, currentUser: { ...DONA, role: "garcom", permissions: { pdv: true, palm: true } } });
      expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Abrir caixa" })).toBeNull();
      expect(screen.getByText("Para vender, o caixa precisa estar aberto. Peça ao responsável para abrir.")).toBeInTheDocument();
    } finally { window.innerWidth = largura; }
  });

  // Abrir o caixa chama o banco: sem internet a pessoa contava a gaveta à toa.
  it.each([
    ["a rede caiu", { redeOnline: false }],
    ["o sistema abriu sem internet", { abriuSemInternet: true }],
  ])("no celular, %s: não oferece Abrir caixa e diz por quê", async (_nome, rede) => {
    const largura = window.innerWidth;
    window.innerWidth = 390;
    try {
      supabase.setTableResult("vendas", { data: [{ id: "antiga" }], error: null });
      await abrir({ caixaAberto: false, ...rede });
      expect(screen.queryByRole("button", { name: "Abrir caixa" })).toBeNull();
      expect(screen.getByText("Sem internet, não dá para abrir o caixa. Quando ela voltar, o botão Abrir caixa aparece aqui.")).toBeInTheDocument();
    } finally { window.innerWidth = largura; }
  });

  it("sem conseguir ler as vendas, também fica o aviso de sempre", async () => {
    supabase.setTableError("vendas", { message: "Failed to fetch" });
    await abrir({ caixaAberto: false });
    expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
    expect(screen.queryByText("Primeiros passos")).toBeNull();
  });
});

// Ajuste da revisão: o aviso Caixa fechado do celular tem o botão Abrir caixa, e
// ele traz para cá. Quem já tocou nele não deve ter de tocar de novo.
describe("Frente de Caixa, quem chega pelo Abrir caixa do celular", () => {
  const DO_CELULAR = [{ pathname: "/app/pdv", state: { abrirCaixa: true } }];
  async function chegar(extra) {
    setAppMock(novo(extra));
    const tela = render(<MemoryRouter initialEntries={DO_CELULAR}><PDVView notify={notify} /></MemoryRouter>);
    await act(async () => {});
    return {
      mudar: async (outro) => {
        setAppMock(novo({ ...extra, ...outro }));
        await act(async () => { tela.rerender(<MemoryRouter initialEntries={DO_CELULAR}><PDVView notify={notify} /></MemoryRouter>); });
      },
    };
  }
  const janela = () => screen.queryByPlaceholderText("0,00");

  it("a janela já está aberta, e fechada não volta", async () => {
    const tela = await chegar({ caixaAberto: false });
    expect(janela()).toBeInTheDocument();
    await tocar("Cancelar");
    expect(janela()).toBeNull();
    await tela.mudar({ sales: [VENDA] });
    expect(janela()).toBeNull();
  });

  it("com a abertura do sistema ainda carregando, espera ela terminar", async () => {
    const tela = await chegar({ caixaAberto: true, loading: true });
    expect(janela()).toBeNull();
    await tela.mudar({ caixaAberto: false, loading: false });
    expect(janela()).toBeInTheDocument();
  });

  it("o caixa já foi aberto em outro aparelho: vai direto para a tela de vender", async () => {
    await chegar({ caixaAberto: true, sales: [VENDA] });
    expect(janela()).toBeNull();
    expect(notify).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Buscar comanda pelo número")).toBeInTheDocument();
  });
});

// Ajuste da revisão. Só acontece quando a leitura das vendas da abertura falhou: o
// app fica com o caixa aberto, e o banco nunca o viu aberto.
describe("Frente de Caixa, enquanto não se sabe se o caixa está aberto", () => {
  /** A pergunta "já houve venda?" fica no ar até o teste responder. */
  function segurarResposta() {
    let soltar;
    supabase.setTableHandler("vendas", () => new Promise((ok) => { soltar = (linhas) => ok({ data: linhas, error: null }); }));
    return (linhas) => act(async () => { soltar(linhas); });
  }
  const telaDeVender = () => screen.queryByLabelText("Buscar comanda pelo número");

  it("última venda há mais de 90 dias: vê Conectando ao caixa, nunca Caixa fechado, e depois a tela de vender", async () => {
    const responder = segurarResposta();
    await abrir(NUNCA_ABERTO);
    expect(screen.getByText("Conectando ao caixa…")).toBeInTheDocument();
    expect(screen.queryByText("Caixa fechado")).toBeNull();
    await responder([{ id: "antiga" }]);
    expect(telaDeVender()).toBeInTheDocument();
    expect(screen.queryByText(/Primeiros passos/)).toBeNull();
  });

  it("estabelecimento novo: do Conectando ao caixa vai direto para o quadro", async () => {
    const responder = segurarResposta();
    await abrir(NUNCA_ABERTO);
    expect(screen.getByText("Conectando ao caixa…")).toBeInTheDocument();
    await responder([]);
    expect(screen.getByRole("heading", { name: "Primeiros passos" })).toBeInTheDocument();
    expect(telaDeVender()).toBeNull();
  });

  it("o banco demorou: a tela de vender aparece, e a resposta que chega depois não a troca", async () => {
    vi.useFakeTimers();
    try {
      const responder = segurarResposta();
      await abrir(NUNCA_ABERTO);
      await act(async () => { vi.advanceTimersByTime(5000); });
      expect(telaDeVender()).toBeInTheDocument();
      await responder([]);
      expect(telaDeVender()).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Primeiros passos, 3 de 4" })).toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  });

  // No celular a tela de vender não tem cabeçalho nem menu à vista: se ela
  // aparecesse com o caixa fechado, não haveria onde abrir.
  it("celular com o caixa fechado: o banco demorou mais que o prazo, e continua fechado, com o Abrir caixa", async () => {
    const largura = window.innerWidth;
    window.innerWidth = 390;
    vi.useFakeTimers();
    try {
      segurarResposta();
      await abrir({ caixaAberto: false });
      await act(async () => { vi.advanceTimersByTime(5000); });
      expect(telaDeVender()).toBeNull();
      expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Abrir caixa" })).toBeInTheDocument();
    } finally { vi.useRealTimers(); window.innerWidth = largura; }
  });

  it("no meio do uso, a conferência que responde depois não troca a tela nem fecha a janela aberta", async () => {
    // Pedido guardado sem internet: a conferência espera a fila subir.
    const tela = await abrir({ ...NUNCA_ABERTO, pendenciasDaSessao: 1 });
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Nova Comanda/i })[0]); });
    expect(screen.getByText("Informe o nome ou número da mesa")).toBeInTheDocument();

    const responder = segurarResposta();
    await tela.mudar({ pendenciasDaSessao: 0 });
    expect(screen.queryByText("Conectando ao caixa…")).toBeNull();
    expect(screen.getByText("Informe o nome ou número da mesa")).toBeInTheDocument();
    await responder([]);
    expect(screen.getByText("Informe o nome ou número da mesa")).toBeInTheDocument();
    expect(telaDeVender()).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Primeiros passos" })).toBeNull();
  });

  it("nesse caso o guia fica no cabeçalho, e o Abrir caixa dele abre a janela por cima da tela", async () => {
    const abrirCaixa = vi.fn(async () => ({ error: null }));
    const tela = await abrir({ ...NUNCA_ABERTO, pendenciasDaSessao: 1, abrirCaixa });
    await tela.mudar({ pendenciasDaSessao: 0 });
    await tocar("Primeiros passos, 3 de 4");
    await tocar("Abrir caixa");
    expect(telaDeVender()).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "0" } });
    await tocar("✓ Abrir Caixa");
    expect(abrirCaixa).toHaveBeenCalledWith(0);
    expect(screen.queryByPlaceholderText("0,00")).toBeNull();
    expect(telaDeVender()).toBeInTheDocument();
  });

  it("caixa fechado de verdade no meio do uso continua tomando a tela", async () => {
    const tela = await abrir({ caixaAberto: true });
    expect(telaDeVender()).toBeInTheDocument();
    await tela.mudar({ caixaAberto: false });
    expect(telaDeVender()).toBeNull();
    expect(screen.getByRole("heading", { name: "Primeiros passos" })).toBeInTheDocument();
  });
});

describe("Frente de Caixa, Primeiros passos com o caixa aberto", () => {
  it("fica num botão do cabeçalho, no lugar das configurações pendentes, sem cobrir a tela", async () => {
    await abrir({ caixaAberto: true });
    expect(screen.getByRole("button", { name: "Primeiros passos, 3 de 4" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Primeiros passos" })).toBeNull();
    // O mock não tem o Radar ligado: sem o guia, o aviso de configuração apareceria.
    expect(screen.queryByText(/configuraç(ão|ões) pendente/)).toBeNull();
  });

  it("o botão do guia abre a nova comanda", async () => {
    await abrir({ caixaAberto: true });
    await tocar("Primeiros passos, 3 de 4");
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Nova comanda" }).at(0)); });
    expect(screen.getByText("Informe o nome ou número da mesa")).toBeInTheDocument();
  });

  it("restaurante que já vende e nunca abriu o caixa continua na tela de vender, como antes", async () => {
    await abrir({ ...NUNCA_ABERTO, sales: [VENDA] });
    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
    expect(screen.queryByText("Caixa fechado")).toBeNull();
  });

  it("restaurante que já vende vê as configurações pendentes, como antes", async () => {
    await abrir({ caixaAberto: true, sales: [VENDA] });
    expect(screen.getByText(/configuraç(ão|ões) pendente/)).toBeInTheDocument();
    expect(screen.queryByText(/Primeiros passos/)).toBeNull();
  });

  it("a primeira venda troca o guia pelos parabéns, e o fechar encerra o assunto", async () => {
    const { rerender } = await abrir({ caixaAberto: true });
    setAppMock(novo({ caixaAberto: true, sales: [VENDA] }));
    await act(async () => { rerender(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>); });
    expect(screen.getByText("Parabéns pela primeira venda!")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Primeiros passos/ })).toBeNull();
    // O guia saiu: o que falta configurar volta ao lugar dele.
    expect(screen.getByText(/configuraç(ão|ões) pendente/)).toBeInTheDocument();

    await tocar("Fechar");
    expect(screen.queryByText("Parabéns pela primeira venda!")).toBeNull();
  });
});
