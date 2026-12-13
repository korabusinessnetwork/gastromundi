import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

/**
 * Guarda da migration 20270120: a pergunta do dia volta quando a IA falha.
 * O risco é alguém chamar a devolução direto e ganhar perguntas infinitas;
 * por isso ela só pode ser chamada pelo servidor (service_role).
 */
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20270120_jarvas_devolver_pergunta.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe("migration da devolução da pergunta do Jarvas", () => {
  it("o consumo continua tirando o estabelecimento do token e contando numa instrução só", () => {
    expect(SQL).toMatch(/v_tenant uuid := public\.tenant_atual_id\(\)/);
    expect(SQL).toMatch(/FUNCTION public\.jarvas_consumir_pergunta\(\)\s+RETURNS jsonb/);
    expect(SQL).toMatch(/ON CONFLICT \(tenant_id, dia\) DO UPDATE\s+SET perguntas = u\.perguntas \+ 1\s+WHERE u\.perguntas < v_limite/);
  });

  it("o consumo devolve estabelecimento e dia para o servidor estornar", () => {
    expect(SQL).toMatch(/'tenant_id', v_tenant/);
    expect(SQL).toMatch(/'dia', v_dia/);
  });

  it("a devolução nunca deixa a contagem negativa", () => {
    expect(SQL).toMatch(/SET perguntas = perguntas - 1/);
    expect(SQL).toMatch(/AND perguntas > 0/);
  });

  it("só o servidor chama a devolução", () => {
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.jarvas_devolver_pergunta\(uuid, date\) FROM PUBLIC, anon, authenticated;/);
    expect(SQL).toMatch(/GRANT EXECUTE ON FUNCTION public\.jarvas_devolver_pergunta\(uuid, date\) TO service_role;/);
    expect(SQL).not.toMatch(/jarvas_devolver_pergunta\([^)]*\) TO [^;]*authenticated/);
  });

  it("o consumo segue fechado para anônimo", () => {
    expect(SQL).toMatch(/REVOKE EXECUTE ON FUNCTION public\.jarvas_consumir_pergunta\(\) FROM PUBLIC, anon;/);
  });
});
