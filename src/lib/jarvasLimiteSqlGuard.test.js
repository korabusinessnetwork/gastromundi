import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

/**
 * Guarda da migration do limite diário do Jarvas (20261230). Não há Postgres
 * no CI: o que se garante é o texto do SQL, como nos outros *SqlGuard.
 *
 * Protege: o estabelecimento sai do token (ninguém gasta a cota de outro); a
 * tabela de uso não tem policy (só a função mexe); contar e conferir é uma
 * instrução só (duas perguntas juntas não furam o limite); anônimo não chama.
 */
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20261230_jarvas_limite_diario.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe("migration do limite diário do Jarvas", () => {
  it("o estabelecimento vem do token, e a função não recebe parâmetro", () => {
    expect(SQL).toMatch(/v_tenant uuid := public\.tenant_atual_id\(\)/);
    expect(SQL).toMatch(/FUNCTION public\.jarvas_consumir_pergunta\(\)\s+RETURNS jsonb/);
  });

  it("tabela de uso com RLS e sem policy nenhuma", () => {
    expect(SQL).toMatch(/ALTER TABLE public\.jarvas_uso_diario ENABLE ROW LEVEL SECURITY;/);
    expect(SQL).not.toMatch(/CREATE POLICY/);
  });

  it("conta e confere o limite na mesma instrução", () => {
    expect(SQL).toMatch(/ON CONFLICT \(tenant_id, dia\) DO UPDATE\s+SET perguntas = u\.perguntas \+ 1\s+WHERE u\.perguntas < v_limite/);
  });

  it("função com search_path fixo, fora do alcance de anônimo", () => {
    expect(SQL).toMatch(/SECURITY DEFINER\s+SET search_path TO 'public'/);
    expect(SQL).toMatch(/REVOKE EXECUTE ON FUNCTION public\.jarvas_consumir_pergunta\(\) FROM PUBLIC, anon;/);
  });
});
