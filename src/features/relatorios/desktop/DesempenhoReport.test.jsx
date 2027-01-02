// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

// DesempenhoReport lê metodosCustom do AppContext para rotular formas de
// pagamento custom (white-label). O teste não monta o AppProvider, então
// mockamos o useApp com uma lista vazia (métodos nativos bastam aqui).
vi.mock("@/context/AppContext", () => {
  // Todos os ganchos do contexto devolvem o mesmo dublê (tarefa 2.8).
  const gancho = () => ({ metodosCustom: [] });
  return { useSessao: gancho, useOffline: gancho, useConfig: gancho, useCatalogo: gancho, useComandas: gancho, useCaixa: gancho };
});

import DesempenhoReport from "./DesempenhoReport";
import { FORMAS_ESTRANHAS } from "@/test/formasEstranhas";

beforeEach(() => {
  vi.clearAllMocks();
  mockSupabase.current.reset();
});

const RESUMO_PADRAO = {
  faturamento: 500,
  numero_vendas: 10,
  por_dia: [
    { dia: "2026-07-01", total: 200 },
    { dia: "2026-07-02", total: 300 },
  ],
  por_metodo: [
    { metodo: "pix", total: 300 },
    { metodo: "dinheiro", total: 200 },
  ],
  top_produtos: [
    { produto_id: 1, nome: "X-Burguer", unidades: 10, receita: 300 },
    { produto_id: 2, nome: "Suco", unidades: 5, receita: 50 },
  ],
};

describe("DesempenhoReport", () => {
  it("mostra estado de carregando e depois os KPIs, o gráfico de dias e a margem (quando há ficha técnica)", async () => {
    mockSupabase.current.setRpcResult("relatorio_vendas", { data: RESUMO_PADRAO, error: null });
    mockSupabase.current.setTableResult("config", {
      data: { key: "fichas_tecnicas", value: [{ produtoId: 1, rendimento: "1", ingredientes: [{ qtd: "1", custoUnit: "12" }] }] },
      error: null,
    });

    render(<DesempenhoReport />);

    expect(screen.getByText(/carregando relatório/i)).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText("R$ 500,00")).toBeInTheDocument());
    expect(screen.getByText("Vendas Realizadas")).toBeInTheDocument();
    expect(screen.getByText("X-Burguer")).toBeInTheDocument();

    // margem calculada para o produto com ficha técnica (receita 300 - custo 120 = 180, 60%)
    expect(screen.getByText(/R\$ 180.00 \(60%\)/)).toBeInTheDocument();
    // produto sem ficha técnica sinaliza claramente, sem inventar número
    expect(screen.getByText(/sem custo cadastrado/i)).toBeInTheDocument();
  });

  it("mostra estado vazio explícito quando não há vendas no período", async () => {
    mockSupabase.current.setRpcResult("relatorio_vendas", {
      data: { faturamento: 0, numero_vendas: 0, por_dia: [], por_metodo: [], top_produtos: [] },
      error: null,
    });
    mockSupabase.current.setTableResult("config", { data: { key: "fichas_tecnicas", value: [] }, error: null });

    render(<DesempenhoReport />);

    await waitFor(() => expect(screen.getByText(/nenhuma venda no período selecionado/i)).toBeInTheDocument());
  });

  it("mostra erro explícito quando a RPC falha, sem quebrar a tela", async () => {
    mockSupabase.current.setRpcError("relatorio_vendas", { message: "falha de rede" });
    mockSupabase.current.setTableResult("config", { data: { key: "fichas_tecnicas", value: [] }, error: null });

    render(<DesempenhoReport />);

    await waitFor(() => expect(screen.getByText(/não foi possível carregar o relatório/i)).toBeInTheDocument());
  });

  it("permite escolher a janela de comparação e nomeia a variação no selo do KPI", async () => {
    const user = userEvent.setup();
    mockSupabase.current.setRpcResult("relatorio_vendas", { data: RESUMO_PADRAO, error: null });
    mockSupabase.current.setTableResult("config", { data: { key: "fichas_tecnicas", value: [] }, error: null });

    render(<DesempenhoReport />);
    await waitFor(() => expect(screen.getByText("R$ 500,00")).toBeInTheDocument());

    // Comparação ligada por padrão -> selo nomeia a janela ("vs. ontem")
    expect(screen.getAllByText(/vs\. ontem/i).length).toBeGreaterThan(0);

    // Abre o popover pelo botão e escolhe "30 dias"
    await user.click(screen.getByRole("button", { name: /ontem/i }));
    await user.click(screen.getByRole("menuitemradio", { name: "30 dias" }));

    // Selo passa a nomear a nova janela
    await waitFor(() => expect(screen.getAllByText(/vs\. 30 dias anteriores/i).length).toBeGreaterThan(0));
  });

  it("período 'Período' (intervalo) exige as duas datas antes de buscar", async () => {
    const user = userEvent.setup();
    mockSupabase.current.setRpcResult("relatorio_vendas", { data: RESUMO_PADRAO, error: null });
    mockSupabase.current.setTableResult("config", { data: { key: "fichas_tecnicas", value: [] }, error: null });

    render(<DesempenhoReport />);
    await waitFor(() => expect(screen.getByText("R$ 500,00")).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Período" }));

    expect(screen.getByText(/selecione as duas datas/i)).toBeInTheDocument();
  });
});

