// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

vi.mock("@/features/sessao/dados/adminAuth", () => ({
  verificarSenhaUsuario: vi.fn(() => Promise.resolve({ ok: false, erro: null })),
  verificarSenhaAdmin:   vi.fn(() => Promise.resolve({ ok: false, erro: null })),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import Sidebar from "./Sidebar";

function setup(overrides = {}) {
  setAppMock({
    currentUser: {
      id: 1, name: "Gerente Teste", username: "gerente1", role: "gerente",
      permissions: { pdv: true, produtos: true, relatorio: true, estoque: true, financeiro: true, cozinha: true, clientes: true },
    },
    pending: [],
    sales: [],
    users: [],
    ...overrides,
  });
  return renderWithProviders(<Sidebar caixaAberto={true} onFechamento={vi.fn()} onAbertura={vi.fn()} onLogout={vi.fn()} />);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Sidebar, gating por plano (F013/ADR-005, Fase 2)", () => {
  it("mostra todos os módulos quando o plano do tenant os inclui todos", () => {
    setup({ tenant: { planoCodigo: "avancado", modulosDisponiveis: null }, moduloHabilitado: () => true });

    // Itens acessíveis viram link de navegação (role="link" do react-router)
    expect(screen.getByRole("link", { name: /cadastro produtos/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /estoque/i })).toBeInTheDocument();
  });

  it("mostra o módulo fora do plano como bloqueado (convite a upgrade), não escondido", async () => {
    const user = userEvent.setup();
    const modulosDoPlanoBasico = ["cardapio", "pdv", "caixa"];
    setup({
      tenant: { planoCodigo: "basico", modulosDisponiveis: modulosDoPlanoBasico },
      moduloHabilitado: (m) => modulosDoPlanoBasico.includes(m),
    });

    // Continua visível... (Estoque está no plano avançado, não no básico)
    const estoqueBtn = screen.getByRole("button", { name: /estoque/i });
    expect(estoqueBtn).toBeInTheDocument();
    // ...mas não é mais um link de navegação (não navega)
    expect(screen.queryByRole("link", { name: /estoque/i })).not.toBeInTheDocument();

    await user.click(estoqueBtn);
    expect(screen.getByText(/estoque não está no seu plano/i)).toBeInTheDocument();
  });

  it("não bloqueia módulos que o plano básico já inclui (PDV)", () => {
    const modulosDoPlanoBasico = ["cardapio", "pdv", "caixa"];
    setup({
      tenant: { planoCodigo: "basico", modulosDisponiveis: modulosDoPlanoBasico },
      moduloHabilitado: (m) => modulosDoPlanoBasico.includes(m),
    });

    expect(screen.getByRole("link", { name: /frente de caixa/i })).toBeInTheDocument();
  });
});

// Refatoração 3: a lógica da barra lateral foi para `useSidebar` e as janelas
// para `components/desktop/sidebar/`. O cancelamento de venda fechada tira
// dinheiro do saldo do dia e não tinha teste de tela; estes prendem o caminho
// inteiro, e a guarda de senha do relatório para o caixa.
describe("Sidebar, cancelar venda fechada", () => {
  const VENDA = {
    id: "v1", comanda: "12", total: 6, at: new Date().toISOString(), cashier: "Ana",
    items: [{ name: "Café", qty: 1, price: 6 }], payments: [{ method: "dinheiro", value: 6 }],
  };

  async function abrirCancelamento(user) {
    await user.click(screen.getByText("Comandas fechadas"));
    await user.click(screen.getByText("Comanda 12"));
    await user.click(screen.getByRole("button", { name: /Cancelar venda/ }));
    await user.type(screen.getByPlaceholderText("Ex: cobrança duplicada, pagamento não confirmado..."), "cobrança duplicada");
    await user.type(screen.getByPlaceholderText("Senha"), "1234");
    const botoes = screen.getAllByRole("button", { name: /Cancelar venda/ });
    await user.click(botoes[botoes.length - 1]);
  }

  // TD035 (rodada 205): a senha vai junto e é conferida no banco, no mesmo
  // passo do cancelamento. A tela não confere mais a senha sozinha antes.
  it("manda o motivo e a senha para o cancelamento, sem conferir a senha à parte", async () => {
    const { verificarSenhaAdmin } = await import("@/features/sessao/dados/adminAuth");
    const cancelarVendaFechada = vi.fn(() => Promise.resolve({ error: null }));
    const user = userEvent.setup();
    setup({ sales: [VENDA], cancelarVendaFechada });

    await abrirCancelamento(user);

    expect(cancelarVendaFechada).toHaveBeenCalledWith("v1", "cobrança duplicada", "1234");
    expect(verificarSenhaAdmin).not.toHaveBeenCalled();
  });

  // R-07: a nota fiscal não some com a venda; a tela avisa e espera o "Entendi".
  it("venda com nota autorizada: avisa para cancelar a nota também", async () => {
    const cancelarVendaFechada = vi.fn(() => Promise.resolve({ error: null, notaAutorizada: true }));
    const user = userEvent.setup();
    setup({ sales: [VENDA], cancelarVendaFechada });

    await abrirCancelamento(user);

    expect(screen.getByRole("dialog", { name: "Venda cancelada" })).toHaveTextContent("Cancele a nota em Gestão, Notas emitidas");
    await user.click(screen.getByRole("button", { name: "Entendi" }));
    expect(screen.queryByRole("dialog", { name: "Venda cancelada" })).toBeNull();
  });

  // Item 4 da varredura de 2026-12-16: o que ficou pendente no cancelamento
  // aparece na janela "Venda cancelada", que espera o "Entendi".
  it.each([
    ["consulta da nota falhou", { notaAutorizada: null }, "Não deu para conferir se esta venda tinha nota fiscal"],
    ["Financeiro não registrou", { notaAutorizada: false, pendencias: { financeiroNaoCancelado: true, estoqueNaoDevolvido: [] } }, "o Financeiro não registrou o cancelamento"],
    ["estoque não voltou", { notaAutorizada: false, pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [{ produto_id: "1", nome: "Coxinha", quantidade: 2, unidade: "un" }] } }, "Este produto não voltou ao estoque: 2 un de Coxinha."],
  ])("%s: a janela avisa e espera o Entendi", async (_caso, retorno, texto) => {
    const cancelarVendaFechada = vi.fn(() => Promise.resolve({ error: null, ...retorno }));
    const user = userEvent.setup();
    setup({ sales: [VENDA], cancelarVendaFechada });

    await abrirCancelamento(user);

    expect(screen.getByRole("dialog", { name: "Venda cancelada" })).toHaveTextContent(texto);
    await user.click(screen.getByRole("button", { name: "Entendi" }));
    expect(screen.queryByRole("dialog", { name: "Venda cancelada" })).toBeNull();
  });

  it("sem pendência nenhuma, a janela fecha sozinha", async () => {
    const cancelarVendaFechada = vi.fn(() => Promise.resolve({ error: null, notaAutorizada: false, pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [] } }));
    const user = userEvent.setup();
    setup({ sales: [VENDA], cancelarVendaFechada });

    await abrirCancelamento(user);

    expect(screen.queryByRole("dialog", { name: "Venda cancelada" })).toBeNull();
  });

  it.each([
    ["senha incorreta", { code: "senha_incorreta", message: "Senha incorreta. Apenas admin ou gerente pode cancelar vendas." }],
    ["muitas tentativas", { code: "senha_nao_verificada", message: "Muitas tentativas de senha. Aguarde um minuto e tente novamente." }],
  ])("%s: o aviso aparece no campo da senha e a janela continua aberta", async (_caso, error) => {
    const cancelarVendaFechada = vi.fn(() => Promise.resolve({ error }));
    const user = userEvent.setup();
    setup({ sales: [VENDA], cancelarVendaFechada });

    await abrirCancelamento(user);

    expect(await screen.findByText(error.message)).toHaveClass("sidebar__campo-erro");
    expect(screen.getByPlaceholderText("Senha")).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText("Não foi possível cancelar a venda. Tente novamente.")).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Venda cancelada" })).toBeNull();
  });

  it("outra recusa do banco aparece no aviso geral, não no campo da senha", async () => {
    const cancelarVendaFechada = vi.fn(() => Promise.resolve({ error: { code: "42501", message: "Seu usuário não pode cancelar vendas." } }));
    const user = userEvent.setup();
    setup({ sales: [VENDA], cancelarVendaFechada });

    await abrirCancelamento(user);

    expect(await screen.findByText("Não foi possível cancelar a venda. Tente novamente.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Senha")).toHaveAttribute("aria-invalid", "false");
  });

  // Ajuste da revisão da rodada 205: a venda que o banco já tinha cancelado (a
  // resposta se perdeu, ou outro aparelho cancelou antes) não é erro. A janela
  // diz isso e pede para conferir o estoque, em vez de pedir para tentar de novo.
  // Segunda revisão: o aviso diz quais produtos, porque depois do "Entendi" a
  // venda cancelada some das telas. Terceira revisão: com a quantidade e a
  // unidade, que é o que se digita na entrada do Estoque.
  it("venda que já estava cancelada: a janela diz isso e pede para conferir o estoque de cada produto, com a quantidade", async () => {
    const cancelarVendaFechada = vi.fn(() => Promise.resolve({
      error: { code: "ja_cancelada", message: "Esta venda já foi cancelada." },
      notaAutorizada: false,
      pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [], estoqueAConferir: [{ produto_id: "1", nome: "Café", quantidade: 1, unidade: "un" }] },
    }));
    const user = userEvent.setup();
    setup({ sales: [VENDA], cancelarVendaFechada });

    await abrirCancelamento(user);

    const janela = await screen.findByRole("dialog", { name: "Venda cancelada" });
    expect(janela).toHaveTextContent("Esta venda já foi cancelada.");
    expect(janela).toHaveTextContent("Este produto pode não ter voltado ao estoque: 1 un de Café. Conte o que tem na prateleira e compare com o saldo no Estoque: se a contagem passar do saldo em cerca dessa quantidade, dê entrada dela, na mesma unidade.");
    expect(screen.queryByText("Não foi possível cancelar a venda. Tente novamente.")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Entendi" }));
    expect(screen.queryByRole("dialog", { name: "Venda cancelada" })).toBeNull();
  });

  // Quarta volta da rodada 205: o cargo Caixa não abre o Estoque, e é quem
  // mais cancela venda. Para ele, a frase pede para anotar e avisar o gerente.
  it("quem não abre o Estoque recebe o pedido de anotar e avisar o gerente", async () => {
    const cancelarVendaFechada = vi.fn(() => Promise.resolve({
      error: { code: "ja_cancelada", message: "Esta venda já foi cancelada." },
      notaAutorizada: false,
      pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [], estoqueAConferir: [{ produto_id: "1", nome: "Café", quantidade: 1, unidade: "un" }] },
    }));
    const user = userEvent.setup();
    setup({
      sales: [VENDA], cancelarVendaFechada,
      currentUser: { id: 2, name: "Caixa Teste", username: "caixa1", role: "caixa", permissions: { pdv: true, relatorio: true, estoque: false } },
    });

    await abrirCancelamento(user);

    const janela = await screen.findByRole("dialog", { name: "Venda cancelada" });
    expect(janela).toHaveTextContent("Este produto pode não ter voltado ao estoque: 1 un de Café. Anote e mostre ao gerente: ele conta o que tem na prateleira e, se a contagem passar do saldo no Estoque em cerca dessa quantidade, dá entrada dela, na mesma unidade.");
    expect(janela).not.toHaveTextContent("Conte o que tem na prateleira");
  });

  // Revisão final: sem o Estoque no plano ninguém abre a tela, nem o gerente,
  // e o aviso do estoque não aparece.
  it("sem o Estoque no plano, a janela não manda ninguém ao Estoque", async () => {
    const cancelarVendaFechada = vi.fn(() => Promise.resolve({
      error: { code: "ja_cancelada", message: "Esta venda já foi cancelada." },
      notaAutorizada: false,
      pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [], estoqueAConferir: [{ produto_id: "1", nome: "Café", quantidade: 1, unidade: "un" }] },
    }));
    const user = userEvent.setup();
    setup({ sales: [VENDA], cancelarVendaFechada, moduloHabilitado: (m) => m !== "estoque" });

    await abrirCancelamento(user);

    const janela = await screen.findByRole("dialog", { name: "Venda cancelada" });
    expect(janela).toHaveTextContent("Esta venda já foi cancelada.");
    expect(janela).not.toHaveTextContent("Estoque");
  });

  it("estabelecimento bloqueado pela mensalidade: a frase própria aparece no aviso geral", async () => {
    const frase = "O sistema está bloqueado pela mensalidade, e a venda só pode ser cancelada depois do pagamento. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";
    const cancelarVendaFechada = vi.fn(() => Promise.resolve({ error: { code: "mensalidade_atrasada", message: frase } }));
    const user = userEvent.setup();
    setup({ sales: [VENDA], cancelarVendaFechada });

    await abrirCancelamento(user);

    expect(await screen.findByText(frase)).toHaveClass("sidebar__erro-generico");
    expect(screen.queryByText("Não foi possível cancelar a venda. Tente novamente.")).toBeNull();
    expect(screen.getByPlaceholderText("Senha")).toHaveAttribute("aria-invalid", "false");
  });
});

