import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// Rodada 1.2 da revisão de 2026-12: venda fechada só muda no cancelamento,
// avaliação só a gerência resolve ou apaga, e a avaliação pública tem limite.
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20270109_seguranca_fina.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe("Segurança fina (rodada 1.2)", () => {
  it("venda fechada só muda nos campos de cancelamento, e cancelada não volta", () => {
    expect(SQL).toMatch(/to_jsonb\(NEW\) - ARRAY\['cancelada', 'motivo_cancelamento', 'cancelada_por', 'cancelada_em'\]/);
    expect(SQL).toMatch(/OLD\.cancelada IS TRUE AND NEW\.cancelada IS NOT TRUE/);
    expect(SQL).toMatch(/CREATE TRIGGER venda_so_cancelamento BEFORE UPDATE ON public\.vendas/);
  });

  it("itens, pagamentos e fechamentos não aceitam alteração", () => {
    expect(SQL).toMatch(/ARRAY\['venda_itens', 'venda_pagamentos', 'fechamentos'\]/);
    expect(SQL).toMatch(/AS RESTRICTIVE FOR UPDATE USING \(false\)/);
  });

  it("resolver e apagar avaliação é da gerência", () => {
    expect(SQL).toMatch(/DROP POLICY IF EXISTS "feedbacks_equipe"/);
    expect(SQL).toMatch(/"feedbacks_resolver_gerencia"[\s\S]{0,80}FOR UPDATE[\s\S]{0,120}IN \('gerente', 'admin'\)/);
    expect(SQL).toMatch(/"feedbacks_apagar_gerencia"[\s\S]{0,80}FOR DELETE[\s\S]{0,120}IN \('gerente', 'admin'\)/);
  });

  it("avaliação pública: uma por pedido e até 30 por hora", () => {
    expect(SQL).toMatch(/pedido_id = v_pedido/);
    expect(SQL).toMatch(/interval '1 hour'\) >= 30/);
  });
});

// S-10 da revisão: qualquer erro na contagem liberava a leitura por IA sem
// teto, e cada leitura é cota paga do Gemini.
describe("Leitura de cardápio por IA com teto que não fura", () => {
  const FUNCAO = readFileSync(join(__dirname, "../../supabase/functions/ler-cardapio-ia/index.ts"), "utf8");

  it("erro na contagem recusa a leitura em vez de seguir sem teto", () => {
    expect(FUNCAO).not.toMatch(/seguindo sem teto/);
    expect(FUNCAO).toMatch(/if \(usoErr\) \{[\s\S]{0,300}return json\([\s\S]{0,200}503\)/);
  });
});
