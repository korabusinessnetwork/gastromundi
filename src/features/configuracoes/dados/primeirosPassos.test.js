import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { listarProdutosDoGuia } from "./primeirosPassos";
import { supabase } from "@/lib/supabase";

beforeEach(() => { supabase.reset(); });

describe("listarProdutosDoGuia", () => {
  it("pede só o que a regra do vendável usa, nunca todas as colunas", async () => {
    supabase.setTableResult("products", { data: [{ id: 1, category: "Cafés", active: true, tenant_id: "t1" }], error: null });

    const { data, error } = await listarProdutosDoGuia();

    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(supabase.calls.map((c) => [c.table, c.method, ...c.args])).toEqual([
      ["products", "select", "id,category,active,tenant_id"],
    ]);
  });

  it("devolve o erro para quem chama decidir", async () => {
    supabase.setTableError("products", { message: "Failed to fetch" });
    expect(await listarProdutosDoGuia()).toEqual({ data: null, error: { message: "Failed to fetch" } });
  });
});
