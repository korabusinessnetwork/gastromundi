import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// Onda 6 (3.5 do plano do que faltou): o banco montado do repositório tinha
// precisão livre onde a produção tem quatro casas. A 20270123 escreve o tipo
// final e só mexe na coluna diferente, para não fazer nada em produção.
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20270123_tipos_iguais_a_producao.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe("Tipos iguais aos da produção (20270123)", () => {
  it("o fator de consumo fica com 4 casas e as alíquotas com 4", () => {
    expect(SQL).toMatch(/'products' THEN 'numeric\(10,4\)' ELSE 'numeric\(7,4\)'/);
    expect(SQL).toMatch(/column_name = 'fator_consumo_estoque'/);
    expect(SQL).toMatch(/column_name LIKE 'aliquota%' OR c\.column_name = 'reducao_base_icms'/);
  });

  it("só altera a coluna que estiver diferente do tipo final", () => {
    expect(SQL).toMatch(/numeric_precision IS DISTINCT FROM 10 OR c\.numeric_scale IS DISTINCT FROM 4/);
    expect(SQL).toMatch(/numeric_precision IS DISTINCT FROM 7 OR c\.numeric_scale IS DISTINCT FROM 4/);
  });
});
