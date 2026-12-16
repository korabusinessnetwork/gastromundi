import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// Onda 6 (3.3 do plano do que faltou): 16 vendas antigas não chegaram à tabela
// nova. A 20270125 refaz a cópia da 20260708 com o estabelecimento de cada
// venda, que hoje é obrigatório. Cenário completo em
// scripts/cenarios-banco/70-vendas-antigas.sql.
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20270125_vendas_antigas_que_faltaram.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe("Vendas antigas que faltaram (20270125)", () => {
  it("vendas, itens e pagamentos levam o estabelecimento da venda antiga", () => {
    expect(SQL).toMatch(/INSERT INTO public\.vendas \([^)]*tenant_id\)[\s\S]{0,600}s\.tenant_id\s+FROM public\.sales s/);
    expect(SQL).toMatch(/INSERT INTO public\.venda_itens \([^)]*tenant_id\)/);
    expect(SQL).toMatch(/INSERT INTO public\.venda_pagamentos \(venda_id, metodo, valor, tenant_id\)/);
  });

  it("não duplica: venda existente é pulada, item e pagamento só em venda sem nenhum", () => {
    expect(SQL).toMatch(/ON CONFLICT \(id\) DO NOTHING/);
    expect(SQL).toMatch(/NOT EXISTS \(SELECT 1 FROM public\.venda_itens vi WHERE vi\.venda_id = s\.id\)/);
    expect(SQL).toMatch(/NOT EXISTS \(SELECT 1 FROM public\.venda_pagamentos vp WHERE vp\.venda_id = s\.id\)/);
  });

  it("produto só é ligado quando é do mesmo estabelecimento", () => {
    expect(SQL).toMatch(/p\.id = \(item->>'id'\)::bigint AND p\.tenant_id = s\.tenant_id/);
  });
});
