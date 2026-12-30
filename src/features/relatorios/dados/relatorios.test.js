import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import {
  calcularPeriodo,
  calcularPeriodoAnterior,
  calcularPeriodoComparacao,
  rotuloComparacao,
  calcularVariacaoPercentual,
  calcularMargemProdutos,
  calcularCustoVendas,
  buscarRelatorioVendas,
  buscarFichasTecnicas,
  listarComandasCanceladasNoPeriodo,
} from "./relatorios";

beforeEach(() => {
  vi.clearAllMocks();
  mockSupabase.current?.calls?.splice(0);
});

describe("calcularPeriodo", () => {
  const ref = new Date("2026-07-15T14:30:00");

  it("'dia' cobre só o dia de referência", () => {
    const { inicio, fim } = calcularPeriodo("dia", ref);
    expect(inicio.toISOString().slice(0, 10)).toBe("2026-07-15");
    expect(fim.getTime() - inicio.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it("'semana' cobre os últimos 7 dias (inclui hoje)", () => {
    const { inicio, fim } = calcularPeriodo("semana", ref);
    expect((fim.getTime() - inicio.getTime()) / (24 * 60 * 60 * 1000)).toBe(7);
  });

  it("'mes' cobre os últimos 30 dias", () => {
    const { inicio, fim } = calcularPeriodo("mes", ref);
    expect((fim.getTime() - inicio.getTime()) / (24 * 60 * 60 * 1000)).toBe(30);
  });

  it("rejeita tipo desconhecido", () => {
    expect(() => calcularPeriodo("ano", ref)).toThrow();
  });
});

describe("calcularPeriodoAnterior", () => {
  it("retorna o intervalo imediatamente anterior, com mesma duração", () => {
    const inicio = new Date("2026-07-08T00:00:00Z");
    const fim = new Date("2026-07-15T00:00:00Z");
    const anterior = calcularPeriodoAnterior(inicio, fim);

    expect(anterior.fim.getTime()).toBe(inicio.getTime());
    expect(anterior.fim.getTime() - anterior.inicio.getTime()).toBe(fim.getTime() - inicio.getTime());
  });
});

describe("calcularPeriodoComparacao", () => {
  const inicioAtual = new Date("2026-07-08T00:00:00Z"); // início do período em análise

  it("'ontem' pega o único dia antes do período atual", () => {
    const { inicio, fim } = calcularPeriodoComparacao("ontem", inicioAtual);
    expect(fim.getTime()).toBe(inicioAtual.getTime());
    expect(fim.getTime() - inicio.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it("'7dias'/'30dias' pegam a janela anterior ancorada no início do período (sem sobrepor)", () => {
    const semana = calcularPeriodoComparacao("7dias", inicioAtual);
    expect(semana.fim.getTime()).toBe(inicioAtual.getTime());
    expect((semana.fim.getTime() - semana.inicio.getTime()) / (24 * 60 * 60 * 1000)).toBe(7);

    const mes = calcularPeriodoComparacao("30dias", inicioAtual);
    expect((mes.fim.getTime() - mes.inicio.getTime()) / (24 * 60 * 60 * 1000)).toBe(30);
  });

  it("'intervalo' usa as datas custom com o dia final inteiro (fim exclusivo)", () => {
    const { inicio, fim } = calcularPeriodoComparacao("intervalo", inicioAtual, { inicio: "2026-06-01", fim: "2026-06-30" });
    expect(inicio.getFullYear()).toBe(2026);
    expect(inicio.getMonth()).toBe(5); // junho
    expect(inicio.getDate()).toBe(1);
    // 30 dias de junho, dia final inteiro incluído
    expect((fim.getTime() - inicio.getTime()) / (24 * 60 * 60 * 1000)).toBe(30);
  });

  it("'intervalo' incompleto retorna null (não busca comparação pela metade)", () => {
    expect(calcularPeriodoComparacao("intervalo", inicioAtual, { inicio: "2026-06-01" })).toBeNull();
    expect(calcularPeriodoComparacao("intervalo", inicioAtual, {})).toBeNull();
  });

  it("rejeita tipo desconhecido", () => {
    expect(() => calcularPeriodoComparacao("ano", inicioAtual)).toThrow();
  });
});

describe("rotuloComparacao", () => {
  it("nomeia as janelas fixas", () => {
    expect(rotuloComparacao("ontem")).toBe("ontem");
    expect(rotuloComparacao("7dias")).toBe("7 dias anteriores");
    expect(rotuloComparacao("30dias")).toBe("30 dias anteriores");
  });

  it("formata o intervalo custom em dd/mm–dd/mm", () => {
    expect(rotuloComparacao("intervalo", { inicio: "2026-06-01", fim: "2026-06-30" })).toBe("01/06–30/06");
  });

  it("cai para 'período' quando o intervalo custom está incompleto", () => {
    expect(rotuloComparacao("intervalo", { inicio: "2026-06-01" })).toBe("período");
  });
});

describe("calcularVariacaoPercentual", () => {
  it("calcula aumento percentual", () => {
    expect(calcularVariacaoPercentual(150, 100)).toBe(50);
  });

  it("calcula queda percentual", () => {
    expect(calcularVariacaoPercentual(50, 100)).toBe(-50);
  });

  it("retorna null quando não há base de comparação (ambos zero)", () => {
    expect(calcularVariacaoPercentual(0, 0)).toBeNull();
  });

  it("retorna null quando o período anterior é zerado (não inventa '+100%')", () => {
    expect(calcularVariacaoPercentual(80, 0)).toBeNull();
  });
});

describe("calcularMargemProdutos", () => {
  it("calcula margem para produto com ficha técnica cadastrada", () => {
    const topProdutos = [{ produto_id: 1, nome: "X-Burguer", unidades: 10, receita: 300 }];
    const fichas = [{ produtoId: 1, rendimento: "1", ingredientes: [{ qtd: "1", custoUnit: "12" }] }];

    const [resultado] = calcularMargemProdutos(topProdutos, fichas);

    expect(resultado.semCusto).toBe(false);
    expect(resultado.custoUnitario).toBe(12);
    expect(resultado.custoTotal).toBe(120);
    expect(resultado.margemValor).toBe(180);
    expect(resultado.margemPercentual).toBeCloseTo(60, 5);
  });

  it("sinaliza semCusto quando não há ficha técnica para o produto (não inventa número)", () => {
    const topProdutos = [{ produto_id: 99, nome: "Suco", unidades: 5, receita: 50 }];

    const [resultado] = calcularMargemProdutos(topProdutos, []);

    expect(resultado.semCusto).toBe(true);
    expect(resultado.margemValor).toBeUndefined();
  });

  it("divide o custo da ficha pelo rendimento (custo por porção)", () => {
    const topProdutos = [{ produto_id: 2, nome: "Bolo (fatia)", unidades: 8, receita: 80 }];
    const fichas = [{ produtoId: 2, rendimento: "4", ingredientes: [{ qtd: "1", custoUnit: "20" }] }];

    const [resultado] = calcularMargemProdutos(topProdutos, fichas);

    expect(resultado.custoUnitario).toBe(5); // 20 / 4 porções
    expect(resultado.custoTotal).toBe(40);
  });
});

describe("calcularCustoVendas", () => {
  const fichas = [
    // custo por porção: (2 × 6) / 1 = 12
    { produtoId: 1, rendimento: "1", ingredientes: [{ qtd: "2", custoUnit: "6" }] },
    // custo por porção: 20 / 4 = 5
    { produtoId: 2, rendimento: "4", ingredientes: [{ qtd: "1", custoUnit: "20" }] },
  ];

  it("soma o custo por porção × quantidade dos itens com ficha", () => {
    const vendas = [
      { id: "v1", items: [{ id: 1, qty: 2 }, { id: 2, qty: 3 }] },
    ];

    const r = calcularCustoVendas(vendas, fichas);

    expect(r.custo).toBe(2 * 12 + 3 * 5); // 39
    expect(r.unidadesComFicha).toBe(5);
    expect(r.unidadesSemFicha).toBe(0);
  });

  it("conta itens sem ficha como 'sem ficha' em vez de inventar custo zero silencioso", () => {
    const vendas = [{ id: "v1", items: [{ id: 1, qty: 1 }, { id: 99, qty: 4 }] }];

    const r = calcularCustoVendas(vendas, fichas);

    expect(r.custo).toBe(12);
    expect(r.unidadesComFicha).toBe(1);
    expect(r.unidadesSemFicha).toBe(4);
  });

  it("ignora vendas canceladas e itens cancelados (Leva 15.3)", () => {
    const vendas = [
      { id: "v1", cancelada: true, items: [{ id: 1, qty: 10 }] },
      { id: "v2", items: [{ id: 1, qty: 1 }, { id: 2, qty: 2, cancelado: true }] },
    ];

    const r = calcularCustoVendas(vendas, fichas);

    expect(r.custo).toBe(12);
    expect(r.unidadesComFicha).toBe(1);
    expect(r.unidadesSemFicha).toBe(0);
  });

  it("assume qty 1 quando o item não traz quantidade (shape antigo do blob)", () => {
    const vendas = [{ id: "v1", items: [{ id: 2 }] }];

    const r = calcularCustoVendas(vendas, fichas);

    expect(r.custo).toBe(5);
    expect(r.unidadesComFicha).toBe(1);
  });

  it("lida com listas vazias/nulas sem quebrar", () => {
    expect(calcularCustoVendas(null, null)).toEqual({ custo: 0, unidadesComFicha: 0, unidadesSemFicha: 0 });
    expect(calcularCustoVendas([{ id: "v1" }], fichas).custo).toBe(0);
  });
});

describe("buscarRelatorioVendas", () => {
  it("rejeita período inválido sem chamar o Supabase", async () => {
    const { data, error } = await buscarRelatorioVendas({ inicio: "2026-07-10", fim: "2026-07-01" });
    expect(data).toBeNull();
    expect(error.message).toMatch(/início/i);
    expect(mockSupabase.current.calls).toHaveLength(0);
  });

  it("chama a RPC relatorio_vendas com o intervalo em ISO", async () => {
    mockSupabase.current.setRpcResult("relatorio_vendas", { data: { faturamento: 100 }, error: null });

    const { data, error } = await buscarRelatorioVendas({ inicio: "2026-07-01T00:00:00Z", fim: "2026-07-08T00:00:00Z" });

    expect(error).toBeNull();
    expect(data).toEqual({ faturamento: 100 });
    const chamada = mockSupabase.current.calls.find((c) => c.rpc === "relatorio_vendas");
    expect(chamada.args[0]).toEqual({
      p_inicio: "2026-07-01T00:00:00.000Z",
      p_fim: "2026-07-08T00:00:00.000Z",
      p_limite_produtos: 20,
      p_tz: expect.any(String),
    });
  });

  it("envia o fuso pedido em p_tz para a série diária não quebrar na virada do dia UTC", async () => {
    mockSupabase.current.setRpcResult("relatorio_vendas", { data: { faturamento: 0 }, error: null });

    await buscarRelatorioVendas({ inicio: "2026-07-01", fim: "2026-07-08", timezone: "America/Sao_Paulo" });

    const chamada = mockSupabase.current.calls.find((c) => c.rpc === "relatorio_vendas");
    expect(chamada.args[0].p_tz).toBe("America/Sao_Paulo");
  });

  it("propaga erro do Supabase sem lançar exceção", async () => {
    mockSupabase.current.setRpcError("relatorio_vendas", { message: "falha de rede" });

    const { data, error } = await buscarRelatorioVendas({ inicio: "2026-07-01", fim: "2026-07-08" });

    expect(data).toBeNull();
    expect(error.message).toBe("falha de rede");
  });
});

describe("buscarFichasTecnicas", () => {
  it("retorna a lista de fichas quando cadastradas", async () => {
    mockSupabase.current.setTableResult("config", { data: { key: "fichas_tecnicas", value: [{ produtoId: 1 }] }, error: null });

    const { data, error } = await buscarFichasTecnicas();

    expect(error).toBeNull();
    expect(data).toEqual([{ produtoId: 1 }]);
  });

  it("retorna lista vazia quando nenhuma ficha foi cadastrada ainda (não é erro)", async () => {
    mockSupabase.current.setTableError("config", { code: "PGRST116", message: "no rows" });
    mockSupabase.current.setRpcResult("gestao_ativa_no_cadastro", { data: true, error: null });

    const { data, error } = await buscarFichasTecnicas();

    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  // Rodada 346: a chave existe e o banco a esconde de quem não é da gerência ativa.
  // Sem o erro, o lucro sairia com custo zero e a margem diria "sem custo cadastrado".
  it.each([
    ["não é da gerência ativa", { data: false, error: null }, "leitura_sem_cargo"],
    ["não conseguiu perguntar", { data: null, error: { code: "42501" } }, "42501"],
  ])("nenhuma linha para quem %s é erro, e nunca 'nenhuma ficha'", async (_, resposta, code) => {
    mockSupabase.current.setTableError("config", { code: "PGRST116", message: "no rows" });
    mockSupabase.current.setRpcResult("gestao_ativa_no_cadastro", resposta);

    expect(await buscarFichasTecnicas()).toMatchObject({ data: [], error: { code } });
  });
});


// Rodada 215 (TD042): a aba Cancelamentos lê as comandas canceladas inteiras
// do arquivo das comandas, no período, só as canceladas.
describe("listarComandasCanceladasNoPeriodo", () => {
  const chamadas = () => mockSupabase.current.calls.filter((c) => c.table === "comandas_arquivadas");
  beforeEach(() => mockSupabase.current.reset());

  it("pede só as canceladas do período, com motivo, quem cancelou, quem autorizou e os itens", async () => {
    mockSupabase.current.setTableResult("comandas_arquivadas", { data: [{ id: "p-1", comanda: "5", itens: [] }], error: null });

    const { data, error } = await listarComandasCanceladasNoPeriodo({ desdeIso: "2026-12-19T03:00:00.000Z", ateIso: "2026-12-20T02:59:59.999Z" });

    expect(error).toBeNull();
    expect(data).toEqual([{ id: "p-1", comanda: "5", itens: [] }]);
    const porMetodo = (m) => chamadas().filter((c) => c.method === m).map((c) => c.args);
    const colunas = porMetodo("select")[0][0].split(",");
    expect(colunas).toEqual(expect.arrayContaining(["id", "comanda", "garcom", "arquivada_em", "cancelada_em",
      "motivo_cancelamento", "cancelada_por", "autorizada_por", "itens:dados->items"]));
    // Nunca a linha inteira do arquivo: só os itens de dentro dela.
    expect(colunas).not.toContain("dados");
    expect(porMetodo("eq")).toEqual([["dados->>status", "cancelada"]]);
    expect(porMetodo("gte")).toEqual([["arquivada_em", "2026-12-19T03:00:00.000Z"]]);
    expect(porMetodo("lte")).toEqual([["arquivada_em", "2026-12-20T02:59:59.999Z"]]);
    expect(porMetodo("range")).toEqual([[0, 999]]);
  });

  it("sem data final, não põe teto", async () => {
    await listarComandasCanceladasNoPeriodo({ desdeIso: "2026-09-20T00:00:00.000Z", ateIso: null });
    expect(chamadas().filter((c) => c.method === "lte")).toEqual([]);
  });

  it("devolve o erro do banco, sem lista pela metade", async () => {
    mockSupabase.current.setTableError("comandas_arquivadas", { code: "42501", message: "permission denied" });
    const { data, error } = await listarComandasCanceladasNoPeriodo({ desdeIso: "2026-12-19T03:00:00.000Z" });
    expect(data).toBeNull();
    expect(error).toMatchObject({ code: "42501" });
  });
});
