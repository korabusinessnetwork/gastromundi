import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// Onda 3: a renovação manual do Console conta a partir do maior entre o
// vencimento e hoje, e o estorno desfaz exatamente os dias somados.
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20270116_renovacao_a_partir_de_hoje.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const corte = SQL.indexOf("CREATE OR REPLACE FUNCTION public.estornar_pagamento_assinatura");
const RENOVACAO = SQL.slice(0, corte);
const ESTORNO = SQL.slice(corte);

describe("Renovação manual a partir de hoje (20270116)", () => {
  it("o pagamento guarda quantos dias somou", () => {
    expect(SQL).toMatch(/ADD COLUMN IF NOT EXISTS dias_adicionados integer\s+CHECK \(dias_adicionados IS NULL OR dias_adicionados > 0\);/);
  });

  it("a renovação soma o ciclo ao maior entre o vencimento e hoje", () => {
    expect(RENOVACAO).toMatch(/v_novo := GREATEST\(v_vencimento, current_date\) \+ v_ciclo;/);
    expect(RENOVACAO).toMatch(/SET data_vencimento\s+= v_novo,/);
    expect(RENOVACAO).toMatch(/calcular_status_assinatura\(v_novo, carencia_dias\)/);
    expect(RENOVACAO).toMatch(/v_novo - v_vencimento\);/);
    expect(RENOVACAO).toMatch(/FROM public\.assinaturas WHERE tenant_id = p_tenant_id FOR UPDATE;/);
    expect(RENOVACAO).not.toMatch(/data_vencimento \+ ciclo_dias/);
  });

  it("o estorno subtrai os dias que aquele pagamento somou", () => {
    expect(ESTORNO).toMatch(/SELECT estornado_em, dias_adicionados INTO v_estornado, v_dias/);
    expect(ESTORNO).toMatch(/SET data_vencimento\s+= data_vencimento - coalesce\(v_dias, ciclo_dias\),/);
    expect(ESTORNO).not.toMatch(/data_vencimento - ciclo_dias,/);
  });

  it("as duas continuam só da plataforma, com search_path fixo e sem anônimo", () => {
    expect(RENOVACAO).toMatch(/IF public\.is_super_admin\(\) IS NOT TRUE THEN/);
    expect(ESTORNO).toMatch(/IF public\.is_super_admin\(\) IS NOT TRUE THEN/);
    expect((SQL.match(/SECURITY DEFINER\s+SET search_path/g) ?? []).length).toBe(2);
    expect(SQL).toMatch(/confirmar_renovacao_assinatura\(uuid, date, numeric, text, text\) FROM PUBLIC, anon;/);
    expect(SQL).toMatch(/estornar_pagamento_assinatura\(uuid, text, text\) FROM PUBLIC, anon;/);
  });
});
