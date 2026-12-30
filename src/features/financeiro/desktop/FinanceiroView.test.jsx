// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Route, Routes, useLocation } from "react-router-dom";
import { screen, waitFor, fireEvent, act, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import { tokenDe } from "@/test/sessaoDeTeste";
import FinanceiroView from "./FinanceiroView";

beforeEach(() => {
  vi.clearAllMocks();
  mockSupabase.current.reset();
  // As taxas das maquininhas só valem lidas com a sessão deste estabelecimento.
  mockSupabase.current.auth.getSession.mockResolvedValue({ data: { session: { access_token: tokenDe({ tenantId: "t1", cargo: "gerente" }) } } });
  setAppMock({ currentUser: { name: "Gerente Teste", username: "gerente1", role: "gerente" } });
});

describe("FinanceiroView", () => {
  it("renderiza a lista vazia sem lançar exceção", async () => {
    renderWithProviders(<FinanceiroView />);

    expect(screen.getByText("Financeiro")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Nenhum lançamento no período.")).toBeInTheDocument());
  });

  it("cria uma despesa pelo modal 'Novo lançamento' e ela chama o insert em lancamentos", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FinanceiroView />);
    await waitFor(() => expect(screen.getByText("Nenhum lançamento no período.")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: /novo lançamento/i }));
    expect(screen.getByText("Novo Lançamento")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/valor \(r\$\)/i), "250");
    await user.type(screen.getByLabelText(/vencimento/i), "2026-08-05");

    await user.click(screen.getByRole("button", { name: /salvar lançamento/i }));

    await waitFor(() => {
      const insertCall = mockSupabase.current.calls.find((c) => c.table === "lancamentos" && c.method === "insert");
      expect(insertCall).toBeDefined();
    });

    const insertCall = mockSupabase.current.calls.find((c) => c.table === "lancamentos" && c.method === "insert");
    expect(insertCall.args[0]).toMatchObject({
      tipo: "despesa",
      categoria: "aluguel",
      valor: 250,
      status: "previsto",
      vencimento: "2026-08-05",
      origem: "manual",
      criado_por: "gerente1",
    });

    // modal fecha depois de salvar
    await waitFor(() => expect(screen.queryByText("Novo Lançamento")).not.toBeInTheDocument());
  });
});

// ── Run 2 da auditoria ────────────────────────────────────────────────
//
// A conta pura mora em @/lib/financeiro e tem teste próprio. Aqui ficam os
// defeitos que só existiam na fiação da tela: a conta atrasada que perdia o
// botão de baixa, a leitura que falha e vira "não tem lançamento", a baixa que
// falha em silêncio, e o lucro que misturava o dia UTC com o regime de caixa.
// O `financeiro.js` roda de verdade — só o banco é mockado.

/** O aluguel de julho, ainda em aberto e com o vencimento já passado. */
const ALUGUEL = {
  id: "aluguel", tipo: "despesa", categoria: "aluguel", descricao: "Aluguel de julho",
  valor: 2500, competencia: "2026-07-05", vencimento: "2026-07-05", status: "previsto",
};

/** Ficha do produto 7: R$ 30 de custo por unidade. */
const FICHA_PRATO = { produtoId: 7, rendimento: 1, ingredientes: [{ qtd: 1, custoUnit: 30 }] };

/** Uma venda de um prato do produto 7. */
const venda = (at, total = 100, extra = {}) => ({
  id: at, at, total, items: [{ id: 7, qty: 1 }], ...extra,
});

/**
 * Ensina o banco mockado a responder as consultas de `lancamentos` e as
 * fichas técnicas. `respostaBaixa` sobrescreve o retorno do update da baixa.
 */
