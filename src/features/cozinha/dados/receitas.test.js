import { describe, it, expect, beforeEach, vi } from "vitest";

const { sb } = vi.hoisted(() => ({ sb: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  sb.current = createMockSupabase();
  return { supabase: sb.current };
});

import "@/lib/supabase";
import { tokenDe } from "@/test/sessaoDeTeste";
import { bancoSemAReceita, lerReceitas } from "./receitas";

const entrar = (tenantId) => sb.current.auth.getSession.mockResolvedValue({ data: { session: tenantId ? { access_token: tokenDe({ tenantId, cargo: "garcom" }) } : null } });
const FICHA = { produtoId: "7", nome: "Batata", rendimento: "1", preparo: "", ingredientes: [] };

beforeEach(() => { sb.current.reset(); entrar("t1"); });

describe("lerReceitas", () => {
  it("pede só a função da cozinha, sem parâmetro, com o token conferido, e nunca a tabela config", async () => {
    sb.current.setRpcResult("fichas_da_cozinha", { data: [FICHA], error: null });
    expect(await lerReceitas("t1")).toMatchObject({ data: [FICHA], error: null });
    expect(sb.current.calls).toEqual([
      { rpc: "fichas_da_cozinha", args: [undefined] },
      { rpc: "fichas_da_cozinha", method: "setHeader", args: ["Authorization", `Bearer ${tokenDe({ tenantId: "t1", cargo: "garcom" })}`] },
    ]);
  });

  it("loja sem ficha nenhuma é lista vazia, sem outra pergunta: a função recusa quem não pode ler", async () => {
    sb.current.setRpcResult("fichas_da_cozinha", { data: [], error: null });
    expect(await lerReceitas("t1")).toMatchObject({ data: [], error: null });
    expect(sb.current.calls.filter((c) => c.rpc && !c.method)).toHaveLength(1);
  });

  it.each([["de outro estabelecimento", "t2"], ["que acabou", null]])("com a sessão %s o pedido nem sai", async (_, tenantId) => {
    entrar(tenantId);
    const { data, error } = await lerReceitas("t1");
    expect(data).toBeNull();
    expect(error).toBeTruthy();
    expect(sb.current.calls).toEqual([]);
  });

  it("a recusa do banco sobe como erro", async () => {
    sb.current.setRpcError("fichas_da_cozinha", { code: "42501", message: "Seu usuário não tem a permissão Cozinha." });
    expect(await lerReceitas("t1")).toMatchObject({ data: null, error: { code: "42501" } });
  });
});

describe("bancoSemAReceita", () => {
  it.each([["PGRST202", true], ["42883", true], ["42501", false], [undefined, false]])("%s", (code, sim) => {
    expect(bancoSemAReceita(code && { code })).toBe(sim);
  });
});
