// @vitest-environment jsdom
// D-21: a pausa de 6 horas da análise do Jarvas é por estabelecimento. Num
// computador com dois estabelecimentos, a análise de um não cala a do outro.
import { describe, it, expect, vi, beforeEach } from "vitest";

const buscarAvisosParaRepeticao = vi.hoisted(() => vi.fn(() => Promise.resolve({ data: [], error: null })));
vi.mock("./jarvas", () => ({
  registrarInsight: vi.fn(() => Promise.resolve({ error: null })),
  atualizarAviso: vi.fn(),
  encerrarAvisos: vi.fn(),
  buscarAvisosParaRepeticao,
}));
vi.mock("@/lib/supabase", () => {
  const b = { select: () => b, eq: () => b, gte: () => b, in: () => b, or: () => b, not: () => b, order: () => b, limit: () => Promise.resolve({ data: [], error: null }) };
  return { supabase: { from: () => b, rpc: () => Promise.resolve({ data: { produtos: [], subprodutos: [] }, error: null }) } };
});

import { executarAnaliseJarvas } from "./jarvasEngine";

const GERENTE = { role: "gerente", permissions: {} };
const ctx = (tenantId, currentUser = GERENTE) => ({ products: [], estoque: {}, estoqueMinimos: {}, sales: [], fechamentos: [], currentUser, tenantId });

beforeEach(() => { localStorage.clear(); buscarAvisosParaRepeticao.mockClear(); });

describe("pausa da análise do Jarvas por estabelecimento", () => {
  it("analisar o estabelecimento A não pausa o B", async () => {
    await executarAnaliseJarvas(ctx("A"));
    await executarAnaliseJarvas(ctx("B"));
    expect(buscarAvisosParaRepeticao).toHaveBeenCalledTimes(2);
  });

  it("o mesmo estabelecimento fica pausado", async () => {
    await executarAnaliseJarvas(ctx("A"));
    await executarAnaliseJarvas(ctx("A"));
    expect(buscarAvisosParaRepeticao).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("jarvas_ultima_analise:A")).not.toBeNull();
  });

  it("sem a lista de avisos abertos, não analisa e não grava a pausa", async () => {
    buscarAvisosParaRepeticao.mockResolvedValueOnce({ data: null, error: { message: "rede" } });
    await executarAnaliseJarvas(ctx("C"));
    expect(localStorage.getItem("jarvas_ultima_analise:C")).toBeNull();
  });
});

// S-9 do raio-x: nenhum teste chamava o motor com cargo que não é gerência.
describe("cargo que não é gerência não analisa", () => {
  for (const role of ["caixa", "garcom"]) {
    it(`${role}: nada é lido e a pausa não é gravada (a análise fica para o gerente)`, async () => {
      await executarAnaliseJarvas(ctx("D", { role, permissions: {} }));
      expect(buscarAvisosParaRepeticao).not.toHaveBeenCalled();
      expect(localStorage.getItem("jarvas_ultima_analise:D")).toBeNull();
    });
  }
});
