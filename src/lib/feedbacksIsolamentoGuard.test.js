import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Guarda da 20261227: o relato da equipe só grava se o estabelecimento vier
// do login (valor padrão), e o isolamento não pode liberar quem entra sem
// estabelecimento.
const sql = readFileSync(join(__dirname, "../../supabase/migrations/20261227_feedbacks_tenant_padrao_e_isolamento.sql"), "utf8");
const ativo = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe("feedbacks, isolamento por estabelecimento", () => {
  it("tenant_id nasce do login, como nas outras tabelas", () => {
    expect(ativo).toMatch(/ALTER COLUMN tenant_id SET DEFAULT public\.tenant_atual_id\(\)/);
  });

  it("a trava não libera quem entra sem estabelecimento", () => {
    expect(ativo).toMatch(/AS RESTRICTIVE/);
    expect(ativo).not.toMatch(/IS NULL/i);
    expect(ativo).toMatch(/WITH CHECK \(tenant_id = public\.tenant_atual_id\(\)\)/);
  });
});
