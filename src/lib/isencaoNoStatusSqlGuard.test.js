import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// A cortesia (isento_ate) vale para o status que a tela confirma, igual à
// trava da RLS (assinatura_ativa).
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20270114_isencao_no_status.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe("Cortesia no status da assinatura (20270114)", () => {
  it("cortesia valendo vira 'ativo', depois do cancelado e antes da régua", () => {
    const cancelado = SQL.indexOf("IF v_status_atual = 'cancelado'");
    const cortesia = SQL.indexOf("IF v_isento_ate IS NOT NULL AND current_date <= v_isento_ate THEN");
    const regua = SQL.indexOf("calcular_status_assinatura(v_data_vencimento, v_carencia_dias)");
    expect(cancelado).toBeGreaterThan(-1);
    expect(cortesia).toBeGreaterThan(cancelado);
    expect(regua).toBeGreaterThan(cortesia);
    expect(SQL).toMatch(/v_status_calculado := 'ativo';/);
  });

  it("continua só para a plataforma ou o próprio estabelecimento", () => {
    expect(SQL).toMatch(/public\.is_super_admin\(\) IS NOT TRUE\s+AND p_tenant_id IS DISTINCT FROM public\.tenant_atual_id\(\)/);
    expect(SQL).toMatch(/SECURITY DEFINER\s+SET search_path/);
  });
});
