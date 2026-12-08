import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// Rodada 1.1 da revisão (S-05): dois cliques em "pagar" criavam duas cobranças.
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20270108_cobranca_pendente_unica.sql"), "utf8");

describe("Uma cobrança pendente por estabelecimento", () => {
  it("o índice único vale só para a pendente", () => {
    expect(SQL).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS assinatura_cobrancas_uma_pendente\s+ON public\.assinatura_cobrancas \(tenant_id\)\s+WHERE situacao = 'pendente'/);
  });
});
