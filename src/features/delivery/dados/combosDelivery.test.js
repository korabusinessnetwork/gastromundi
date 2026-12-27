import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { supabase } from "@/lib/supabase";
import { listarCombosDelivery, atualizarComboDelivery } from "./combosDelivery";

beforeEach(() => supabase.reset());

const chamadasEm = (tabela) => supabase.calls.filter((c) => c.table === tabela);

describe("listarCombosDelivery", () => {
  it("lê de combos só os campos que o painel usa, pelo nome", async () => {
    supabase.setTableResult("combos", { data: [{ id: "c1", nome: "Combo" }], error: null });

    const { data, error } = await listarCombosDelivery();

    expect(error).toBeNull();
    expect(data).toEqual([{ id: "c1", nome: "Combo" }]);
    const select = chamadasEm("combos").find((c) => c.method === "select");
    // Rodada 291 (g9): a composição vem junto, para o card dizer por que o
    // combo está fora do site (produto ou subproduto desativado). Rodada 331
    // (TD087): e as escolhas, para dizer quando o combo de montar ficou sem opção.
    expect(select.args[0]).toBe(
      "id, nome, preco_total, ativo, foto_url, descricao, disponivel_delivery, item_principal_id, "
      + "combo_produtos(produto_id), combo_subprodutos(subproduto_id, subprodutos(id, nome, ativo)), "
      + "grupos_escolha(minimo, origem, categoria, grupo_escolha_itens(produto_id, ativo))",
    );
    expect(chamadasEm("combos").some((c) => c.method === "order" && c.args[0] === "nome")).toBe(true);
  });

  it("erro na leitura devolve lista vazia e o erro", async () => {
    supabase.setTableError("combos", { message: "falhou" });

    const { data, error } = await listarCombosDelivery();

    expect(data).toEqual([]);
    expect(error).toEqual({ message: "falhou" });
  });
});

describe("atualizarComboDelivery", () => {
  it("grava no combo só os campos do delivery, já limpos", async () => {
    supabase.setTableResult("combos", { data: [{ id: "c1" }], error: null });

    const { error } = await atualizarComboDelivery("c1", { descricao: "  Serve dois ", nome: "Trocado" });

    expect(error).toBeNull();
    const update = chamadasEm("combos").find((c) => c.method === "update");
    expect(update.args[0]).toMatchObject({ descricao: "Serve dois" });
    expect(update.args[0]).not.toHaveProperty("nome");
    expect(update.args[0]).not.toHaveProperty("disponivel_delivery");
    expect(chamadasEm("combos").some((c) => c.method === "eq" && c.args[0] === "id" && c.args[1] === "c1")).toBe(true);
  });

  // A RLS de combos só deixa gerente e administrador gravarem, e um UPDATE
  // barrado por ela não dá erro: só não muda nenhuma linha. Sem conferir,
  // a tela diria "salvo" e o combo continuaria no site.
  it("nenhuma linha mudada vira erro com o que fazer", async () => {
    supabase.setTableResult("combos", { data: [], error: null });

    const { error } = await atualizarComboDelivery("c1", { disponivel_delivery: false });

    expect(error?.message).toMatch(/gerente ou ao administrador/);
  });

  it("erro do banco volta como veio", async () => {
    supabase.setTableError("combos", { message: "rede" });

    const { error } = await atualizarComboDelivery("c1", { disponivel_delivery: false });

    expect(error).toEqual({ message: "rede" });
  });

  it("sem id ou sem campo para gravar, não chama o banco", async () => {
    expect((await atualizarComboDelivery(null, { descricao: "a" })).error).toBeTruthy();
    expect((await atualizarComboDelivery("c1", { nome: "a" })).error).toBeNull();
    expect(chamadasEm("combos")).toHaveLength(0);
  });
});
