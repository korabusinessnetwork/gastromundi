import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { listarProdutosDoGuia, sessaoEhDoEstabelecimento } from "./primeirosPassos";
import { supabase } from "@/lib/supabase";
import { tokenDe } from "@/test/sessaoDeTeste";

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

// Ajuste da revisão: com a sessão vencida e sem conseguir renovar, o supabase-js
// pergunta como visitante. O banco devolve a lista vazia, sem erro, igual à de quem
// nunca vendeu, e ainda diz que a mensalidade está valendo.
describe("sessaoEhDoEstabelecimento", () => {
  const sessao = (tenantId) => ({ access_token: tokenDe({ tenantId, cargo: "admin" }) });
  it.each([
    ["a sessão é deste estabelecimento", sessao("t1"), true],
    ["não há sessão (venceu e não renovou)", null, false],
    ["a sessão é de outro estabelecimento", sessao("t2"), false],
    ["a sessão não é de estabelecimento nenhum (Console)", sessao(undefined), false],
  ])("%s", async (_nome, session, esperado) => {
    supabase.auth.getSession.mockResolvedValueOnce({ data: { session } });
    expect(await sessaoEhDoEstabelecimento("t1")).toBe(esperado);
  });

  it("sem saber o estabelecimento, a resposta é não", async () => {
    supabase.auth.getSession.mockResolvedValueOnce({ data: { session: sessao(undefined) } });
    expect(await sessaoEhDoEstabelecimento(null)).toBe(false);
  });
});