describe("Sidebar, relatório pede senha para quem não tem a permissão", () => {
  it("o caixa sem permissão de relatório vê a janela de acesso restrito", async () => {
    const user = userEvent.setup();
    setup({
      currentUser: {
        id: 2, name: "Caixa Teste", username: "caixa1", role: "caixa",
        permissions: { pdv: true, relatorio: false },
      },
    });

    await user.click(screen.getByRole("button", { name: /Relat/ }));

    expect(screen.getByText("Acesso Restrito")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("nome de usuário")).toBeInTheDocument();
  });
});

// Ajuste A-02 da revisão de segurança da rodada 213: o garçom chega ao /app
// pela permissão da cozinha, e via Abrir Caixa e Fechar Caixa, fazia a contagem
// inteira e só no fim lia "Seu usuário não pode abrir nem fechar o caixa.".
// Os botões aparecem só para os cargos que as funções do banco aceitam
// (CARGOS_MOVIMENTO_CAIXA); os outros veem só o selo Aberto ou Fechado.
describe("Sidebar, Abrir e Fechar Caixa só para quem opera o caixa", () => {
  const GARCOM = { id: 3, name: "Gabi Garçom", username: "gabi", role: "garcom", permissions: { cozinha: true } };
  const CAIXA = { id: 2, name: "Carla do Caixa", username: "carla", role: "caixa", permissions: { pdv: true } };

  function montar(currentUser, caixaAberto) {
    setAppMock({ currentUser, pending: [], sales: [], users: [] });
    return renderWithProviders(
      <Sidebar caixaAberto={caixaAberto} onFechamento={vi.fn()} onAbertura={vi.fn()} onMovimentoCaixa={vi.fn()} onLogout={vi.fn()} />,
    );
  }

  it("o garçom com o caixa aberto vê o selo Aberto, sem Fechar Caixa nem Retirar / Colocar Dinheiro", () => {
    montar(GARCOM, true);
    expect(screen.getByText("Aberto")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /fechar caixa/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /retirar \/ colocar dinheiro/i })).toBeNull();
  });

  it("o garçom com o caixa fechado vê o selo Fechado, sem Abrir Caixa", () => {
    montar(GARCOM, false);
    expect(screen.getByText("Fechado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /abrir caixa/i })).toBeNull();
  });

  it("a caixa vê Abrir Caixa com o caixa fechado, e Fechar Caixa com ele aberto", () => {
    const { unmount } = montar(CAIXA, false);
    expect(screen.getByRole("button", { name: /abrir caixa/i })).toBeInTheDocument();
    unmount();
    montar(CAIXA, true);
    expect(screen.getByRole("button", { name: /fechar caixa/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retirar \/ colocar dinheiro/i })).toBeInTheDocument();
  });
});
