import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { supabase } from "@/lib/supabase";
import { lerVitrineDoDelivery } from "./vitrineDoDelivery";

// Rodada 291 (g9): o painel pergunta ao banco o que o cliente vê, pela mesma
// função pública da vitrine, em vez de adivinhar pela chave.
describe("lerVitrineDoDelivery", () => {
  beforeEach(() => supabase.reset());

  it("chama cardapio_publico com o slug da loja e devolve os ids", async () => {
    supabase.setRpcResult("cardapio_publico", {
      data: { produtos: [{ produto_id: 1 }, { produto_id: 2 }], combos: [{ combo_id: "c1" }] },
      error: null,
    });
    const { data, error } = await lerVitrineDoDelivery("casa-boa");
    expect(error).toBeNull();
    expect([...data.produtos]).toEqual(["1", "2"]);
    expect([...data.combos]).toEqual(["c1"]);
    expect(supabase.calls).toContainEqual({ rpc: "cardapio_publico", args: [{ p_slug: "casa-boa" }] });
  });

  it("sem slug não pergunta", async () => {
    const { data, error } = await lerVitrineDoDelivery("");
    expect(data).toBeNull();
    expect(error).toBeNull();
    expect(supabase.calls).toHaveLength(0);
  });

  it("loja sem configuração do delivery: vitrine vazia, marcada como sem configuração", async () => {
    supabase.setRpcResult("cardapio_publico", { data: null, error: null });
    const { data } = await lerVitrineDoDelivery("casa-boa");
    expect(data.produtos.size + data.combos.size).toBe(0);
    // Segurança A-1 da rodada 291: o painel precisa saber que a causa é a
    // falta da configuração, e não o cadastro nem a cozinha.
    expect(data.semConfig).toBe(true);
  });

  it("falha devolve o erro, sem vitrine", async () => {
    supabase.setRpcError("cardapio_publico", { message: "rede" });
    const { data, error } = await lerVitrineDoDelivery("casa-boa");
    expect(data).toBeNull();
    expect(error).toBeTruthy();
  });
});
