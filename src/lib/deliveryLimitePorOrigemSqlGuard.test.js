import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// Onda 6 (3.6 do plano do que faltou, X-14): limite de pedidos por aparelho e
// por origem de rede na vitrine do delivery. Cenário completo em
// scripts/cenarios-banco/90-delivery-limite-por-origem.sql.
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20270127_limite_por_origem_no_delivery.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe("Limite por aparelho e por origem na vitrine (20270127)", () => {
  it("5 pedidos por aparelho e 10 por origem, em 10 minutos", () => {
    expect(SQL).toMatch(/dispositivo_id = NEW\.dispositivo_id[\s\S]{0,120}interval '10 minutes'[\s\S]{0,40}IF v_count >= 5 THEN/);
    expect(SQL).toMatch(/origem_hash = v_origem[\s\S]{0,120}interval '10 minutes'[\s\S]{0,40}IF v_count >= 10 THEN/);
  });

  it("LGPD: guarda a impressão com o estabelecimento, nunca o endereço, e apaga depois de uma hora", () => {
    expect(SQL).toMatch(/v_origem := md5\(NEW\.tenant_id::text \|\| '\|' \|\| v_origem\);/);
    expect(SQL).toMatch(/DELETE FROM public\.delivery_origens WHERE criado_em < now\(\) - interval '1 hour';/);
    expect(SQL).not.toMatch(/ADD COLUMN[^;]*\bip\b/i);
  });

  it("a tabela das impressões é só do servidor, com isolamento por estabelecimento", () => {
    expect(SQL).toMatch(/ALTER TABLE public\.delivery_origens ENABLE ROW LEVEL SECURITY/);
    expect(SQL).toMatch(/"delivery_origens_tenant_isolation"[\s\S]{0,80}AS RESTRICTIVE FOR ALL/);
    expect(SQL).toMatch(/REVOKE ALL ON public\.delivery_origens FROM PUBLIC, anon, authenticated, service_role/);
    expect(SQL).toMatch(/REVOKE EXECUTE ON FUNCTION public\.delivery_origem_da_requisicao\(\) FROM PUBLIC, anon, authenticated, service_role/);
  });

  it("a recusa fala a língua do cliente, sem travessão", () => {
    const recados = [...SQL.matchAll(/RAISE EXCEPTION '([^']+)'/g)].map((m) => m[1]);
    expect(recados).toContain("Muitos pedidos feitos daqui em pouco tempo. Aguarde alguns minutos e tente de novo, ou fale com o estabelecimento.");
    for (const r of recados) expect(r).not.toContain("—");
  });
});
