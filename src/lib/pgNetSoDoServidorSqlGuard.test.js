import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// Revisão de segurança de 2026-12-16 (modo guia da security-audit): ligar o
// pg_net trouxe acesso de anon e authenticated às funções e tabelas dele. A
// 20270128 tira; cenário em scripts/cenarios-banco/80-vigia-avisa-sentry.sql.
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20270128_pg_net_so_do_servidor.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe("pg_net só para o servidor (20270128)", () => {
  it("tira funções, tabelas, sequências e o esquema de anon, authenticated e PUBLIC", () => {
    expect(SQL).toMatch(/REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA net FROM PUBLIC, anon, authenticated;/);
    expect(SQL).toMatch(/REVOKE ALL ON ALL TABLES IN SCHEMA net FROM PUBLIC, anon, authenticated;/);
    expect(SQL).toMatch(/REVOKE ALL ON ALL SEQUENCES IN SCHEMA net FROM PUBLIC, anon, authenticated;/);
    expect(SQL).toMatch(/REVOKE USAGE ON SCHEMA net FROM PUBLIC, anon, authenticated;/);
  });

  it("não mexe no service_role nem dá acesso novo a ninguém", () => {
    expect(SQL).not.toMatch(/service_role/);
    expect(SQL).not.toMatch(/\bGRANT\b/);
  });
});