function servirBanco({ linhas = [], erroListar = null, fichas = [], erroFichas = null, respostaBaixa } = {}) {
  const sup = mockSupabase.current;

  /** O id que a cadeia atual filtrou com `.eq("id", …)`. */
  const idFiltrado = () =>
    [...sup.calls].reverse().find((c) => c.method === "eq" && c.args?.[0] === "id")?.args?.[1];

  sup.setTableHandler("lancamentos", ({ method, args }) => {
    // baixarConta lê o tipo antes de decidir entre 'pago' e 'recebido'.
    if (method === "select" && args[0] === "id, tipo") {
      const alvo = linhas.find((l) => l.id === idFiltrado());
      return alvo ? { data: { id: alvo.id, tipo: alvo.tipo }, error: null } : { data: null, error: { message: "not found" } };
    }
    if (method === "select") {
      return erroListar ? { data: null, error: erroListar } : { data: linhas, error: null };
    }
    // processarVencidos marca em lote; a baixa grava quem baixou e quando.
    if (method === "update" && args[0]?.status === "vencido") return { data: null, error: null };
    if (method === "update" && "baixado_por" in (args[0] ?? {})) {
      if (respostaBaixa !== undefined) return respostaBaixa;
      const alvo = linhas.find((l) => l.id === idFiltrado());
      return { data: { ...alvo, status: args[0].status }, error: null };
    }
    return undefined;
  });

  sup.setTableHandler("config", () => (erroFichas
    ? { data: null, error: erroFichas }
    : { data: { key: "fichas_tecnicas", value: fichas }, error: null }));
}

/**
 * Renderiza a tela e trava o período em julho de 2026, para o teste não
 * depender do mês em que a suíte roda. A ordem importa: mexer no "Até"
 * primeiro arrasta o "De" junto (o seletor impede intervalo invertido).
 */
async function montar({ sales = [], ...banco } = {}) {
  servirBanco(banco);
  setAppMock({ currentUser: { name: "Gerente Teste", username: "gerente1", role: "gerente" }, sales });

  const utils = renderWithProviders(<FinanceiroView />);
  await waitFor(() => expect(screen.queryByText("Carregando…")).not.toBeInTheDocument());

  fireEvent.change(screen.getByLabelText("Data final do período"),   { target: { value: "2026-07-31" } });
  fireEvent.change(screen.getByLabelText("Data inicial do período"), { target: { value: "2026-07-01" } });
  return utils;
}

/** A linha da tabela que contém um texto. */
const linhaCom = (texto) => screen.getByText(texto).closest("tr");

/** Valor mostrado no card de um rótulo. */
const card = (rotulo) =>
  screen.getByText(rotulo).parentElement.querySelector(".resumo-cards__valor").textContent;

describe("FinanceiroView, conta atrasada (Run 2)", () => {
  it("a conta que venceu mantém o botão de baixar", async () => {
    // Abrir a tela roda processarVencidos, que vira o status para 'vencido'.
    // Daí a linha ficava vermelha e SEM botão: não existia jeito de marcar
    // como paga pela interface, embora baixarConta aceite a conta vencida e a
    // regra de negócio não restrinja a baixa ao status 'previsto'.
    await montar({ linhas: [ALUGUEL] });

    const linha = linhaCom("Aluguel de julho");
    expect(within(linha).getByText("Vencido")).toBeInTheDocument();
    expect(within(linha).getByText("Baixar")).toBeInTheDocument();
  });

  it("o dinheiro da conta vencida continua no card de a pagar", async () => {
    // Antes: "R$ 0,00 / R$ 0,00" — R$ 2.500 de aluguel atrasado sumiam do
    // resumo no mesmo instante em que a tela marcava a conta como vencida.
    await montar({ linhas: [ALUGUEL] });

    expect(card("Previsto (a receber / a pagar)")).toBe("R$ 0,00 / R$ 2.500,00");
  });

  it("conta já paga não oferece o botão de baixar de novo", async () => {
    await montar({ linhas: [{ ...ALUGUEL, status: "pago" }] });

    const linha = linhaCom("Aluguel de julho");
    expect(within(linha).getByText("Pago")).toBeInTheDocument();
    expect(within(linha).queryByText("Baixar")).not.toBeInTheDocument();
    expect(card("Saídas realizadas")).toBe("R$ 2.500,00");
  });
});

