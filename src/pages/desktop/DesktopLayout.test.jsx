// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({
  emitirEvento: vi.fn(),
  buscarInsights: vi.fn(() => Promise.resolve({ data: [], error: null })),
  atualizarStatusInsight: vi.fn(() => Promise.resolve({ data: null, error: null })),
}));
vi.mock("@/features/jarvas/dados/jarvasAssistente", () => ({ perguntarAoJarvas: vi.fn() }));

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import { CAIXA_JA_ABERTO, CAIXA_JA_FECHADO, CAIXA_SEM_INTERNET, MENSALIDADE_NO_CAIXA } from "@/features/caixa/regras/caixaNoBanco";
import { logAction } from "@/features/auditoria/dados/logger";
import DesktopLayout from "./DesktopLayout";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DesktopLayout, abrir e fechar caixa pelo banco (TD046)", () => {
  /** A janela de abrir o caixa, preenchida e confirmada. */
  async function abrirCom(user, fundo) {
    await user.click(screen.getByRole("button", { name: /abrir caixa/i }));
    await user.type(screen.getByPlaceholderText("0,00"), fundo);
    await user.click(screen.getByRole("button", { name: /✓ abrir caixa/i }));
  }

  /** A janela de fechar o caixa, contada e confirmada: dinheiro 150, o resto 0. */
  async function fecharContando(user) {
    await user.click(screen.getByRole("button", { name: /fechar caixa/i }));
    const campos = document.querySelectorAll(".fechamento-modal__input-conferido");
    await user.type(campos[0], "150");
    for (const campo of [...campos].slice(1)) await user.type(campo, "0");
    await user.click(screen.getByRole("button", { name: /confirmar fechamento/i }));
  }

  const CAIXA_COM_VENDA = {
    caixaAberto: true,
    pending: [], // nenhuma comanda aberta, obrigatório para o botão "Fechar Caixa" habilitar
    sales: [{ id: "s1", total: 100, at: new Date().toISOString(), pagamentos: [{ metodo: "dinheiro", valor: 100 }] }],
    fundoAtual: 50,
    meiosPagamento: ["dinheiro", "credito", "debito", "pix"],
  };

  it("abrir caixa pede ao banco com o fundo, sem gravar fundo, sessão e caixa aberto pela tela", async () => {
    const user = userEvent.setup();
    const appMock = setAppMock({ caixaAberto: false, pending: [], sales: [], abrirCaixa: vi.fn(() => Promise.resolve({ error: null })) });

    renderWithProviders(<DesktopLayout />);
    await abrirCom(user, "150");

    expect(appMock.abrirCaixa).toHaveBeenCalledWith(150);
    expect(appMock.setFundoAtual).not.toHaveBeenCalled();
    expect(appMock.setSessaoAbertaEm).not.toHaveBeenCalled();
    expect(appMock.setCaixaAberto).not.toHaveBeenCalled();
    expect(logAction).toHaveBeenCalledWith("teste", "caixa:abrir", expect.objectContaining({ fundo: 150 }));
    expect(screen.queryByPlaceholderText("0,00")).toBeNull();
  });

  it("caixa já aberto em outro aparelho: a janela fecha e o aviso diz que o caixa já está aberto", async () => {
    const user = userEvent.setup();
    setAppMock({
      caixaAberto: false, pending: [], sales: [],
      abrirCaixa: vi.fn(() => Promise.resolve({ error: { code: "caixa_ja_aberto", message: CAIXA_JA_ABERTO } })),
    });

    renderWithProviders(<DesktopLayout />);
    await abrirCom(user, "150");

    expect(screen.queryByPlaceholderText("0,00")).toBeNull();
    expect(screen.getByText(CAIXA_JA_ABERTO)).toBeTruthy();
    expect(logAction).not.toHaveBeenCalled();
  });

  it("outra recusa da abertura: a janela fica aberta, com a frase da recusa, para tentar de novo", async () => {
    const user = userEvent.setup();
    setAppMock({
      caixaAberto: false, pending: [], sales: [],
      abrirCaixa: vi.fn(() => Promise.resolve({ error: { code: "mensalidade_atrasada", message: MENSALIDADE_NO_CAIXA } })),
    });

    renderWithProviders(<DesktopLayout />);
    await abrirCom(user, "150");

    expect(screen.getByPlaceholderText("0,00")).toBeTruthy();
    expect(screen.getByText(MENSALIDADE_NO_CAIXA)).toBeTruthy();
    expect(screen.getByRole("button", { name: /✓ abrir caixa/i }).disabled).toBe(false);
  });

  it("fechar caixa pede ao banco com a contagem, sem gravar o fechamento e o caixa fechado pela tela", async () => {
    const user = userEvent.setup();
    const appMock = setAppMock({ ...CAIXA_COM_VENDA, fecharCaixa: vi.fn(() => Promise.resolve({ error: null })) });

    renderWithProviders(<DesktopLayout />);
    await fecharContando(user);

    // Rodada 1.3 (R-05): o operador conta cada forma; dinheiro: 100 de venda + 50 de fundo = 150.
    expect(appMock.fecharCaixa).toHaveBeenCalledWith(expect.objectContaining({ totalVendas: 100, totalConferido: 150 }));
    expect(appMock.addFechamento).not.toHaveBeenCalled();
    expect(appMock.setCaixaAberto).not.toHaveBeenCalled();
    expect(logAction).toHaveBeenCalledWith("teste", "caixa:fechar", expect.objectContaining({ totalVendas: 100, conferido: 150 }));
    // O fechamento foi gravado: a janela vira o comprovante.
    expect(await screen.findByText("Caixa fechado")).toBeTruthy();
  });

  it("caixa já fechado em outro aparelho: a janela fecha e o aviso diz que este fechamento não foi registrado", async () => {
    const user = userEvent.setup();
    setAppMock({
      ...CAIXA_COM_VENDA,
      fecharCaixa: vi.fn(() => Promise.resolve({ error: { code: "caixa_ja_fechado", message: CAIXA_JA_FECHADO } })),
    });

    renderWithProviders(<DesktopLayout />);
    await fecharContando(user);

    expect(document.querySelector(".fechamento-modal")).toBeNull();
    expect(screen.getByText(CAIXA_JA_FECHADO)).toBeTruthy();
    expect(logAction).not.toHaveBeenCalled();
  });

  it("outra recusa do fechamento: a janela fica aberta, com a contagem, e o aviso traz a frase da recusa", async () => {
    const user = userEvent.setup();
    setAppMock({
      ...CAIXA_COM_VENDA,
      fecharCaixa: vi.fn(() => Promise.resolve({ error: { code: "sem_conexao", message: CAIXA_SEM_INTERNET } })),
    });

    renderWithProviders(<DesktopLayout />);
    await fecharContando(user);

    expect(document.querySelector(".fechamento-modal")).not.toBeNull();
    // O conferido é o campo de dinheiro desde a rodada 330: ao sair dele, a
    // contagem digitada aparece como vai ser gravada.
    expect(document.querySelectorAll(".fechamento-modal__input-conferido")[0].value).toBe("150,00");
    expect(screen.getByText(CAIXA_SEM_INTERNET)).toBeTruthy();
  });

  it("banco ainda sem a função: fechamento gravado e o caixa não fechou, o aviso de sempre", async () => {
    const user = userEvent.setup();
    setAppMock({ ...CAIXA_COM_VENDA, fecharCaixa: vi.fn(() => Promise.resolve({ error: null, statusNaoMudou: true })) });

    renderWithProviders(<DesktopLayout />);
    await fecharContando(user);

    expect(screen.getByText("Fechamento registrado, mas o status do caixa não mudou, tente fechar de novo.")).toBeTruthy();
  });
});

