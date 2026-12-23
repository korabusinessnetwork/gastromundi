import { describe, it, expect, vi, beforeEach } from "vitest";
import { tokenDe } from "@/test/sessaoDeTeste";

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import { lerTaxas, salvarTaxa } from "./taxas";

const entrar = (tenantId, cargo) =>
  mockSupabase.current.auth.getSession.mockResolvedValue({ data: { session: tenantId ? { access_token: tokenDe({ tenantId, cargo }) } : null } });
const LINHA = { id: 1, metodo: "credito", taxa: 3.5, dias: 30, vale_desde: null, quem_nome: "Ana", quando: "2026-12-22T12:00:00Z" };

beforeEach(() => {
  mockSupabase.current.reset();
  entrar("t1", "gerente");
});

describe("lerTaxas", () => {
  it("traz as linhas, só com as colunas que a tela usa", async () => {
    mockSupabase.current.setTableResult("taxas_pagamento", { data: [LINHA], error: null });
    expect(await lerTaxas("t1")).toEqual({ estado: "pronto", linhas: [LINHA], estabelecimento: "t1" });
    expect(mockSupabase.current.calls.find((c) => c.table === "taxas_pagamento").args).toEqual(["id,metodo,taxa,dias,vale_desde,quem_nome,quando"]);
  });

  it("sem nenhuma cadastrada é resposta, e não falha", async () => {
    expect(await lerTaxas("t1")).toEqual({ estado: "pronto", linhas: [], estabelecimento: "t1" });
  });

  it("vazio de quem o banco não deixa ler não é 'nenhuma taxa cadastrada'", async () => {
    entrar("t1", "caixa");
    expect((await lerTaxas("t1")).estado).toBe("sem_acesso");
  });

  it("vazio sem sessão, ou com o login de outro estabelecimento, é falha", async () => {
    entrar(null);
    expect((await lerTaxas("t1")).estado).toBe("erro");
    entrar("t2", "admin");
    expect((await lerTaxas("t1")).estado).toBe("erro");
  });

  it("banco ainda sem a tabela: o Financeiro segue como sempre foi", async () => {
    for (const code of ["42P01", "PGRST205"]) {
      mockSupabase.current.setTableError("taxas_pagamento", { code, message: "não existe" });
      expect(await lerTaxas("t1")).toEqual({ estado: "ainda_nao", linhas: [], estabelecimento: "t1" });
    }
  });

  it("falha de rede é falha", async () => {
    mockSupabase.current.setTableError("taxas_pagamento", { message: "Failed to fetch" });
    expect((await lerTaxas("t1")).estado).toBe("erro");
  });
});

describe("salvarTaxa", () => {
  it("grava só pela função do banco, dizendo de qual estabelecimento é a tela", async () => {
    mockSupabase.current.setRpcResult("salvar_taxa_pagamento", { data: { mudou: true }, error: null });
    const r = await salvarTaxa({ estabelecimento: "t1", metodo: "credito", taxa: 3.5, dias: 30, desde: null, anteriores: true });
    expect(r).toEqual({ data: { mudou: true }, error: null });
    expect(mockSupabase.current.rpc).toHaveBeenCalledWith("salvar_taxa_pagamento", {
      p_estabelecimento: "t1", p_metodo: "credito", p_taxa: 3.5, p_dias: 30, p_vale_desde: null, p_anteriores: true,
    });
  });
});
