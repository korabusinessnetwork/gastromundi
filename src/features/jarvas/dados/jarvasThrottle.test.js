// @vitest-environment jsdom
// D-21: a pausa de 6 horas da análise do Jarvas é por estabelecimento. Num
// computador com dois estabelecimentos, a análise de um não cala a do outro.
import { describe, it, expect, vi, beforeEach } from "vitest";

const buscarInsights = vi.hoisted(() => vi.fn(() => Promise.resolve({ data: [] })));
vi.mock("./jarvas", () => ({ registrarInsight: vi.fn(), buscarInsights }));
vi.mock("@/lib/supabase", () => {
  const b = { select: () => b, eq: () => b, gte: () => b, in: () => b, order: () => b, limit: () => Promise.resolve({ data: [], error: null }) };
  return { supabase: { from: () => b } };
});

import { executarAnaliseJarvas } from "./jarvasEngine";

const GERENTE = { role: "gerente", permissions: {} };
const ctx = (tenantId) => ({ products: [], estoque: {}, estoqueMinimos: {}, sales: [], fechamentos: [], currentUser: GERENTE, tenantId });

beforeEach(() => { localStorage.clear(); buscarInsights.mockClear(); });

describe("pausa da análise do Jarvas por estabelecimento", () => {
  it("analisar o estabelecimento A não pausa o B", async () => {
    await executarAnaliseJarvas(ctx("A"));
    await executarAnaliseJarvas(ctx("B"));
    expect(buscarInsights).toHaveBeenCalledTimes(2);
  });

  it("o mesmo estabelecimento fica pausado", async () => {
    await executarAnaliseJarvas(ctx("A"));
    await executarAnaliseJarvas(ctx("A"));
    expect(buscarInsights).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("jarvas_ultima_analise:A")).not.toBeNull();
  });

  it("sem a lista de avisos abertos, não analisa e não grava a pausa", async () => {
    buscarInsights.mockResolvedValueOnce({ data: null, error: { message: "rede" } });
    await executarAnaliseJarvas(ctx("C"));
    expect(localStorage.getItem("jarvas_ultima_analise:C")).toBeNull();
  });
});
