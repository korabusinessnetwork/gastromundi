import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// Rodada 0.3 da revisão de 2026-12: venda inteira ou nada, e tempo real na
// tabela onde a venda é gravada de verdade.
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20270107_venda_atomica.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe("Venda atômica (rodada 0.3)", () => {
  it("roda com o login de quem chama, para a RLS de sempre decidir", () => {
    const cabecalho = SQL.slice(SQL.indexOf("FUNCTION public.registrar_venda_completa"), SQL.indexOf("AS $"));
    expect(cabecalho).toMatch(/SECURITY INVOKER/);
    expect(cabecalho).not.toMatch(/SECURITY DEFINER/);
  });

  it("não aceita estabelecimento do corpo e amarra itens e pagamentos ao cabeçalho", () => {
    const corpo = SQL.slice(SQL.indexOf("FUNCTION public.registrar_venda_completa"), SQL.indexOf("RETURN 'gravada'"));
    expect(corpo).not.toMatch(/tenant_id/);
    expect(corpo).toMatch(/INSERT INTO public\.venda_itens[\s\S]{0,200}SELECT v_id,/);
    expect(corpo).toMatch(/INSERT INTO public\.venda_pagamentos[\s\S]{0,120}SELECT v_id,/);
  });

  it("venda repetida devolve ja_existia em vez de erro", () => {
    expect(SQL).toMatch(/EXCEPTION WHEN unique_violation THEN\s+[\s\S]{0,120}RETURN 'ja_existia'/);
  });

  it("fechada para anon", () => {
    expect(SQL).toMatch(/REVOKE EXECUTE ON FUNCTION public\.registrar_venda_completa\(jsonb, jsonb, jsonb\) FROM PUBLIC, anon/);
  });

  it("vendas entra no tempo real, no canal de caixa", () => {
    expect(SQL).toMatch(/IF TG_TABLE_NAME IN \('sales', 'vendas', 'delivery_pedidos'\) THEN\s+v_nivel := ':caixa';/);
    expect(SQL).toMatch(/CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public\.vendas/);
    expect(SQL).toMatch(/ALTER PUBLICATION supabase_realtime ADD TABLE public\.vendas/);
  });
});