describe("DesktopLayout, a gaveta da janela é a conta do banco (TD044)", () => {
  it("troco, venda cancelada, delivery, pix, pagamento dividido, reforço, pagamento de entregador e o que veio antes da abertura: a janela diz R$ 118,00, o mesmo que o cenário 106 do banco", async () => {
    const user = userEvent.setup();
    // Os mesmos dados do bloco 5 de scripts/cenarios-banco/106-abrir-fechar-caixa-e-gaveta-no-banco.sql,
    // onde o banco aceita a retirada de 118,00 e recusa a de 118,01.
    const appMock = setAppMock({
      caixaAberto: true,
      pending: [],
      fundoAtual: 50,
      limiteSangria: 200,
      sessaoAbertaEm: "2026-12-19T08:00:00.000Z",
      sales: [
        // Recebeu 50 por uma conta de 30 e deu 20 de troco: na gaveta ficam 30.
        { id: "v-troco", total: 30, at: "2026-12-19T09:00:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 30, recebido: 50, troco: 20 }] },
        { id: "v-cancelada", total: 40, at: "2026-12-19T09:30:00.000Z", cancelada: true, pagamentos: [{ metodo: "dinheiro", valor: 40 }] },
        { id: "v-delivery", total: 25, at: "2026-12-19T10:00:00.000Z", origem: "delivery", pagamentos: [{ metodo: "dinheiro", valor: 25 }] },
        { id: "v-pix", total: 60, at: "2026-12-19T10:10:00.000Z", pagamentos: [{ metodo: "pix", valor: 60 }] },
        { id: "v-dividida", total: 30, at: "2026-12-19T10:20:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 10 }, { metodo: "credito", valor: 20 }] },
        { id: "v-antes", total: 70, at: "2026-12-19T07:00:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 70 }] },
      ],
      movimentosCaixa: [
        { id: "m-reforco", tipo: "suprimento", valor: 15, autorizado_por: null, created_at: "2026-12-19T11:00:00.000Z" },
        { id: "m-entregador", tipo: "sangria", valor: 12, autorizado_por: "Gil Gerente", created_at: "2026-12-19T11:30:00.000Z" },
        { id: "m-antes", tipo: "sangria", valor: 5, autorizado_por: null, created_at: "2026-12-19T07:30:00.000Z" },
      ],
      registrarMovimentoCaixa: vi.fn(() => Promise.resolve({ error: null, movimento: { valor: 118, autorizado_por: null } })),
    });

    renderWithProviders(<DesktopLayout />);
    await user.click(screen.getByRole("button", { name: /retirar \/ colocar dinheiro/i }));

    expect(document.querySelector(".movimento-caixa__disponivel-valor").textContent).toBe("R$ 118,00");
    const valor = document.querySelector(".movimento-caixa__input");
    const confirmar = document.querySelector(".movimento-caixa__botao-confirmar");
    await user.type(document.querySelector(".movimento-caixa__textarea"), "levado ao cofre");
    // Um centavo a mais que a gaveta, a janela não deixa.
    await user.type(valor, "118.01");
    expect(confirmar.disabled).toBe(true);
    // Toda a gaveta, a janela deixa, e o banco aceita no cenário.
    await user.clear(valor);
    await user.type(valor, "118");
    expect(confirmar.disabled).toBe(false);
    await user.click(confirmar);
    expect(appMock.registrarMovimentoCaixa).toHaveBeenCalledWith(expect.objectContaining({ tipo: "sangria", valor: 118, disponivel: 118 }));
  });

  it("a venda de total 0 datada em 2099 com R$ 1.000.000,00 em dinheiro e o pagamento maior que o total não abrem espaço na gaveta: continua R$ 118,00, como no banco", async () => {
    const user = userEvent.setup();
    // Os mesmos dados do teste acima e do bloco 5 do cenário 106 ("o mesmo
    // caso de uma vez"), com as duas vendas que a revisão de segurança usou.
    setAppMock({
      caixaAberto: true,
      pending: [],
      fundoAtual: 50,
      limiteSangria: 200,
      sessaoAbertaEm: "2026-12-19T08:00:00.000Z",
      sales: [
        { id: "v-troco", total: 30, at: "2026-12-19T09:00:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 30, recebido: 50, troco: 20 }] },
        { id: "v-cancelada", total: 40, at: "2026-12-19T09:30:00.000Z", cancelada: true, pagamentos: [{ metodo: "dinheiro", valor: 40 }] },
        { id: "v-delivery", total: 25, at: "2026-12-19T10:00:00.000Z", origem: "delivery", pagamentos: [{ metodo: "dinheiro", valor: 25 }] },
        { id: "v-pix", total: 60, at: "2026-12-19T10:10:00.000Z", pagamentos: [{ metodo: "pix", valor: 60 }] },
        { id: "v-dividida", total: 30, at: "2026-12-19T10:20:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 10 }, { metodo: "credito", valor: 20 }] },
        { id: "v-antes", total: 70, at: "2026-12-19T07:00:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 70 }] },
        { id: "v-futuro", total: 0, at: "2099-01-01T12:00:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 1000000 }] },
        { id: "v-acima", total: 0, at: "2026-12-19T10:30:00.000Z", pagamentos: [{ metodo: "dinheiro", valor: 500 }] },
      ],
      movimentosCaixa: [
        { id: "m-reforco", tipo: "suprimento", valor: 15, autorizado_por: null, created_at: "2026-12-19T11:00:00.000Z" },
        { id: "m-entregador", tipo: "sangria", valor: 12, autorizado_por: "Gil Gerente", created_at: "2026-12-19T11:30:00.000Z" },
        { id: "m-antes", tipo: "sangria", valor: 5, autorizado_por: null, created_at: "2026-12-19T07:30:00.000Z" },
      ],
    });

    renderWithProviders(<DesktopLayout />);
    await user.click(screen.getByRole("button", { name: /retirar \/ colocar dinheiro/i }));

    expect(document.querySelector(".movimento-caixa__disponivel-valor").textContent).toBe("R$ 118,00");
  });
});

describe("DesktopLayout, retirada pela soma do caixa aberto (TD047)", () => {
  it("a janela recebe quanto já saiu sem senha nesta sessão: sem as autorizadas, sem reforço de troco e sem as de antes da abertura", async () => {
    const user = userEvent.setup();
    setAppMock({
      caixaAberto: true,
      pending: [],
      sales: [],
      fundoAtual: 1000,
      limiteSangria: 200,
      sessaoAbertaEm: "2026-12-19T08:00:00.000Z",
      movimentosCaixa: [
        { id: "m1", tipo: "sangria", valor: 100, autorizado_por: null, created_at: "2026-12-19T09:00:00.000Z" },
        { id: "m2", tipo: "sangria", valor: 50, autorizado_por: null, created_at: "2026-12-19T10:00:00.000Z" },
        { id: "m3", tipo: "sangria", valor: 300, autorizado_por: "Gil Gerente", created_at: "2026-12-19T11:00:00.000Z" },
        { id: "m4", tipo: "suprimento", valor: 500, autorizado_por: null, created_at: "2026-12-19T12:00:00.000Z" },
        { id: "m5", tipo: "sangria", valor: 70, autorizado_por: null, created_at: "2026-12-18T20:00:00.000Z" },
      ],
    });

    renderWithProviders(<DesktopLayout />);
    await user.click(screen.getByRole("button", { name: /retirar \/ colocar dinheiro/i }));

    expect(document.querySelector(".movimento-caixa__ja-retirado").textContent)
      .toBe("Já saíram R$ 150,00 sem senha neste caixa, o limite é R$ 200,00.");
  });
});

describe("DesktopLayout, marca no topo (Run 5, leva 11)", () => {
  // A barra com o nome só existe na largura de celular (< 768); useResponsive
  // lê window.innerWidth na montagem, então basta encolher a janela antes de
  // renderizar — sem dublê de hook.
  const LARGURA_ORIGINAL = window.innerWidth;
  const emCelular = () => { window.innerWidth = 480; };
  afterEach(() => { window.innerWidth = LARGURA_ORIGINAL; });

  const topo = () => document.querySelector(".desktop-layout__name-tenant").textContent;

  it("sem tema custom, mostra o nome CADASTRADO do estabelecimento", () => {
    // Antes: qualquer estabelecimento sem `nome_exibicao` via a marca de
    // OUTRO cliente escrita na própria barra do topo (decisão 017).
    emCelular();
    setAppMock({ tenant: { id: "t1", nome: "Casa Coffee", tema: {} } });

    renderWithProviders(<DesktopLayout />);

    expect(topo()).toContain("CASA COFFEE");
    expect(topo()).toContain("by Kora");
    expect(topo()).not.toContain("GASTROMUNDI");
  });

  it("sem tenant carregado, mostra só a marca da plataforma", () => {
    // Estado dos primeiros milissegundos de toda sessão (`tenant` começa
    // null) e de uma abertura offline. Nem marca alheia, nem "KORA by Kora".
    emCelular();
    setAppMock({ tenant: null });

    renderWithProviders(<DesktopLayout />);

    expect(topo().trim()).toBe("KORA");
    expect(topo()).not.toContain("GASTROMUNDI");
  });
});

// Revisão de segurança da rodada 235: aberto pela cópia do aparelho, o caixa não
// tem as vendas de antes, e o fechamento iria ao banco com elas zeradas.
describe("DesktopLayout, sem as vendas de hoje carregadas", () => {
  const PELA_COPIA = { caixaAberto: true, pending: [], sales: [], fundoAtual: 50, meiosPagamento: ["dinheiro"], faltamVendas: true };

  for (const [botao, frase] of [[/fechar caixa/i, /antes de fechar o caixa/i], [/movimentar|sangria|retirar/i, /antes de mexer no dinheiro da gaveta/i]]) {
    it(`${botao}: pede para recarregar em vez de mostrar um total errado`, async () => {
      const user = userEvent.setup();
      const appMock = setAppMock(PELA_COPIA);
      renderWithProviders(<DesktopLayout />);
      await user.click(screen.getByRole("button", { name: botao }));

      expect(screen.getByRole("alertdialog")).toHaveTextContent(frase);
      expect(screen.getByRole("button", { name: "Recarregar" })).toBeInTheDocument();
      expect(document.querySelector(".fechamento-modal")).toBeNull();
      expect(document.querySelector(".movimento-caixa")).toBeNull();

      await user.click(screen.getByRole("button", { name: "Agora não" }));
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(appMock.registrarMovimentoCaixa).not.toHaveBeenCalled();
    });
  }
});
