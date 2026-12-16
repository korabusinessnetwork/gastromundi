import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// Comparação da produção com o repositório (2026-12-16): duas regras de
// acesso de migrations "rodar manualmente" nunca chegaram à produção. A
// 20270122 reaplica as duas sem mudança; este guarda confere que a cópia é
// fiel à origem, para a reaplicação não virar uma terceira versão.
const ler = (nome) => readFileSync(join(__dirname, "../../supabase/migrations", nome), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const SQL = ler("20270122_regras_que_nao_chegaram.sql");

const bloco = (sql, politica) => {
  const m = sql.match(new RegExp(`CREATE POLICY "${politica}"[\\s\\S]*?\\);\\n`));
  return m ? m[0].replace(/\s+/g, " ") : null;
};

describe("Regras que não chegaram à produção (20270122)", () => {
  it("a leitura da configuração fiscal é igual à de 20260922: caixa, gerente e admin", () => {
    const origem = bloco(ler("20260922_fiscal_config_leitura_por_papel.sql"), "fiscal_config_select");
    expect(origem).toBeTruthy();
    expect(bloco(SQL, "fiscal_config_select")).toBe(origem);
    expect(origem).toMatch(/IN \('caixa', 'gerente', 'admin'\)/);
  });

  it("o caixa grava o endereço da Ponte, igual a 20260920", () => {
    const origem = bloco(ler("20260920_rls_habilitada_tabelas_base.sql"), "config_write_caixa_sessao");
    expect(origem).toBeTruthy();
    expect(bloco(SQL, "config_write_caixa_sessao")).toBe(origem);
    expect(origem).toMatch(/'ponte_endereco'/);
  });
});
