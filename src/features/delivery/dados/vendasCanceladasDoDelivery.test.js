import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { supabase } from "@/lib/supabase";
import { listarVendasCanceladasDoDelivery } from "./deliveryPedidos";

// Rodada 291 (g3): o Fechamento cruza o pedido entregue com a venda dele.
describe("listarVendasCanceladasDoDelivery", () => {
  beforeEach(() => supabase.reset());

  const filtrosDe = (metodos) => supabase.calls
    .filter((c) => c.table === "vendas" && metodos.includes(c.method))
    .map((c) => [c.method, ...c.args]);

  it("lê só as vendas canceladas dos pedidos que o Fechamento leu, com campos explícitos e em ordem", async () => {
    supabase.setTableResult("vendas", { data: [{ id: "v1", delivery_pedido_id: "a", total: 50 }], error: null });
    const { data, error } = await listarVendasCanceladasDoDelivery(["a", "b"]);
    expect(error).toBeNull();
    expect(data).toEqual([{ id: "v1", delivery_pedido_id: "a", total: 50 }]);
    const sel = supabase.calls.find((c) => c.table === "vendas" && c.method === "select");
    expect(sel.args[0]).not.toContain("*");
    expect(sel.args[0]).toMatch(/delivery_pedido_id/);
    // Ajuste da rodada 291 (revisão, ponto 4): antes lia toda venda cancelada
    // do delivery desde sempre, sem ordem, e o teto de linhas do PostgREST
    // cortava a lista em ordem qualquer numa loja com histórico.
    expect(filtrosDe(["eq", "in", "order"])).toEqual([
      ["eq", "cancelada", true],
      ["in", "delivery_pedido_id", ["a", "b"]],
      ["order", "delivery_pedido_id", { ascending: true }],
    ]);
  });

  it("sem pedido entregue, não pergunta ao banco", async () => {
    const { data, error } = await listarVendasCanceladasDoDelivery([]);
    expect(error).toBeNull();
    expect(data).toEqual([]);
    expect(supabase.calls).toHaveLength(0);
  });

  it("muitos pedidos vão em lotes de até 100 ids, cada um bem abaixo do teto de linhas", async () => {
    supabase.setTableResult("vendas", { data: [], error: null });
    const ids = Array.from({ length: 250 }, (_, i) => `p${i}`);
    await listarVendasCanceladasDoDelivery([...ids, "p0", null]);
    const lotes = filtrosDe(["in"]).map((f) => f[2]);
    expect(lotes.map((l) => l.length)).toEqual([100, 100, 50]);
    expect(lotes.flat()).toEqual(ids);
  });

  it("falha em qualquer lote devolve o erro e lista vazia, para a tela não somar como se nada tivesse sido cancelado", async () => {
    supabase.setTableError("vendas", { message: "rede" });
    const { data, error } = await listarVendasCanceladasDoDelivery(["a"]);
    expect(error).toBeTruthy();
    expect(data).toEqual([]);
  });
});
