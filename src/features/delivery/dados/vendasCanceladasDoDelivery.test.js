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

  it("lê só as vendas canceladas que vieram do delivery, com campos explícitos", async () => {
    supabase.setTableResult("vendas", { data: [{ id: "v1", delivery_pedido_id: "a", total: 50 }], error: null });
    const { data, error } = await listarVendasCanceladasDoDelivery();
    expect(error).toBeNull();
    expect(data).toEqual([{ id: "v1", delivery_pedido_id: "a", total: 50 }]);
    const sel = supabase.calls.find((c) => c.table === "vendas" && c.method === "select");
    expect(sel.args[0]).not.toContain("*");
    expect(sel.args[0]).toMatch(/delivery_pedido_id/);
    const filtros = supabase.calls.filter((c) => c.table === "vendas" && ["eq", "not"].includes(c.method)).map((c) => [c.method, ...c.args]);
    expect(filtros).toEqual([["eq", "cancelada", true], ["not", "delivery_pedido_id", "is", null]]);
  });

  it("falha devolve o erro e lista vazia, para a tela não somar como se nada tivesse sido cancelado", async () => {
    supabase.setTableError("vendas", { message: "rede" });
    const { data, error } = await listarVendasCanceladasDoDelivery();
    expect(error).toBeTruthy();
    expect(data).toEqual([]);
  });
});