describe("FinanceiroView, leitura do financeiro falhou (Run 2)", () => {
  it("não afirma que o mês está sem lançamentos quando não conseguiu ler", async () => {
    await montar({ erroListar: { message: "network" } });

    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar o financeiro/i);
    expect(screen.queryByText("Nenhum lançamento no período.")).not.toBeInTheDocument();
    expect(screen.getByText("Não foi possível carregar os lançamentos.")).toBeInTheDocument();
    // E não mostra R$ 0,00 em todos os cards como se fosse o caixa do mês.
    expect(screen.queryByText("Entradas realizadas")).not.toBeInTheDocument();
  });

  it("o botão Tentar de novo recarrega e mostra os lançamentos", async () => {
    await montar({ erroListar: { message: "network" } });

    servirBanco({ linhas: [ALUGUEL] });
    await act(async () => { fireEvent.click(screen.getByText("Tentar de novo")); });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("Aluguel de julho")).toBeInTheDocument();
    expect(card("Previsto (a receber / a pagar)")).toBe("R$ 0,00 / R$ 2.500,00");
  });

  it("mês de verdade sem lançamento nenhum continua dizendo que está vazio", async () => {
    // Contrapeso: o estado vazio legítimo não pode ter virado estado de erro.
    await montar({ linhas: [] });

    expect(screen.getByText("Nenhum lançamento no período.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("Entradas realizadas")).toBeInTheDocument();
  });
});

describe("FinanceiroView, baixar conta (Run 2)", () => {
  it("avisa na tela quando a baixa falha, em vez de não acontecer nada", async () => {
    await montar({ linhas: [ALUGUEL], respostaBaixa: { data: null, error: { message: "sem conexão" } } });

    await act(async () => { fireEvent.click(screen.getByText("Baixar")); });

    expect(screen.getByRole("status")).toHaveTextContent(/não foi possível baixar a conta/i);
    // E a conta continua em aberto, com o botão para tentar de novo.
    const linha = linhaCom("Aluguel de julho");
    expect(within(linha).getByText("Vencido")).toBeInTheDocument();
    expect(within(linha).getByText("Baixar")).toBeInTheDocument();
  });

  it("não apaga a linha quando o banco responde vazio sem erro", async () => {
    // `{ data: null, error: null }` acontece quando o update não encontra a
    // linha (RLS, id de outro tenant). Sem a guarda do `!data`, a lista ficava
    // com um `null` no lugar da conta e o render seguinte quebrava.
    await montar({ linhas: [ALUGUEL], respostaBaixa: { data: null, error: null } });

    await act(async () => { fireEvent.click(screen.getByText("Baixar")); });

    expect(screen.getByRole("status")).toHaveTextContent(/não foi possível baixar a conta/i);
    expect(linhaCom("Aluguel de julho")).toBeInTheDocument();
    expect(card("Previsto (a receber / a pagar)")).toBe("R$ 0,00 / R$ 2.500,00");
  });

  it("baixa bem-sucedida move o valor de a pagar para saída realizada", async () => {
    await montar({ linhas: [ALUGUEL] });

    await act(async () => { fireEvent.click(screen.getByText("Baixar")); });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(within(linhaCom("Aluguel de julho")).getByText("Pago")).toBeInTheDocument();
    expect(card("Saídas realizadas")).toBe("R$ 2.500,00");
    expect(card("Previsto (a receber / a pagar)")).toBe("R$ 0,00 / R$ 0,00");
  });
});

