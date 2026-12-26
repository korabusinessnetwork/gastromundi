// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, renderHook, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

vi.mock("@/features/sessao/dados/adminAuth", () => ({
  verificarSenhaDoRelatorio: vi.fn(() => Promise.resolve({ ok: false, semPermissao: false, erro: null })),
  verificarSenhaUsuario: vi.fn(() => Promise.resolve({ ok: false, erro: null })),
  verificarSenhaAdmin:   vi.fn(() => Promise.resolve({ ok: false, erro: null })),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));

import { Routes, Route, MemoryRouter } from "react-router-dom";
import { setAppMock, renderWithProviders } from "@/test/mockApp";
import { useSidebar } from "@/app/hooks/useSidebar";
import { verificarSenhaDoRelatorio, verificarSenhaUsuario } from "@/features/sessao/dados/adminAuth";
import { logAction } from "@/features/auditoria/dados/logger";
import RotaDoRelatorio from "@/routes/RotaDoRelatorio";
import { liberarRelatorio, relatorioLiberadoPara, encerrarLiberacaoDoRelatorio } from "@/routes/liberacaoDoRelatorio";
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

  // Integração da rodada 295: o cancelamento devolve ao estoque só o que a
  // venda tirou dele, e a janela não promete mais que "os produtos voltam".
  // Revisão da integração: "o que ela tirou do estoque volta" prometia também o
  // subproduto do combo, que o cancelamento não devolve (a regra da 295).
  it("a janela de confirmar diz que voltam ao estoque os produtos que a venda tirou dele, e que o subproduto do combo não volta", async () => {
    const user = userEvent.setup();
    setup({ sales: [VENDA], cancelarVendaFechada: vi.fn(() => Promise.resolve({ error: null })) });
    await user.click(screen.getByText("Comandas fechadas"));
    await user.click(screen.getByText("Comanda 12"));
    await user.click(screen.getByRole("button", { name: /Cancelar venda/ }));
    expect(screen.getByText(/os produtos que ela tirou do estoque voltam para ele; o subproduto do combo não volta sozinho\./)).toBeInTheDocument();
    expect(screen.queryByText(/o que ela tirou do estoque volta para ele/)).toBeNull();
    expect(screen.queryByText(/os produtos voltam ao estoque/)).toBeNull();
  });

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

  // Rodada 293 (g23, QA de 24/12/2026): sem pendência, a janela só voltava à
  // lista, sem aviso nenhum, e quem cancelou não sabia se tinha dado certo. A
  // janela "Venda cancelada" diz que deu, e o Entendi volta para a lista.
  it("sem pendência nenhuma, a janela diz Venda cancelada e o Entendi volta para a lista", async () => {
    const cancelarVendaFechada = vi.fn(() => Promise.resolve({ error: null, notaAutorizada: false, pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [] } }));
    const user = userEvent.setup();
    setup({ sales: [VENDA], cancelarVendaFechada });

    await abrirCancelamento(user);

    const janela = await screen.findByRole("dialog", { name: "Venda cancelada" });
    expect(janela).toHaveTextContent("Comanda 12, R$ 6,00. A venda saiu do saldo do dia, dos relatórios e do financeiro.");
    expect(janela.querySelector("[role='alert']")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Entendi" }));
    expect(screen.queryByRole("dialog", { name: "Venda cancelada" })).toBeNull();
    expect(screen.queryByPlaceholderText("Senha")).toBeNull();
    expect(screen.getByText("Comandas Fechadas")).toBeInTheDocument();
  });

  // A venda do delivery leva o número do pedido como comanda (registrar_venda_delivery).
  it("a venda do delivery também termina com Venda cancelada, com o nome que a lista mostra", async () => {
    const DO_DELIVERY = { ...VENDA, id: "v-del", comanda: "261224-011", total: 49 };
    const cancelarVendaFechada = vi.fn(() => Promise.resolve({ error: null, notaAutorizada: false, pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [] } }));
    const user = userEvent.setup();
    setup({ sales: [DO_DELIVERY], cancelarVendaFechada });

    await user.click(screen.getByText("Comandas fechadas"));
    await user.click(screen.getByText("261224-011"));
    await user.click(screen.getByRole("button", { name: /Cancelar venda/ }));
    await user.type(screen.getByPlaceholderText("Ex: cobrança duplicada, pagamento não confirmado..."), "cliente desistiu");
    await user.type(screen.getByPlaceholderText("Senha"), "1234");
    const botoes = screen.getAllByRole("button", { name: /Cancelar venda/ });
    await user.click(botoes[botoes.length - 1]);

    expect(cancelarVendaFechada).toHaveBeenCalledWith("v-del", "cliente desistiu", "1234");
    expect(await screen.findByRole("dialog", { name: "Venda cancelada" }))
      .toHaveTextContent("261224-011, R$ 49,00. A venda saiu do saldo do dia, dos relatórios e do financeiro.");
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

  // Rodada 280 (TD068, item 2): a senha conferida pelo banco abre o Relatório de
  // verdade, só nesta visita. Antes, a janela navegava e a rota devolvia o Caixa.
  const CAIXA = { id: 2, name: "Caixa Teste", username: "caixa1", role: "caixa", permissions: { pdv: true, relatorio: false } };

  function montarComRotas(rota = "/app/pdv", currentUser = CAIXA) {
    setAppMock({ currentUser, pending: [], sales: [], users: [], moduloHabilitado: () => true });
    return renderWithProviders(
      <>
        <Sidebar caixaAberto={true} onFechamento={vi.fn()} onAbertura={vi.fn()} onLogout={vi.fn()} />
        <Routes>
          <Route path="/app/relatorio" element={<RotaDoRelatorio requiredPermission="relatorio"><div>Tela do Relatório</div></RotaDoRelatorio>} />
          <Route path="/app/pdv" element={<div>Tela da Frente de Caixa</div>} />
        </Routes>
      </>,
      { route: rota },
    );
  }

  async function digitarSenha(user) {
    await user.click(screen.getByRole("button", { name: /Relat/ }));
    await user.type(screen.getByPlaceholderText("nome de usuário"), "Gil");
    await user.type(screen.getByPlaceholderText("••••••••"), "senha-do-gil");
    await user.click(screen.getByRole("button", { name: "Acessar Relatório" }));
  }

  it("com a senha certa de um gerente, o Caixa entra no Relatório (o defeito)", async () => {
    encerrarLiberacaoDoRelatorio();
    verificarSenhaDoRelatorio.mockResolvedValueOnce({ ok: true, semPermissao: false, erro: null });
    const user = userEvent.setup();
    montarComRotas();

    await digitarSenha(user);

    expect(verificarSenhaDoRelatorio).toHaveBeenCalledWith("gil", "senha-do-gil");
    expect(await screen.findByText("Tela do Relatório")).toBeInTheDocument();
    expect(screen.queryByText("Acesso Restrito")).toBeNull();
    expect(logAction).toHaveBeenCalledWith("caixa1", "relatorio:liberado", expect.objectContaining({ autorizado_por: "gil" }));
  });

  it("com a senha errada, nada é liberado e a janela diz por quê", async () => {
    encerrarLiberacaoDoRelatorio();
    verificarSenhaDoRelatorio.mockResolvedValueOnce({ ok: false, semPermissao: false, erro: null });
    const user = userEvent.setup();
    montarComRotas();

    await digitarSenha(user);

    expect(await screen.findByText("Usuário, senha ou permissão incorretos.")).toBeInTheDocument();
    expect(relatorioLiberadoPara(CAIXA.id)).toBe(false);
    expect(screen.getByText("Tela da Frente de Caixa")).toBeInTheDocument();
    expect(logAction).not.toHaveBeenCalled();
  });

  // Integração das rodadas 280 e 281 (menores da revisão do ajuste 2): depois do
  // erro, o Enter no campo de senha vazio não manda nada ao banco e o foco volta
  // ao Usuário; e cancelar não deixa a senha do gerente na memória da tela.
  it("depois da senha errada, o Enter com os campos vazios não confere de novo e o foco volta ao Usuário", async () => {
    encerrarLiberacaoDoRelatorio();
    verificarSenhaDoRelatorio.mockResolvedValueOnce({ ok: false, semPermissao: false, erro: null });
    const user = userEvent.setup();
    montarComRotas();

    await user.click(screen.getByRole("button", { name: /Relat/ }));
    await user.type(screen.getByPlaceholderText("nome de usuário"), "Gil");
    await user.type(screen.getByPlaceholderText("••••••••"), "errada{Enter}");
    expect(await screen.findByText("Usuário, senha ou permissão incorretos.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("nome de usuário")).toHaveFocus();

    await user.type(screen.getByPlaceholderText("••••••••"), "{Enter}");
    expect(verificarSenhaDoRelatorio).toHaveBeenCalledTimes(1);
  });

  it("cancelar a janela apaga o usuário e a senha digitados", async () => {
    encerrarLiberacaoDoRelatorio();
    const user = userEvent.setup();
    montarComRotas();

    await user.click(screen.getByRole("button", { name: /Relat/ }));
    await user.type(screen.getByPlaceholderText("nome de usuário"), "Gil");
    await user.type(screen.getByPlaceholderText("••••••••"), "senha-do-gil");
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByText("Acesso Restrito")).toBeNull();
    expect(document.body.innerHTML).not.toContain("senha-do-gil");

    await user.click(screen.getByRole("button", { name: /Relat/ }));
    expect(screen.getByPlaceholderText("nome de usuário")).toHaveValue("");
    expect(screen.getByPlaceholderText("••••••••")).toHaveValue("");
  });

  it("a senha de novo com o Relatório já aberto não deixa uma liberação sobrando para a próxima visita", async () => {
    encerrarLiberacaoDoRelatorio();
    liberarRelatorio(CAIXA.id);
    verificarSenhaDoRelatorio.mockResolvedValueOnce({ ok: true, semPermissao: false, erro: null });
    const user = userEvent.setup();
    montarComRotas("/app/relatorio");
    expect(screen.getByText("Tela do Relatório")).toBeInTheDocument();

    await digitarSenha(user);

    expect(await screen.findByText("Tela do Relatório")).toBeInTheDocument();
    expect(relatorioLiberadoPara(CAIXA.id)).toBe(false);
  });

  // Ajuste 1 da revisão da rodada 280: o Gerente com Relatórios desligado tem a
  // Frente de Caixa, vê o cadeado e é gerente ativo, então o banco aceita a
  // senha dele. Sem esta trava, ele liberava a si mesmo, e a escolha do
  // administrador em Permissões por cargo não valia nada para o Relatório.
  it("o gerente com Relatórios desligado não libera o Relatório para si mesmo", async () => {
    encerrarLiberacaoDoRelatorio();
    const GIL = { id: 7, name: "Gil Gerente", username: "gil", role: "gerente", permissions: { pdv: true, relatorio: false } };
    // O banco confere a senha do Gil: ele é gerente ativo da loja.
    verificarSenhaDoRelatorio.mockImplementation(() => Promise.resolve({ ok: true, semPermissao: false, erro: null }));
    try {
      const user = userEvent.setup();
      montarComRotas("/app/pdv", GIL);

      await digitarSenha(user);

      expect(await screen.findByText(SENHA_PROPRIA)).toBeInTheDocument();
      expect(screen.getByText("Tela da Frente de Caixa")).toBeInTheDocument();
      expect(screen.queryByText("Tela do Relatório")).toBeNull();
      expect(relatorioLiberadoPara(GIL.id)).toBe(false);
      expect(logAction).not.toHaveBeenCalled();
    } finally {
      verificarSenhaDoRelatorio.mockImplementation(() => Promise.resolve({ ok: false, semPermissao: false, erro: null }));
    }
  });

  // Rodada 312 (decisão do dono, 2026-12-26): quem libera tem a permissão
  // Relatórios, e a janela diz isso antes de alguém digitar.
  it("a janela diz que quem digita a senha tem a permissão Relatórios, e que a liberação vale só nesta visita", async () => {
    const user = userEvent.setup();
    montarComRotas();
    await user.click(screen.getByRole("button", { name: /Relat/ }));
    expect(screen.getByText("Um gerente ou administrador com a permissão Relatórios digita o usuário e a senha dele. O Relatório fica liberado até você sair dele.")).toBeInTheDocument();
  });

  // Rodada 312: a senha certa de um gerente sem a permissão Relatórios (desligada
  // no cargo ou só no cadastro dele) não libera mais. O banco responde que falta a
  // permissão, e a janela diz isso em vez de "senha incorreta", que mandaria a
  // pessoa digitar de novo a senha certa.
  const SEM_PERMISSAO = "Esta pessoa não tem a permissão Relatórios. Peça a quem tem, ou ao administrador.";

  it("com a senha certa de quem não tem a permissão Relatórios, nada é liberado e a janela diz por quê", async () => {
    encerrarLiberacaoDoRelatorio();
    verificarSenhaDoRelatorio.mockResolvedValueOnce({ ok: false, semPermissao: true, erro: null });
    const user = userEvent.setup();
    montarComRotas();

    await digitarSenha(user);

    expect(verificarSenhaDoRelatorio).toHaveBeenCalledWith("gil", "senha-do-gil");
    expect(await screen.findByText(SEM_PERMISSAO)).toBeInTheDocument();
    expect(screen.queryByText("Usuário, senha ou permissão incorretos.")).toBeNull();
    expect(relatorioLiberadoPara(CAIXA.id)).toBe(false);
    expect(screen.getByText("Tela da Frente de Caixa")).toBeInTheDocument();
    expect(screen.queryByText("Tela do Relatório")).toBeNull();
    expect(logAction).not.toHaveBeenCalled();
    // Os campos esvaziam, como na senha errada, e o foco volta ao Usuário para
    // a próxima pessoa digitar.
    expect(screen.getByPlaceholderText("nome de usuário")).toHaveValue("");
    expect(screen.getByPlaceholderText("••••••••")).toHaveValue("");
    expect(screen.getByPlaceholderText("nome de usuário")).toHaveFocus();
  });

  it("a recusa por permissão não esconde o aviso de muitas tentativas nem o de sem internet", async () => {
    encerrarLiberacaoDoRelatorio();
    const aviso = "Muitas tentativas de senha. Aguarde um minuto e tente novamente.";
    verificarSenhaDoRelatorio.mockResolvedValueOnce({ ok: false, semPermissao: false, erro: aviso });
    const user = userEvent.setup();
    montarComRotas();

    await digitarSenha(user);

    expect(await screen.findByText(aviso)).toBeInTheDocument();
    expect(screen.queryByText(SEM_PERMISSAO)).toBeNull();
    expect(relatorioLiberadoPara(CAIXA.id)).toBe(false);
  });

  it("o cadeado não usa mais a conferência que aceita qualquer gerente ativo", async () => {
    encerrarLiberacaoDoRelatorio();
    verificarSenhaDoRelatorio.mockResolvedValueOnce({ ok: true, semPermissao: false, erro: null });
    const user = userEvent.setup();
    montarComRotas();

    await digitarSenha(user);

    expect(await screen.findByText("Tela do Relatório")).toBeInTheDocument();
    expect(verificarSenhaUsuario).not.toHaveBeenCalled();
    encerrarLiberacaoDoRelatorio();
  });

  // Ajuste 2 da revisão da rodada 280 (segurança A-03): a recusa da senha
  // própria servia só ao Gerente ("Peça a outro gerente"), e quem mais usa o
  // cadeado é o Caixa. A frase serve aos dois cargos, e a janela já diz ao
  // Gerente, antes de ele digitar, que a senha é de outro gerente. Integração da
  // rodada 312 (segurança A-01): a frase também diz que quem digita tem a
  // permissão Relatórios, como o subtítulo da janela.
  const SENHA_PROPRIA = "Este é o seu usuário. Um gerente ou o administrador com a permissão Relatórios digita o usuário e a senha dele.";

  it("o Caixa que digita o próprio usuário lê uma frase que serve a ele, e a senha nem vai ao banco", async () => {
    encerrarLiberacaoDoRelatorio();
    const user = userEvent.setup();
    montarComRotas();

    await user.click(screen.getByRole("button", { name: /Relat/ }));
    await user.type(screen.getByPlaceholderText("nome de usuário"), "Caixa1");
    await user.type(screen.getByPlaceholderText("••••••••"), "senha-da-caixa");
    await user.click(screen.getByRole("button", { name: "Acessar Relatório" }));

    expect(await screen.findByText(SENHA_PROPRIA)).toBeInTheDocument();
    expect(screen.queryByText(/outro gerente/)).toBeNull();
    expect(verificarSenhaDoRelatorio).not.toHaveBeenCalled();
    expect(relatorioLiberadoPara(CAIXA.id)).toBe(false);
    // A senha digitada era a da própria pessoa: não fica no campo.
    expect(screen.getByPlaceholderText("nome de usuário")).toHaveValue("");
    expect(screen.getByPlaceholderText("••••••••")).toHaveValue("");
  });

  it("para quem é da gerência, a janela diz que a senha é de outro gerente ou do administrador, com a permissão Relatórios", async () => {
    const user = userEvent.setup();
    montarComRotas("/app/pdv", { id: 7, name: "Gil Gerente", username: "gil", role: "gerente", permissions: { pdv: true, relatorio: false } });
    await user.click(screen.getByRole("button", { name: /Relat/ }));
    expect(screen.getByText("Outro gerente ou o administrador, com a permissão Relatórios, digita o usuário e a senha dele. O Relatório fica liberado até você sair dele.")).toBeInTheDocument();
  });

  // Ajuste 2 da revisão da rodada 280 (segurança B-1 e A-01): o par usuário e
  // senha da janela era igual ao da tela de entrada, e o navegador do terminal
  // compartilhado preenchia e oferecia salvar a senha do gerente. Agora o padrão
  // das outras janelas de senha de gerente, e os campos esvaziam depois da
  // conferência, com ou sem acerto.
  it("os campos não são os da tela de entrada: o navegador não preenche nem salva a senha do gerente", async () => {
    const user = userEvent.setup();
    montarComRotas();
    await user.click(screen.getByRole("button", { name: /Relat/ }));

    const senha = screen.getByPlaceholderText("••••••••");
    expect(senha).toHaveAttribute("name", "autorizacao-gerente");
    expect(senha).toHaveAttribute("autocomplete", "new-password");
    expect(senha).toHaveAttribute("data-1p-ignore");
    expect(senha).toHaveAttribute("data-lpignore", "true");

    const usuario = screen.getByPlaceholderText("nome de usuário");
    expect(usuario).toHaveAttribute("name", "autorizacao-gerente-usuario");
    expect(usuario).toHaveAttribute("autocomplete", "off");
    expect(usuario).toHaveAttribute("data-1p-ignore");
    expect(usuario).toHaveAttribute("data-lpignore", "true");
  });

  it("com a senha errada, o usuário e a senha somem dos campos", async () => {
    encerrarLiberacaoDoRelatorio();
    verificarSenhaDoRelatorio.mockResolvedValueOnce({ ok: false, semPermissao: false, erro: null });
    const user = userEvent.setup();
    montarComRotas();

    await digitarSenha(user);

    expect(await screen.findByText("Usuário, senha ou permissão incorretos.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("nome de usuário")).toHaveValue("");
    expect(screen.getByPlaceholderText("••••••••")).toHaveValue("");
  });

  // Com acerto a janela fecha, e abrir de novo já esvazia os campos: só o estado
  // do gancho mostra se a senha do gerente ficou guardada na memória da tela.
  it("com a senha certa, o usuário e a senha também saem do estado da tela", async () => {
    encerrarLiberacaoDoRelatorio();
    verificarSenhaDoRelatorio.mockResolvedValueOnce({ ok: true, semPermissao: false, erro: null });
    setAppMock({ currentUser: CAIXA, pending: [], sales: [], users: [], moduloHabilitado: () => true });
    const { result } = renderHook(() => useSidebar({}), {
      wrapper: ({ children }) => <MemoryRouter initialEntries={["/app/pdv"]}>{children}</MemoryRouter>,
    });

    act(() => { result.current.setAuthUser("gil"); result.current.setAuthPass("senha-do-gil"); });
    await act(() => result.current.handleAuthRelatorio());

    expect(verificarSenhaDoRelatorio).toHaveBeenCalledWith("gil", "senha-do-gil");
    expect(relatorioLiberadoPara(CAIXA.id)).toBe(true);
    expect(result.current.authUser).toBe("");
    expect(result.current.authPass).toBe("");
    encerrarLiberacaoDoRelatorio();
  });

  // Ajuste 2 da revisão da rodada 280 (segurança A-02): sem Relatórios no
  // plano, o Caixa via o cadeado, o gerente gastava a senha, o Histórico de
  // ações anotava "Relatório aberto com a senha de ..." e a rota mostrava que o
  // módulo não está no plano. O plano vem antes do cadeado.
  it("sem Relatórios no plano, o Caixa vê o convite do plano, e não a janela da senha", async () => {
    const user = userEvent.setup();
    setAppMock({ currentUser: CAIXA, pending: [], sales: [], users: [], moduloHabilitado: (m) => m !== "relatorios" });
    renderWithProviders(<Sidebar caixaAberto={true} onFechamento={vi.fn()} onAbertura={vi.fn()} onLogout={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /Relat/ }));

    expect(screen.getByText(/Relatório não está no seu plano/i)).toBeInTheDocument();
    expect(screen.queryByText("Acesso Restrito")).toBeNull();
  });

  it("se o plano perde Relatórios com a janela aberta, a senha não é conferida e nada é liberado nem anotado", async () => {
    encerrarLiberacaoDoRelatorio();
    verificarSenhaDoRelatorio.mockResolvedValueOnce({ ok: true, semPermissao: false, erro: null });
    let relatoriosNoPlano = true;
    const user = userEvent.setup();
    setAppMock({ currentUser: CAIXA, pending: [], sales: [], users: [], moduloHabilitado: (m) => m !== "relatorios" || relatoriosNoPlano });
    renderWithProviders(<Sidebar caixaAberto={true} onFechamento={vi.fn()} onAbertura={vi.fn()} onLogout={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /Relat/ }));
    relatoriosNoPlano = false;
    await user.type(screen.getByPlaceholderText("nome de usuário"), "gil");
    await user.type(screen.getByPlaceholderText("••••••••"), "senha-do-gil");
    await user.click(screen.getByRole("button", { name: "Acessar Relatório" }));

    expect(verificarSenhaDoRelatorio).not.toHaveBeenCalled();
    expect(relatorioLiberadoPara(CAIXA.id)).toBe(false);
    expect(logAction).not.toHaveBeenCalled();
    expect(screen.queryByText("Acesso Restrito")).toBeNull();
    expect(screen.getByText(/Relatório não está no seu plano/i)).toBeInTheDocument();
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

// Rodada 280 (TD068, item 4): o Gerente não tinha caminho no menu para o
// Financeiro e as Notas Emitidas, que moram na Gestão. A Gestão aparece para
// quem tem Configurações, Financeiro ou Relatórios; a outra entrada, as
// Configurações, continua só com Configurações.
describe("Sidebar, a Gestão aparece para quem tem uma seção dela", () => {
  function montarComo(role, permissions) {
    setAppMock({ currentUser: { id: 9, name: "Pessoa", username: "pessoa", role, permissions }, pending: [], sales: [], users: [] });
    return renderWithProviders(<Sidebar caixaAberto={true} onFechamento={vi.fn()} onAbertura={vi.fn()} onLogout={vi.fn()} />);
  }

  it("o Gerente de fábrica vê a Gestão, e não as Configurações", () => {
    montarComo("gerente", { pdv: true, relatorio: true, financeiro: true, configuracoes: false });
    expect(screen.getByRole("link", { name: /Gestão/ })).toHaveAttribute("href", "/app/admin");
    expect(screen.queryByRole("link", { name: /Configurações/ })).toBeNull();
  });

  it("só com Financeiro, ou só com Relatórios, a Gestão também aparece", () => {
    const { unmount } = montarComo("caixa", { pdv: true, financeiro: true });
    expect(screen.getByRole("link", { name: /Gestão/ })).toBeInTheDocument();
    unmount();
    montarComo("caixa", { pdv: true, relatorio: true });
    expect(screen.getByRole("link", { name: /Gestão/ })).toBeInTheDocument();
  });

  it("o Caixa de fábrica não vê a Gestão", () => {
    montarComo("caixa", { pdv: true, clientes: true, relatorio: false, financeiro: false, configuracoes: false });
    expect(screen.queryByRole("link", { name: /Gestão/ })).toBeNull();
  });
});

// Integração da rodada 291 (g4): o Delivery do menu pedia a permissão de
// produtos, e o caixa de fábrica, que a regra única do delivery deixa ver os
// pedidos, não achava a tela no menu (a rota o deixava entrar). O item segue a
// regra única: quem abre a tela do Delivery vê o item; fora do plano, ele
// aparece bloqueado, como os outros módulos.
describe("Sidebar, o Delivery segue a regra única do delivery (integração da rodada 291)", () => {
  function montarComo(role, permissions, extra = {}) {
    setAppMock({ currentUser: { id: 9, name: "Pessoa", username: "pessoa", role, permissions }, pending: [], sales: [], users: [], moduloHabilitado: () => true, ...extra });
    return renderWithProviders(<Sidebar caixaAberto={true} onFechamento={vi.fn()} onAbertura={vi.fn()} onLogout={vi.fn()} />);
  }

  it("o Caixa de fábrica, sem a permissão de produtos, vê o Delivery no menu", () => {
    montarComo("caixa", { pdv: true, clientes: true, produtos: false });
    expect(screen.getByRole("link", { name: /Delivery/ })).toHaveAttribute("href", "/app/delivery");
  });

  it("o Garçom, que não vê os pedidos nem configura o delivery, não vê o item", () => {
    montarComo("garcom", { palm: true, pdv: true, produtos: false });
    expect(screen.queryByRole("link", { name: /Delivery/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Delivery/ })).toBeNull();
  });

  it("sem o Delivery no plano, o Caixa vê o item bloqueado, e não escondido", () => {
    montarComo("caixa", { pdv: true, produtos: false }, { moduloHabilitado: (m) => m !== "delivery" });
    expect(screen.queryByRole("link", { name: /Delivery/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Delivery/ })).toBeInTheDocument();
  });
});
