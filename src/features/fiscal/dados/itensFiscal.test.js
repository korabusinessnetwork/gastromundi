import { describe, it, expect, beforeEach, vi } from "vitest";

const h = vi.hoisted(() => {
  const state = { tabela: null, upsertArgs: null, selectArgs: null };
  const builder = {
    upsert: (...a) => { state.upsertArgs = a; return Promise.resolve({ data: null, error: null }); },
    select: (...a) => { state.selectArgs = a; return Promise.resolve({ data: [], error: null }); },
  };
  return { state, from: vi.fn((t) => { state.tabela = t; return builder; }) };
});
vi.mock("@/lib/supabase", () => ({ supabase: { from: h.from } }));

import { salvarConfigFiscalEmLote, listarResumoFiscalDosItens } from "./itensFiscal";

beforeEach(() => { vi.clearAllMocks(); h.state.upsertArgs = null; h.state.selectArgs = null; });

describe("salvarConfigFiscalEmLote (F-2)", () => {
  it("grava o mesmo imposto numa linha por produto, numa chamada só, sem repetir produto", async () => {
    await salvarConfigFiscalEmLote([3, "5", 3], { item_id: 99, ncm: "21069090", cfop: "5102", csosn: "102" });
    expect(h.from).toHaveBeenCalledTimes(1);
    expect(h.state.tabela).toBe("itens_fiscal");
    const [linhas, opcoes] = h.state.upsertArgs;
    expect(opcoes).toEqual({ onConflict: "item_id" });
    expect(linhas).toEqual([
      { ncm: "21069090", cfop: "5102", csosn: "102", item_id: 3 },
      { ncm: "21069090", cfop: "5102", csosn: "102", item_id: 5 },
    ]);
  });

  it("sem produto marcado não chama o banco", async () => {
    expect(await salvarConfigFiscalEmLote([], { ncm: "1" })).toEqual({ data: null, error: null });
    expect(h.from).not.toHaveBeenCalled();
  });
});

describe("listarResumoFiscalDosItens", () => {
  it("lê só as colunas que decidem se o produto está pronto, sem select *", async () => {
    await listarResumoFiscalDosItens();
    expect(h.state.selectArgs[0]).toBe("item_id, ncm, cest, cfop, csosn, cst_icms");
  });
});