describe("FinanceiroView, lucro do período (Run 2)", () => {
  const LUCRO = "Lucro (vendas − custo das fichas − saídas pagas)";

  it("a venda das 21h30 do dia 31 conta no mês em que foi vendida", async () => {
    // 2026-08-01T00:30:00Z = 31/07 às 21h30 em São Paulo. Lendo o dia UTC
    // (`at.slice(0,10)`) a venda caía em agosto: no fechamento de julho o
    // lucro do último dia do mês simplesmente não existia.
    await montar({ sales: [venda("2026-08-01T00:30:00.000Z")], fichas: [FICHA_PRATO] });

    expect(card(LUCRO)).toBe("R$ 70,00"); // 100 de venda − 30 de custo
  });

  it("essa mesma venda não é contada de novo em agosto", async () => {
    // Contrapeso: o dia local tem que EXCLUIR a venda de julho do mês
    // seguinte, não só passar a incluí-la em julho.
    await montar({ sales: [venda("2026-08-01T00:30:00.000Z")], fichas: [FICHA_PRATO] });

    fireEvent.change(screen.getByLabelText("Data inicial do período"), { target: { value: "2026-08-01" } });
    fireEvent.change(screen.getByLabelText("Data final do período"),   { target: { value: "2026-08-31" } });

    expect(card(LUCRO)).toBe("R$ 0,00");
  });

  it("noite de fiado não vira prejuízo: receita e custo saem das mesmas vendas", async () => {
    // A venda foi feita e o prato saiu da cozinha, mas o cliente pagou no
    // fiado — a receita fica 'previsto'. Antes a receita do lucro vinha só do
    // realizado (R$ 0) enquanto o custo vinha de todas as vendas (R$ 30): o
    // card mostrava "-R$ 30,00" num dia que na verdade deu R$ 70 de lucro.
    await montar({
      linhas: [{
        id: "fiado", tipo: "receita", categoria: "vendas", descricao: "Fiado do 12",
        valor: 100, competencia: "2026-07-15", vencimento: "2026-08-14", status: "previsto",
      }],
      sales: [venda("2026-07-15T18:00:00.000Z")],
      fichas: [FICHA_PRATO],
    });

    expect(card(LUCRO)).toBe("R$ 70,00");
    // E o fiado continua sendo dinheiro a receber, não dinheiro recebido.
    expect(card("Previsto (a receber / a pagar)")).toBe("R$ 100,00 / R$ 0,00");
    expect(card("Entradas realizadas")).toBe("R$ 0,00");
  });

  it("desconta do lucro as despesas já pagas", async () => {
    await montar({
      linhas: [{
        id: "gas", tipo: "despesa", categoria: "insumos", descricao: "Gás",
        valor: 20, competencia: "2026-07-15", status: "pago",
      }],
      sales: [venda("2026-07-15T18:00:00.000Z")],
      fichas: [FICHA_PRATO],
    });

    expect(card(LUCRO)).toBe("R$ 50,00"); // 100 − 30 de ficha − 20 de gás
  });

  it("venda cancelada não entra na receita nem no custo", async () => {
    await montar({
      sales: [
        venda("2026-07-15T18:00:00.000Z"),
        venda("2026-07-16T18:00:00.000Z", 100, { cancelada: true }),
      ],
      fichas: [FICHA_PRATO],
    });

    expect(card(LUCRO)).toBe("R$ 70,00");
  });

  it("lucro exatamente zerado não sai negativo em vermelho", async () => {
    // 39,90 + 8,70 de vendas contra 48,60 de despesa paga: em float o
    // resultado cru é -7.1e-15, e o card imprimia "-R$ 0,00" em vermelho
    // num dia que fechou empatado.
    await montar({
      linhas: [{
        id: "d", tipo: "despesa", categoria: "outros", descricao: "Empate",
        valor: 48.6, competencia: "2026-07-15", status: "pago",
      }],
      sales: [
        venda("2026-07-15T18:00:00.000Z", 39.9, { items: [] }),
        venda("2026-07-15T19:00:00.000Z", 8.7,  { items: [] }),
      ],
    });

    expect(card(LUCRO)).toBe("R$ 0,00");
  });
});