// Fichas que não carregam não são "sem custo cadastrado": isso mandava o dono
// cadastrar um custo que já existe (achado na rodada 185, junto do item 9 da
// varredura de 2026-12-16).
describe("DesempenhoReport, fichas técnicas que não carregaram", () => {
  it("avisa, não diz que falta cadastrar, e tentar de novo traz a margem", async () => {
    mockSupabase.current.setRpcResult("relatorio_vendas", { data: RESUMO_PADRAO, error: null });
    mockSupabase.current.setTableError("config", { code: "42501", message: "permission denied" });

    render(<DesempenhoReport />);

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("O custo dos produtos não carregou, então a margem não aparece agora.");
    expect(screen.queryByText(/sem custo cadastrado/i)).toBeNull();
    expect(screen.getAllByText("custo não carregou")).toHaveLength(2);

    mockSupabase.current.setTableError("config", null);
    mockSupabase.current.setTableResult("config", {
      data: { key: "fichas_tecnicas", value: [{ produtoId: 1, rendimento: "1", ingredientes: [{ qtd: "1", custoUnit: "12" }] }] },
      error: null,
    });
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.getByText(/R\$ 180.00 \(60%\)/)).toBeInTheDocument());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  // Rodada 346: o banco esconde as fichas de quem não é da gerência ativa, sem dar
  // erro. É quem foi rebaixado ou desligado com o Relatório aberto.
  it("fichas que o banco escondeu também não viram 'sem custo cadastrado'", async () => {
    mockSupabase.current.setRpcResult("relatorio_vendas", { data: RESUMO_PADRAO, error: null });
    mockSupabase.current.setRpcResult("gestao_ativa_no_cadastro", { data: false, error: null });
    mockSupabase.current.setTableError("config", { code: "PGRST116", message: "no rows" });

    render(<DesempenhoReport />);

    expect(await screen.findByRole("alert")).toHaveTextContent("O custo dos produtos não carregou, então a margem não aparece agora.");
    expect(screen.queryByText(/sem custo cadastrado/i)).toBeNull();
    mockSupabase.current.setTableError("config", null);
  });
});

// TD073 (rodada 291): o relatório do banco devolve a forma como foi gravada.
describe("DesempenhoReport, faturamento por forma de pagamento com formas estranhas", () => {
  it("cada uma numa linha, com nome e valor", async () => {
    mockSupabase.current.setRpcResult("relatorio_vendas", {
      data: { ...RESUMO_PADRAO, por_metodo: [{ metodo: "dinheiro", total: 200 }, ...FORMAS_ESTRANHAS.map(({ id }) => ({ metodo: id, total: 20 }))] },
      error: null,
    });
    mockSupabase.current.setTableResult("config", { data: { key: "fichas_tecnicas", value: [] }, error: null });
    render(<DesempenhoReport />);
    await waitFor(() => expect(screen.getByText("Faturamento por forma de pagamento")).toBeInTheDocument());

    const secao = screen.getByText("Faturamento por forma de pagamento").parentElement;
    const linhas = [...secao.querySelectorAll(".barra-horizontal-linha")]
      .map((l) => [l.querySelector(".barra-horizontal-linha__label").textContent, l.querySelector(".barra-horizontal-linha__valor").textContent]);
    expect(linhas).toEqual([["Dinheiro", "R$ 200,00"], ...FORMAS_ESTRANHAS.map(({ nome }) => [nome, "R$ 20,00"])]);
  });
});

// Rodada 310 (TD078): o banco manda os mais vendidos já desempatados (migration
// 20270428), e a tabela mostra a lista na ordem dela, sem ordenar de novo. O mesmo
// produto pode vir em duas linhas, uma por nome (produto renomeado), e o item sem
// produto não tem código: trocar de período mostra a lista nova inteira, sem linha
// repetida, fora de ordem ou da lista anterior (a tabela some enquanto carrega).
// As listas falsas abaixo fogem de propósito da ordem que o banco mandaria (por
// exemplo, "Bolo novo" antes de "Suco" com a mesma receita): se a tela reordenasse,
// o teste pegaria. Integração da rodada 310, menor da revisão.
describe("DesempenhoReport, mais vendidos na ordem do banco", () => {
  const nomes = () => [...document.querySelectorAll(".tabela-produtos__nome")].map((e) => e.textContent);
  const comTop = (top_produtos) => ({ data: { ...RESUMO_PADRAO, top_produtos }, error: null });

  it("mostra a lista na ordem do banco e, trocando de período, segue a lista nova", async () => {
    const user = userEvent.setup();
    mockSupabase.current.setRpcResult("relatorio_vendas", comTop([
      { produto_id: 1, nome: "Suco", unidades: 6, receita: 60 },
      { produto_id: 7, nome: "Bolo velho", unidades: 2, receita: 40 },
      { produto_id: 7, nome: "Bolo novo", unidades: 2, receita: 40 },
      { produto_id: null, nome: "Avulso", unidades: 1, receita: 30 },
    ]));
    mockSupabase.current.setTableResult("config", { data: { key: "fichas_tecnicas", value: [] }, error: null });

    render(<DesempenhoReport />);
    await waitFor(() => expect(nomes()).toEqual(["Suco", "Bolo velho", "Bolo novo", "Avulso"]));

    mockSupabase.current.setRpcResult("relatorio_vendas", comTop([
      { produto_id: 7, nome: "Bolo novo", unidades: 3, receita: 60 },
      { produto_id: 1, nome: "Suco", unidades: 6, receita: 60 },
      { produto_id: 7, nome: "Bolo velho", unidades: 1, receita: 20 },
      { produto_id: 3, nome: "Pastel", unidades: 1, receita: 5 },
    ]));
    await user.click(screen.getByRole("button", { name: "30 dias" }));
    await waitFor(() => expect(nomes()).toEqual(["Bolo novo", "Suco", "Bolo velho", "Pastel"]));
  });
});
