// Rodada 300: o que a vitrine manda e o que ela entende de volta no pedido
// agendado. O código da recusa tem de ser o que a migration levanta.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { MIGRATIONS_DIR } from "@/test/migracoes";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { CODIGO_HORARIO_INDISPONIVEL, montarPayloadPedido, recusaDoHorario } from "./pedido";

const BASE = { cliente: { nome: "Ana" }, entrega: { tipo: "retirada" }, pagamento: { forma: "pix" }, itens: [] };

describe("o pedido com horário marcado", () => {
  it("manda só o dia e a hora, e nada quando o pedido é para agora", () => {
    const marcado = { dia: "2027-04-21", hora: "11:30", hoje: "2027-04-20", recusado: false };
    expect(montarPayloadPedido({ ...BASE, marcado }).agendar_para).toEqual({ dia: "2027-04-21", hora: "11:30" });
    // Sem a chave, o pedido de sempre chega igual a um banco sem a 20270420.
    expect(montarPayloadPedido(BASE)).not.toHaveProperty("agendar_para");
    expect(montarPayloadPedido({ ...BASE, marcado: null })).not.toHaveProperty("agendar_para");
  });

  it("reconhece a recusa do horário pelo código que o banco levanta", () => {
    const sql = readFileSync(join(MIGRATIONS_DIR, "20270420_agendar_pedido_do_delivery.sql"), "utf8");
    expect(sql).toMatch(new RegExp(`RAISE EXCEPTION 'Esse horário não está mais disponível\\.[^']*'\\s+USING ERRCODE = '${CODIGO_HORARIO_INDISPONIVEL}'`));
    expect(recusaDoHorario({ code: CODIGO_HORARIO_INDISPONIVEL })).toBe(true);
    expect(recusaDoHorario({ code: "P0001", message: "Esse horário não está mais disponível." })).toBe(false);
    expect(recusaDoHorario(null)).toBe(false);
  });
});