describe("FinanceiroView, lançamento salvo fora do período visível (Run 2)", () => {
  /** Preenche e salva uma despesa paga com a competência pedida. */
  async function salvarDespesaPaga(competencia) {
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /novo lançamento/i }));
    await user.type(screen.getByLabelText(/valor \(r\$\)/i), "2500");
    fireEvent.change(screen.getByLabelText("Competência"), { target: { value: competencia } });
    await user.selectOptions(screen.getByLabelText("Status"), "pago");
    await user.click(screen.getByRole("button", { name: /salvar lançamento/i }));
    await waitFor(() => expect(screen.queryByText("Novo Lançamento")).not.toBeInTheDocument());
  }

  it("avisa quando a competência salva não está no período da tela", async () => {
    // O modal fecha, a linha é filtrada pelo período e nada aparece na tela.
    // Sem aviso, o dono acredita que não salvou e lança de novo — despesa
    // dobrada no mês seguinte, e ninguém entende de onde saiu.
    const sup = mockSupabase.current;
    await montar({ linhas: [] });
    sup.setTableHandler("lancamentos", ({ method, args }) => {
      if (method === "insert") return { data: { id: "novo", ...args[0] }, error: null };
      return { data: [], error: null };
    });

    await salvarDespesaPaga("2026-08-05");

    expect(screen.getByRole("status")).toHaveTextContent(
      "Lançamento salvo para 05/08/2026, fora do período que está na tela.",
    );
    expect(screen.getByText("Nenhum lançamento no período.")).toBeInTheDocument();
  });

  it("lançamento dentro do período aparece na lista, sem aviso", async () => {
    const sup = mockSupabase.current;
    await montar({ linhas: [] });
    sup.setTableHandler("lancamentos", ({ method, args }) => {
      if (method === "insert") return { data: { id: "novo", ...args[0] }, error: null };
      return { data: [], error: null };
    });

    await salvarDespesaPaga("2026-07-20");

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(card("Saídas realizadas")).toBe("R$ 2.500,00");
  });
});


