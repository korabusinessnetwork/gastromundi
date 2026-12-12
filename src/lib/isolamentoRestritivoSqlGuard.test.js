import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// Rodada 2.2 da revisão de 2026-12 (B-14, X-15): toda tabela com tenant_id e
// policy de acesso tem a trava RESTRICTIVE por estabelecimento. A lista vem da
// conferência em produção de 2026-12-12; a consulta para refazer está no
// cabeçalho da migration.
const SQL = readFileSync(
  join(__dirname, "../../supabase/migrations/20270112_isolamento_restritivo_em_todas.sql"),
  "utf8",
).split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

const COM_TRAVA_SIMPLES = [
  "assinaturas",
  "assinaturas_pagamentos",
  "ia_uso",
  "nfce_inutilizacoes",
  "role_permissions",
  "solicitacoes_conta",
  "tenant_addons",
  "tenant_certificado_fiscal",
  "tenant_fiscal_config",
];

describe("Isolamento por estabelecimento em todas as tabelas (rodada 2.2)", () => {
  it("as nove tabelas recebem a trava pelo laço", () => {
    for (const t of COM_TRAVA_SIMPLES) expect(SQL).toContain(`'${t}'`);
    expect(SQL).toMatch(/AS RESTRICTIVE FOR ALL '\s*'USING \(tenant_id = tenant_atual_id\(\) OR is_super_admin\(\)\) '\s*'WITH CHECK \(tenant_id = tenant_atual_id\(\) OR is_super_admin\(\)\)'/);
  });

  it("users e cadastros_self_service liberam só a própria linha além do estabelecimento", () => {
    expect(SQL).toMatch(/users_tenant_isolation ON public\.users AS RESTRICTIVE FOR ALL\s+USING \(tenant_id = tenant_atual_id\(\) OR auth_id = auth\.uid\(\) OR is_super_admin\(\)\)\s+WITH CHECK \(tenant_id = tenant_atual_id\(\) OR is_super_admin\(\)\)/);
    expect(SQL).toMatch(/cadastros_self_service_tenant_isolation ON public\.cadastros_self_service AS RESTRICTIVE FOR ALL\s+USING \(tenant_id = tenant_atual_id\(\) OR auth_id = auth\.uid\(\) OR is_super_admin\(\)\)/);
  });

  it("a trava é sempre RESTRICTIVE, nunca uma policy que abre acesso", () => {
    const criadas = [...SQL.matchAll(/CREATE POLICY[\s\S]*?;/g)].map((m) => m[0]);
    expect(criadas.length).toBe(3);
    for (const c of criadas) expect(c).toMatch(/AS RESTRICTIVE/);
    expect(SQL).not.toMatch(/AS PERMISSIVE/);
  });
});
