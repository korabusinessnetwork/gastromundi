import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// Rodada 4.3 da revisão de 2026-12.
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20270118_banco_mais_fechado.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const trecho = (de, ate) => SQL.slice(SQL.indexOf(de), ate ? SQL.indexOf(ate, SQL.indexOf(de)) : undefined);

describe("Banco mais fechado (20270118)", () => {
  it("B-15/X-13: as duas funções internas saem do alcance de quem está de fora", () => {
    expect(SQL).toMatch(/REVOKE EXECUTE ON FUNCTION public\.assinatura_ativa\(uuid\) FROM PUBLIC, anon, authenticated;/);
    expect(SQL).toMatch(/REVOKE EXECUTE ON FUNCTION public\.tenant_tem_modulo\(uuid, text\) FROM PUBLIC, anon, authenticated;/);
  });

  it("B-16: dinheiro e quantidade de venda sem negativo, validados", () => {
    for (const c of ["vendas_total_nao_negativo", "venda_pagamentos_valor_nao_negativo", "venda_itens_qtd_positiva", "venda_itens_preco_nao_negativo"]) {
      expect(SQL).toMatch(new RegExp(`ADD CONSTRAINT ${c} CHECK \\([^)]+\\) NOT VALID;`));
      expect(SQL).toMatch(new RegExp(`VALIDATE CONSTRAINT ${c};`));
    }
  });

  it("B-18: chave de acesso única por estabelecimento", () => {
    expect(SQL).toMatch(/DROP CONSTRAINT IF EXISTS notas_fiscais_chave_acesso_key;/);
    expect(SQL).toMatch(/UNIQUE \(tenant_id, chave_acesso\)/);
  });

  it("X-08: sales não aceita alteração", () => {
    expect(SQL).toMatch(/CREATE POLICY sales_sem_update ON public\.sales AS RESTRICTIVE FOR UPDATE USING \(false\);/);
  });

  it("X-10: auth_id só muda pelo servidor", () => {
    const t = trecho("CREATE OR REPLACE FUNCTION public.users_auth_id_so_servidor", "CREATE TRIGGER");
    expect(t).toMatch(/NEW\.auth_id IS DISTINCT FROM OLD\.auth_id/);
    expect(t).toMatch(/IN \('authenticated', 'anon'\)/);
    expect(SQL).toMatch(/CREATE TRIGGER users_auth_id_so_servidor BEFORE UPDATE ON public\.users/);
  });

  it("X-11: contingência e próximo número exigem quem emite", () => {
    const cont = trecho("CREATE OR REPLACE FUNCTION public.set_contingencia_fiscal", "REVOKE ALL ON FUNCTION public.set_contingencia_fiscal");
    expect(cont).toMatch(/NOT IN \('caixa', 'gerente', 'admin'\)/);
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.set_contingencia_fiscal\(boolean\) FROM PUBLIC, anon;/);
    const num = trecho("CREATE OR REPLACE FUNCTION public.proximo_numero_nfce", "REVOKE ALL ON FUNCTION public.proximo_numero_nfce");
    expect(num).toMatch(/public\.is_super_admin\(\) IS NOT TRUE\s+AND COALESCE\(auth\.jwt\(\) -> 'app_metadata' ->> 'gastro_role', ''\) NOT IN \('caixa', 'gerente', 'admin'\)/);
    expect(num).toMatch(/\(p_tenant_id = public\.tenant_atual_id\(\)\) IS NOT TRUE/);
  });

  it("X-17: sem cadastro ativo, sem papel, e nunca um token nulo", () => {
    const hook = trecho("CREATE OR REPLACE FUNCTION public.custom_access_token_hook", "REVOKE ALL ON FUNCTION public.custom_access_token_hook");
    expect(hook).toMatch(/COALESCE\(to_jsonb\(user_role\), 'null'::jsonb\)/);
    expect(hook).not.toMatch(/'garcom'/);
    expect(hook).toMatch(/AND active = true/);
    for (const p of ["delivery_fotos_insert", "delivery_fotos_update", "delivery_fotos_delete"]) {
      expect(trecho(`CREATE POLICY ${p}`, ";")).toMatch(/IN \('gerente', 'admin'\)/);
    }
  });

  it("X-14: teto geral por estabelecimento antes dos outros freios", () => {
    const rl = trecho("CREATE OR REPLACE FUNCTION public.delivery_rate_limit_check");
    expect(rl.indexOf("interval '1 minute'")).toBeLessThan(rl.indexOf("IF v_tel IS NULL THEN"));
    expect(rl).toMatch(/IF v_count >= 20 THEN/);
  });

  it("I-22: tempo máximo de consulta", () => {
    expect(SQL).toMatch(/ALTER ROLE authenticated SET statement_timeout = '15s';/);
    expect(SQL).toMatch(/ALTER ROLE anon SET statement_timeout = '5s';/);
  });
});