// Item 9 da varredura de 2026-12-16: fichas que não carregavam viravam custo
// zero, e o cartão mostrava um lucro quase igual à receita, dizendo que havia
// itens "sem ficha técnica" quando as fichas existiam.
describe("FinanceiroView, fichas técnicas que não carregaram", () => {
  it("não mostra lucro inventado e avisa, com tentar de novo", async () => {
    await montar({
      sales: [venda("2026-07-15T18:00:00.000Z")],
      erroFichas: { code: "42501", message: "permission denied" },
    });

    const rotulo = "Lucro (o custo dos produtos não carregou)";
    expect(card(rotulo)).toBe("—");
    expect(screen.queryByText(/sem ficha técnica/)).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("O custo dos produtos não carregou, então o lucro não pode ser calculado agora.");

    servirBanco({ fichas: [FICHA_PRATO] });
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(card("Lucro (vendas − custo das fichas − saídas pagas)")).toBe("R$ 70,00"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  // Rodada 346: o banco esconde as fichas de quem não é da gerência ativa, sem dar
  // erro. Tomado por "nenhuma ficha", o custo seria zero e o lucro, a venda inteira.
  it("fichas que o banco escondeu não viram lucro sem custo; sem ficha nenhuma, a conta segue", async () => {
    const naoVeio = { sales: [venda("2026-07-15T18:00:00.000Z")], erroFichas: { code: "PGRST116", message: "no rows" } };
    mockSupabase.current.setRpcResult("gestao_ativa_no_cadastro", { data: false, error: null });
    const { unmount } = await montar(naoVeio);
    expect(card("Lucro (o custo dos produtos não carregou)")).toBe("—");
    unmount();

    mockSupabase.current.setRpcResult("gestao_ativa_no_cadastro", { data: true, error: null });
    await montar(naoVeio);
    expect(screen.queryByText(/o custo dos produtos não carregou/i)).toBeNull();
  });
});

// Rodada 250: a taxa da maquininha sai do lucro, e a tela diz quanto ainda vai cair.
describe("FinanceiroView, taxas das maquininhas", () => {
  const CREDITO = { id: 1, metodo: "credito", taxa: 3.5, dias: 30, vale_desde: null };
  const COM_TAXAS = "Lucro estimado (vendas − custo das fichas − taxas das maquininhas − saídas pagas)";
  const no = (metodo, valor) => ({ pagamentos: [{ metodo, valor }] });
  const bloco = (nome) => screen.getByRole("region", { name: nome });
  const TAXAS = "Taxas das maquininhas (estimativa)";
  const CAIR = "Quanto ainda vai cair (estimativa)";

  async function abrir({ taxas = [], erroTaxas = null, sales = [], app = {}, periodo = ["2026-12-01", "2026-12-31"], ...banco } = {}) {
    servirBanco({ fichas: [FICHA_PRATO], ...banco });
    mockSupabase.current.setTableHandler("taxas_pagamento", () => ({ data: erroTaxas ? null : taxas, error: erroTaxas }));
    setAppMock({ currentUser: { name: "Ana", username: "ana", role: "admin", permissions: { configuracoes: true } }, sales, ...app });
    renderWithProviders(<Routes><Route path="/" element={<FinanceiroView />} /><Route path="/app/configuracoes" element={<Destino />} /></Routes>);
    await waitFor(() => expect(screen.queryByText("Carregando…")).not.toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("Data final do período"),   { target: { value: periodo[1] } });
    fireEvent.change(screen.getByLabelText("Data inicial do período"), { target: { value: periodo[0] } });
  }
  function Destino() { return <p>Fui para {useLocation().search}</p>; }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T15:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("desconta a taxa do lucro, como parcela à parte, com o detalhe por forma ao tocar", async () => {
    await abrir({ taxas: [CREDITO], sales: [venda("2026-12-10T18:00:00Z", 100, { pagamentos: [{ metodo: "credito", valor: 80 }, { metodo: "dinheiro", valor: 20 }] })] });

    expect(card(COM_TAXAS)).toBe("R$ 67,20"); // 100 de venda, 30 de ficha, 2,80 de taxa
    expect(bloco(TAXAS)).toHaveTextContent("R$ 2,80");
    expect(screen.queryByText(/Vendido R\$ 80,00/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver por forma de pagamento" }));
    expect(bloco(TAXAS)).toHaveTextContent("CréditoVendido R$ 80,00, taxa de 3,50%R$ 2,80");
  });

  it("sem nenhuma taxa cadastrada, o lucro é o de sempre e a tela diz quais formas faltam, com o atalho", async () => {
    await abrir({ sales: [venda("2026-12-10T18:00:00Z", 100, no("credito", 100)), venda("2026-12-11T18:00:00Z", 50, no("custom_vale_1", 50))],
      app: { metodosCustom: [{ id: "custom_vale_1", label: "Vale refeição" }], meiosPagamento: ["credito", "custom_vale_1"] } });

    expect(card("Lucro (vendas − custo das fichas − saídas pagas)")).toBe("R$ 90,00");
    expect(bloco(TAXAS)).toHaveTextContent("Sem taxa cadastrada: Crédito e Vale refeição. Estas vendas, de R$ 150,00, contam sem desconto.");
    expect(screen.queryByRole("region", { name: CAIR })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar taxas" }));
    expect(screen.getByText("Fui para ?aba=meios_pagamento&ir=taxas")).toBeInTheDocument();
  });

  it("quem não pode cadastrar não vê o atalho, e sabe a quem pedir", async () => {
    await abrir({ sales: [venda("2026-12-10T18:00:00Z", 100, no("credito", 100))], app: { currentUser: { username: "gil", role: "gerente", permissions: { financeiro: true, configuracoes: false } } } });
    expect(screen.queryByRole("button", { name: "Cadastrar taxas" })).toBeNull();
    expect(bloco(TAXAS)).toHaveTextContent("Peça a quem mexe nas Configurações para cadastrar em Meios de Pagamento.");
  });

  it("só venda em dinheiro e nenhuma taxa: a tela fica como era", async () => {
    await abrir({ sales: [venda("2026-12-10T18:00:00Z", 100, no("dinheiro", 100))] });
    expect(card("Lucro (vendas − custo das fichas − saídas pagas)")).toBe("R$ 70,00");
    expect(screen.queryByRole("region", { name: TAXAS })).toBeNull();
  });

  it("forma que saiu do cadastro não ganha atalho que não resolve", async () => {
    await abrir({ taxas: [CREDITO], sales: [venda("2026-12-10T18:00:00Z", 100, no("cartao", 100))] });
    fireEvent.click(screen.getByRole("button", { name: "Ver por forma de pagamento" }));
    expect(bloco(TAXAS)).toHaveTextContent("Cartão, com R$ 100,00 em vendas, não está mais nas formas de pagamento ativas e conta sem desconto.");
    expect(screen.queryByRole("button", { name: "Cadastrar taxas" })).toBeNull();
  });

  it("venda de antes de a taxa começar conta sem desconto, e a tela diz", async () => {
    await abrir({ taxas: [{ ...CREDITO, vale_desde: "2026-12-15" }], sales: [venda("2026-12-10T18:00:00Z", 100, no("credito", 100)), venda("2026-12-20T18:00:00Z", 100, no("credito", 100))] });
    expect(card(COM_TAXAS)).toBe("R$ 136,50");
    fireEvent.click(screen.getByRole("button", { name: "Ver por forma de pagamento" }));
    expect(bloco(TAXAS)).toHaveTextContent("As vendas de Crédito de antes de 15/12/2026, de R$ 100,00, contam sem desconto, porque a taxa só vale desse dia em diante.");
  });

  it("quanto ainda vai cair olha todas as vendas, não só as do período, e já sai sem a taxa", async () => {
    await abrir({
      taxas: [CREDITO, { id: 2, metodo: "debito", taxa: 2, dias: 1, vale_desde: null }],
      periodo: ["2026-12-22", "2026-12-22"],
      sales: [venda("2026-11-22T18:00:00Z", 100, no("credito", 100)), venda("2026-12-22T14:00:00Z", 50, no("debito", 50)), venda("2026-12-21T18:00:00Z", 200, no("credito", 200))],
    });
    expect(bloco(CAIR)).toHaveTextContent("R$ 338,50");
    expect(bloco(CAIR)).toHaveTextContent(/HojeR\$ 96,50AmanhãR\$ 49,00Próximos 7 diasR\$ 0,00Depois, até 20\/01\/2027R\$ 193,00/);
    expect(bloco(CAIR)).toHaveTextContent("Conta em dias corridos: fim de semana, feriado e antecipação podem mudar o dia.");
    // É só leitura: nada foi gravado.
    expect(mockSupabase.current.calls.filter((c) => ["insert", "update", "delete", "upsert"].includes(c.method))).toEqual([]);
  });

  it("faltando as vendas, não mostra lucro nem taxas, e oferece recarregar", async () => {
    await abrir({ taxas: [CREDITO], sales: [venda("2026-12-10T18:00:00Z", 100, no("credito", 100))], app: { faltamVendas: true } });
    expect(card("Lucro (faltam as vendas nesta tela)")).toBe("—");
    expect(screen.queryByRole("region", { name: TAXAS })).toBeNull();
    expect(screen.queryByRole("region", { name: CAIR })).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("O sistema ainda não conseguiu buscar as vendas, então o lucro e as taxas das maquininhas não podem ser calculados agora.");
    expect(screen.getByRole("button", { name: "Recarregar" })).toBeEnabled();
  });

  it("faltando as vendas e sem internet, o Recarregar espera a internet voltar", async () => {
    await abrir({ app: { faltamVendas: true, redeOnline: false } });
    expect(screen.getByRole("button", { name: "Recarregar" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Sem internet agora. Quando ela voltar, recarregue.");
  });

  it("com o sistema ainda abrindo, diz que está carregando em vez de dizer que faltam", async () => {
    await abrir({ app: { faltamVendas: true, loading: true } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Carregando as vendas...")).toBeInTheDocument();
  });

  it("taxas que não carregaram: não mostra o lucro cheio como se fosse real, e dá para tentar de novo", async () => {
    await abrir({ erroTaxas: { message: "Failed to fetch" }, sales: [venda("2026-12-10T18:00:00Z", 100, no("credito", 100))] });
    expect(card("Lucro (as taxas das maquininhas não carregaram)")).toBe("—");
    expect(screen.getByRole("alert")).toHaveTextContent("As taxas das maquininhas não carregaram, então o lucro não pode ser calculado agora.");
    mockSupabase.current.setTableHandler("taxas_pagamento", () => ({ data: [CREDITO], error: null }));
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(card(COM_TAXAS)).toBe("R$ 66,50"));
  });

  it("sem saber qual é o estabelecimento, tentar de novo daria o mesmo erro: oferece Recarregar", async () => {
    await abrir({ sales: [venda("2026-12-10T18:00:00Z", 100, no("credito", 100))], app: { tenant: null } });
    expect(await screen.findByRole("alert")).toHaveTextContent("O sistema não conseguiu abrir os dados do estabelecimento, então as taxas das maquininhas não carregaram e o lucro não pode ser calculado agora. Recarregue para buscar.");
    expect(screen.getByRole("button", { name: "Recarregar" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(card("Lucro (as taxas das maquininhas não carregaram)")).toBe("—");
  });

  it("nenhuma taxa cadastrada e só venda em forma fora das ativas: o quadro diz qual é, e não fica vazio", async () => {
    await abrir({ sales: [venda("2026-12-10T18:00:00Z", 100, no("cartao", 100))] });
    expect(bloco(TAXAS)).toHaveTextContent("Cartão, com R$ 100,00 em vendas, não está mais nas formas de pagamento ativas e conta sem desconto.");
    expect(screen.queryByRole("button", { name: "Cadastrar taxas" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ver por forma de pagamento" })).toBeNull();
  });

  // Ajuste da revisão: o caixa grava pela API uma venda com a forma que quiser, e esta derrubava a tela inteira.
  it.each(["constructor", "toString", "__proto__"])("venda com a forma %s não derruba a tela, com e sem taxa cadastrada", async (metodo) => {
    const sales = [venda("2026-12-10T18:00:00Z", 100, no("credito", 100)), venda("2026-12-20T18:00:00Z", 0.01, { ...no(metodo, 0.01), items: [] })];
    await abrir({ sales });
    expect(card("Lucro (vendas − custo das fichas − saídas pagas)")).toBe("R$ 70,01");
    expect(bloco(TAXAS)).toHaveTextContent(`${metodo}, com R$ 0,01 em vendas, não está mais nas formas de pagamento ativas e conta sem desconto.`);
    cleanup();

    await abrir({ taxas: [CREDITO], sales });
    expect(card(COM_TAXAS)).toBe("R$ 66,51");
    expect(bloco(CAIR)).toHaveTextContent(`Fora desta conta, por não ter prazo cadastrado: ${metodo}.`);
    fireEvent.click(screen.getByRole("button", { name: "Ver por forma de pagamento" }));
    expect(bloco(TAXAS)).toHaveTextContent(`${metodo}, com R$ 0,01 em vendas`);
  });

  it("banco ainda sem as taxas: tudo como antes, sem bloco nem aviso", async () => {
    await abrir({ erroTaxas: { code: "PGRST205", message: "não existe" }, sales: [venda("2026-12-10T18:00:00Z", 100, no("credito", 100))] });
    expect(card("Lucro (vendas − custo das fichas − saídas pagas)")).toBe("R$ 70,00");
    expect(screen.queryByRole("region", { name: TAXAS })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("cargo que o banco não deixa ler as taxas: o lucro aparece, dizendo que está sem o desconto", async () => {
    mockSupabase.current.auth.getSession.mockResolvedValue({ data: { session: { access_token: tokenDe({ tenantId: "t1", cargo: "caixa" }) } } });
    await abrir({ sales: [venda("2026-12-10T18:00:00Z", 100, no("credito", 100))], app: { currentUser: { username: "carla", role: "caixa", permissions: { financeiro: true } } } });
    expect(card("Lucro (vendas − custo das fichas − saídas pagas)")).toBe("R$ 70,00");
    expect(screen.getByText("Só o gerente e o administrador veem as taxas das maquininhas. O lucro desta tela está sem esse desconto.")).toBeInTheDocument();
  });

  it("período maior que as vendas carregadas avisa que o lucro e as taxas estão incompletos", async () => {
    const AVISO = /Este período começa antes dos últimos 90 dias/;
    await abrir({ taxas: [CREDITO] });
    expect(screen.queryByText(AVISO)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Este ano" }));
    expect(screen.getByText(AVISO)).toHaveTextContent("O lucro e as taxas só contam as vendas dos últimos 90 dias, então estão incompletos.");
  });
});
