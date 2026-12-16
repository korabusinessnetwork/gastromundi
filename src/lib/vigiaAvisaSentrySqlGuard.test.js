import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// Onda 6 (3.1 do plano do que faltou): o vigia do banco passa a avisar pelo
// Sentry quando acha divergência nova. Cenário completo em
// scripts/cenarios-banco/80-vigia-avisa-sentry.sql.
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20270126_vigia_avisa_sentry.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

const corpo = (f) => SQL.match(new RegExp(`FUNCTION public\\.${f}\\([^)]*\\)[\\s\\S]*?\\$\\$;`))[0];

describe("Vigia do banco avisa pelo Sentry (20270126)", () => {
  it("só divergência nova avisa", () => {
    expect(corpo("vigia_conferir")).toMatch(/GET DIAGNOSTICS v_novas = ROW_COUNT;[\s\S]*IF v_novas > 0 THEN[\s\S]*vigia_avisar_sentry/);
  });

  it("falha ao avisar não derruba a conferência", () => {
    expect(corpo("vigia_avisar_sentry")).toMatch(/EXCEPTION WHEN OTHERS THEN\s+RAISE WARNING/);
  });

  it("o DSN vem do Vault, nunca de coluna comum nem do código", () => {
    expect(corpo("vigia_avisar_sentry")).toMatch(/FROM vault\.decrypted_secrets WHERE name = \$1/);
    expect(SQL).not.toMatch(/https:\/\/[0-9a-f]+@/);
  });

  it("o evento leva só nomes de objetos, sem dado de estabelecimento", () => {
    const evento = corpo("vigia_evento_sentry");
    expect(evento).toMatch(/'extra', jsonb_build_object\('objetos', to_jsonb\(v_objetos\[1:50\]\)\)/);
    expect(evento).not.toMatch(/tenant|cliente|venda/i);
  });

  it("nada disso é chamável pela API nem roda com poder de dono", () => {
    expect(SQL).toMatch(/REVOKE EXECUTE ON FUNCTION public\.vigia_evento_sentry\(text, integer, text\[\]\), public\.vigia_avisar_sentry\(integer, text\[\]\), public\.vigia_conferir\(\)\s+FROM PUBLIC, anon, authenticated, service_role/);
    expect(SQL).not.toMatch(/SECURITY DEFINER/);
  });
});
