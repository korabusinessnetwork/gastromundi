import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

/**
 * Guarda da migration de arquivamento do registro de ações (20270101). Não há
 * Postgres no CI: o que se garante é o texto do SQL.
 *
 * Protege: arquivar move, não apaga (DELETE e INSERT na mesma instrução); a
 * tabela de arquivo não abre para o navegador; só o servidor arquiva; e não dá
 * para esvaziar a tabela principal com um número de dias pequeno.
 */
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20270101_operator_logs_arquivo.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe("migration do arquivo de operator_logs", () => {
  it("índice da leitura da tela: estabelecimento e mais recente primeiro", () => {
    expect(SQL).toMatch(/ON public\.operator_logs \(tenant_id, created_at DESC\)/);
  });

  it("arquivar move a linha: o que sai de uma tabela entra na outra na mesma instrução", () => {
    expect(SQL).toMatch(/WITH saindo AS \(\s+DELETE FROM public\.operator_logs[\s\S]+RETURNING[\s\S]+\)\s+INSERT INTO public\.operator_logs_arquivo/);
  });

  it("arquivo sem policy, e a função só para o servidor", () => {
    expect(SQL).toMatch(/ALTER TABLE public\.operator_logs_arquivo ENABLE ROW LEVEL SECURITY;/);
    expect(SQL).not.toMatch(/CREATE POLICY/);
    expect(SQL).toMatch(/REVOKE EXECUTE ON FUNCTION public\.arquivar_operator_logs\(integer, integer\) FROM PUBLIC, anon, authenticated;/);
    expect(SQL).toMatch(/GRANT EXECUTE ON FUNCTION public\.arquivar_operator_logs\(integer, integer\) TO service_role;/);
  });

  it("recusa arquivar com menos de 30 dias", () => {
    expect(SQL).toMatch(/IF p_dias IS NULL OR p_dias < 30 THEN\s+RAISE EXCEPTION/);
  });
});
