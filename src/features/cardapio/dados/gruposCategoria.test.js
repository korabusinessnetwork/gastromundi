import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import { removerGrupoDaCategoria } from "./gruposCategoria";

beforeEach(() => {
  mockSupabase.current.calls.splice(0);
  mockSupabase.current.setTableHandler("categoria_grupo", () => undefined);
  mockSupabase.current.setTableError("categoria_grupo", null);
});

// Integração das rodadas 330 a 336 (27/12/2026, resíduo 1 da rodada 332): tirar o
// tipo da categoria ("Outro") é um DELETE, e a regra que o recusa só esconde a
// linha: o banco volta zero linhas, sem erro. Sem pedir a linha apagada de volta,
// o supabase-js devolve `data: null` também quando apagou, e quem chama não tem
// como saber se gravou.
describe("removerGrupoDaCategoria devolve a linha apagada", () => {
  it("apaga só a categoria pedida e pede a linha de volta, pela categoria (a tabela não tem id)", async () => {
    mockSupabase.current.setTableResult("categoria_grupo", { data: [{ category: "Pratos" }], error: null });

    const { data, error } = await removerGrupoDaCategoria("Pratos");

    const chamadas = mockSupabase.current.calls.filter((c) => c.table === "categoria_grupo");
    expect(chamadas.map((c) => c.method)).toEqual(["delete", "eq", "select"]);
    expect(chamadas[1].args).toEqual(["category", "Pratos"]);
    expect(chamadas[2].args).toEqual(["category"]);
    expect([data, error]).toEqual([[{ category: "Pratos" }], null]);
  });
});
