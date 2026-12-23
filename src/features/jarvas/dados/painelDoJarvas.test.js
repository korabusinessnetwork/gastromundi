import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { supabase } from "@/lib/supabase";
import { lerRetratoDoNegocio, lerPerguntasRestantes, contarUsoDoPainel } from "./painelDoJarvas";

const AUSENTE = { code: "PGRST202", message: "Could not find the function" };
const chamadas = (nome) => supabase.calls.filter((c) => c.rpc === nome);

beforeEach(() => {
  supabase.reset();
  vi.clearAllMocks();
});

describe("lerRetratoDoNegocio (rodada 221, uma leitura por abertura do menu ou troca de período)", () => {
  it("chama a função do retrato sem mandar o 'agora': o dia é o do estabelecimento, no servidor", async () => {
    supabase.setRpcResult("jarvas_retrato_do_negocio", { data: { versao: 1, hoje: "2026-12-20", periodos: {} }, error: null });
    const r = await lerRetratoDoNegocio();
    expect(r).toEqual({ estado: "ok", retrato: { versao: 1, hoje: "2026-12-20", periodos: {} } });
    const [{ args }] = chamadas("jarvas_retrato_do_negocio");
    expect(args[0]).toEqual({ p_limite_produtos: 10 });
    expect(args[0]).not.toHaveProperty("p_agora");
  });

  it("função ausente no banco: estado ausente; outra falha: erro; resposta sem os períodos: erro", async () => {
    supabase.setRpcError("jarvas_retrato_do_negocio", AUSENTE);
    expect(await lerRetratoDoNegocio()).toEqual({ estado: "ausente" });
    supabase.reset();
    supabase.setRpcError("jarvas_retrato_do_negocio", { code: "42501", message: "bloqueado" });
    expect(await lerRetratoDoNegocio()).toEqual({ estado: "erro" });
    supabase.reset();
    supabase.setRpcResult("jarvas_retrato_do_negocio", { data: { versao: 1 }, error: null });
    expect(await lerRetratoDoNegocio()).toEqual({ estado: "erro" });
  });

  it("exceção na chamada vira erro, nunca sobe para a tela", async () => {
    supabase.rpc.mockImplementationOnce(() => { throw new Error("rede"); });
    expect(await lerRetratoDoNegocio()).toEqual({ estado: "erro" });
  });
});

describe("lerPerguntasRestantes (contrato com a rodada 222)", () => {
  it("só lê, sem argumento, e devolve o que o banco disse", async () => {
    supabase.setRpcResult("jarvas_perguntas_restantes", { data: { liberado: true, limite: 30, usadas: 3, restantes: 27, motivo: null }, error: null });
    expect(await lerPerguntasRestantes()).toEqual({ estado: "ok", liberado: true, limite: 30, usadas: 3, restantes: 27, motivo: null });
    expect(chamadas("jarvas_perguntas_restantes")[0].args[0]).toBeUndefined();
  });

  it("bloqueado com a frase do banco", async () => {
    supabase.setRpcResult("jarvas_perguntas_restantes", { data: { liberado: false, limite: 0, usadas: 0, restantes: 0, motivo: "O plano do estabelecimento não inclui o Jarvas." }, error: null });
    expect(await lerPerguntasRestantes()).toMatchObject({ estado: "ok", liberado: false, motivo: "O plano do estabelecimento não inclui o Jarvas." });
  });

  it("enquanto a 222 não estiver no banco: ausente; falha ou formato estranho: erro", async () => {
    supabase.setRpcError("jarvas_perguntas_restantes", AUSENTE);
    expect(await lerPerguntasRestantes()).toEqual({ estado: "ausente" });
    supabase.reset();
    supabase.setRpcError("jarvas_perguntas_restantes", { code: "XX000", message: "x" });
    expect(await lerPerguntasRestantes()).toEqual({ estado: "erro" });
    supabase.reset();
    supabase.setRpcResult("jarvas_perguntas_restantes", { data: { liberado: "sim", restantes: "muitas" }, error: null });
    expect(await lerPerguntasRestantes()).toEqual({ estado: "erro" });
  });
});

describe("contarUsoDoPainel (sem esperar e ignorando erro)", () => {
  it("menu e sugestão levam o id do catálogo; recusa vai sem id", async () => {
    await contarUsoDoPainel("menu", "vendas_total");
    await contarUsoDoPainel("sugestao", "caixa_status");
    await contarUsoDoPainel("recusa");
    expect(chamadas("jarvas_contar_uso_do_painel").map((c) => c.args[0])).toEqual([
      { p_canal: "menu", p_pergunta: "vendas_total" },
      { p_canal: "sugestao", p_pergunta: "caixa_status" },
      { p_canal: "recusa" },
    ]);
  });

  it("nunca manda texto da pessoa: canal ou id fora do formato não chama o banco", async () => {
    await contarUsoDoPainel("ia", "vendas_total");
    await contarUsoDoPainel("menu", "quanto vendi hoje?");
    await contarUsoDoPainel("menu", "x".repeat(61));
    await contarUsoDoPainel("menu");
    await contarUsoDoPainel("recusa", "vendas_total");
    expect(chamadas("jarvas_contar_uso_do_painel")).toEqual([]);
  });

  it("função ausente, erro ou exceção não sobem", async () => {
    supabase.setRpcError("jarvas_contar_uso_do_painel", AUSENTE);
    await expect(contarUsoDoPainel("menu", "vendas_total")).resolves.toBeUndefined();
    supabase.reset();
    supabase.setRpcError("jarvas_contar_uso_do_painel", { code: "42501", message: "sem permissão" });
    await expect(contarUsoDoPainel("menu", "vendas_total")).resolves.toBeUndefined();
    supabase.rpc.mockImplementationOnce(() => { throw new Error("rede"); });
    await expect(contarUsoDoPainel("menu", "vendas_total")).resolves.toBeUndefined();
  });
});
