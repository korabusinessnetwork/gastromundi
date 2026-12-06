import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

/**
 * Guarda da migration do tempo real por Broadcast (20261231). Não há Postgres
 * no CI: o que se garante é o texto do SQL, como nos outros *SqlGuard.
 *
 * Protege o isolamento: a mudança vai só para o canal do próprio
 * estabelecimento; só lê quem tem esse estabelecimento no token; ninguém
 * escreve nesses canais pelo navegador; e as seis tabelas que a tela ouve têm
 * o gatilho.
 */
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20261231_tempo_real_broadcast.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

const TABELAS_AO_VIVO = ["mesas", "pending", "delivery_pedidos", "sales", "estoque", "jarvas_insights"];

describe("migration do tempo real por Broadcast", () => {
  it("publica no canal do estabelecimento da linha, com evento tabela.operação", () => {
    expect(SQL).toMatch(/v_tenant uuid := COALESCE\(NEW\.tenant_id, OLD\.tenant_id\)/);
    expect(SQL).toMatch(/'gm:' \|\| v_tenant::text/);
    expect(SQL).toMatch(/TG_TABLE_NAME \|\| '\.' \|\| TG_OP/);
  });

  it("toda tabela que a tela ouve tem o gatilho de inserir, mudar e excluir", () => {
    for (const t of TABELAS_AO_VIVO) {
      expect(SQL).toMatch(new RegExp(`CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public\\.${t}\\b`));
    }
  });

  it("só lê o canal quem tem o mesmo estabelecimento no token, e só Broadcast", () => {
    expect(SQL).toMatch(/ON realtime\.messages\s+FOR SELECT TO authenticated/);
    expect(SQL).toMatch(/realtime\.messages\.extension = 'broadcast'/);
    expect(SQL).toMatch(/\(SELECT realtime\.topic\(\)\) = 'gm:' \|\| \(SELECT public\.tenant_atual_id\(\)\)::text\s/);
  });

  it("vendas e delivery só no canal de caixa, lido por caixa, gerente e admin (a RLS delas)", () => {
    expect(SQL).toMatch(/IF TG_TABLE_NAME IN \('sales', 'delivery_pedidos'\) THEN\s+v_nivel := ':caixa';/);
    expect(SQL).toMatch(/::text \|\| ':caixa'\s+AND \(auth\.jwt\(\) -> 'app_metadata' ->> 'gastro_role'\) IN \('caixa', 'gerente', 'admin'\)/);
  });

  it("insight estratégico, antes ou depois da mudança, só no canal de gestão (gerente e admin)", () => {
    expect(SQL).toMatch(/COALESCE\(NEW\.visibilidade, ''\) = 'estrategico' OR COALESCE\(OLD\.visibilidade, ''\) = 'estrategico'/);
    expect(SQL).toMatch(/::text \|\| ':gestao'\s+AND \(auth\.jwt\(\) -> 'app_metadata' ->> 'gastro_role'\) IN \('gerente', 'admin'\)/);
  });

  it("ninguém escreve nos canais pelo navegador: não há policy de INSERT", () => {
    expect(SQL).not.toMatch(/FOR INSERT/);
    expect(SQL).not.toMatch(/FOR ALL/);
  });

  it("a função do gatilho não é chamável por ninguém e tem search_path vazio", () => {
    expect(SQL).toMatch(/SECURITY DEFINER\s+SET search_path = ''/);
    expect(SQL).toMatch(/REVOKE EXECUTE ON FUNCTION public\.gm_transmitir_mudanca\(\) FROM PUBLIC, anon, authenticated;/);
  });
});
