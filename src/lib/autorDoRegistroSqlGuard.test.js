import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// X-12 da revisão de 2026-12: o autor do registro de atividade vem do login,
// não do aparelho.
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20270113_autor_do_registro.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe("Autor do registro de atividade (X-12)", () => {
  it("troca o autor pelo usuário do login de quem grava pelo app", () => {
    expect(SQL).toMatch(/IF coalesce\(auth\.role\(\), ''\) <> 'authenticated' THEN\s+RETURN NEW;/);
    expect(SQL).toMatch(/WHERE u\.auth_id = auth\.uid\(\)/);
    expect(SQL).toMatch(/NEW\.operator_id := v_login;/);
  });

  it("roda antes de cada inserção e nunca recusa o registro", () => {
    expect(SQL).toMatch(/BEFORE INSERT ON public\.operator_logs\s+FOR EACH ROW/);
    expect(SQL).not.toMatch(/RAISE EXCEPTION/);
  });

  it("função com search_path fixo e fora do alcance do anônimo", () => {
    expect(SQL).toMatch(/SET search_path = public/);
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.operator_logs_autor_do_login\(\) FROM PUBLIC, anon;/);
  });
});
