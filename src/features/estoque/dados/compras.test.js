import { describe, it, expect, beforeEach, vi } from "vitest";

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import { listarEntradasDaNota, listarItensDoProdutoNaNota, listarUltimasCompras } from "./compras";

const chamadas = (tabela, metodo) => mockSupabase.current.calls.filter((c) => c.table === tabela && c.method === metodo).map((c) => c.args);

beforeEach(() => mockSupabase.current.reset());

describe("listarEntradasDaNota", () => {
  it("lê só as entradas daquela nota, com as colunas da comparação", async () => {
    mockSupabase.current.setTableResult("estoque_entradas", { data: [{ product_id: 1 }], error: null });
    expect(await listarEntradasDaNota("nf1")).toEqual({ data: [{ product_id: 1 }], error: null });
    expect(chamadas("estoque_entradas", "eq")).toEqual([["nota_fiscal_id", "nf1"]]);
    expect(chamadas("estoque_entradas", "select")[0][0]).not.toContain("*");
  });
});

describe("listarItensDoProdutoNaNota", () => {
  it("lê a unidade, o fator e o preço só daquele produto naquela nota, sem o brinde", async () => {
    const linha = { unidade_xml: "KG", fator_conversao: 1, preco_unitario: 42 };
    mockSupabase.current.setTableResult("notas_fiscais_itens", { data: [linha], error: null });
    expect(await listarItensDoProdutoNaNota("nf1", 1)).toEqual({ data: [linha], error: null });
    expect(chamadas("notas_fiscais_itens", "eq")).toEqual([["nota_fiscal_id", "nf1"], ["product_id", 1]]);
    expect(chamadas("notas_fiscais_itens", "gt")).toEqual([["preco_unitario", 0]]);
    expect(chamadas("notas_fiscais_itens", "select")).toEqual([["unidade_xml, fator_conversao, preco_unitario"]]);
  });
});

describe("listarUltimasCompras", () => {
  it("traz as mais recentes de cada produto numa leitura só, com limite por produto", async () => {
    mockSupabase.current.setTableResult("products", {
      data: [
        { id: 1, estoque_entradas: [{ product_id: 1, preco_unitario: 40 }] },
        { id: 2, estoque_entradas: [] },
        { id: 3, estoque_entradas: [{ product_id: 3, preco_unitario: 9 }, { product_id: 3, preco_unitario: 8 }] },
      ],
      error: null,
    });
    const { data, error } = await listarUltimasCompras([1, 2, 3]);
    expect(error).toBeNull();
    expect(data.map((e) => [e.product_id, e.preco_unitario])).toEqual([[1, 40], [3, 9], [3, 8]]);
    expect(chamadas("products", "in")).toEqual([["id", [1, 2, 3]]]);
    // Sem brinde, da mais recente para a mais antiga, e o limite é por produto.
    const naTabela = { referencedTable: "estoque_entradas" };
    expect(chamadas("products", "gt")).toEqual([["estoque_entradas.preco_unitario", 0]]);
    expect(chamadas("products", "order")).toEqual([
      ["data_entrada", { ...naTabela, ascending: false }], ["created_at", { ...naTabela, ascending: false }],
    ]);
    expect(chamadas("products", "limit")).toEqual([[40, naTabela]]);
  });

  it("erro de leitura sobe como erro, e não como produto sem compra", async () => {
    mockSupabase.current.setTableError("products", { message: "falhou" });
    expect(await listarUltimasCompras([1])).toEqual({ data: null, error: { message: "falhou" } });
  });
});
