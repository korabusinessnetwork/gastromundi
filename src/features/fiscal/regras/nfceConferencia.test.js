// S-03: a nota só sai se bater com a venda gravada no banco.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  totalDosItensFiscais,
  conferirNotaComVenda,
  notaSemValorAPagar,
  MENSAGEM_SEM_VALOR_A_PAGAR,
} from "./nfceConferencia";

describe("conferência da nota com a venda gravada", () => {
  const itens = [
    { vProd: 30, vDesc: 1.5, vOutro: 3 },
    { vProd: 9.99 },
  ];

  it("total dos itens é vProd − vDesc + vOutro, ao centavo", () => {
    expect(totalDosItensFiscais(itens)).toBe(41.49);
  });

  it("bate com a venda: segue", () => {
    expect(conferirNotaComVenda(itens, { total: 41.49, cancelada: false })).toEqual({ ok: true });
  });

  it("venda não gravada, cancelada ou com outro total: recusa com o motivo", () => {
    expect(conferirNotaComVenda(itens, null)).toMatchObject({ ok: false, motivo: "venda_nao_gravada" });
    expect(conferirNotaComVenda(itens, { total: 41.49, cancelada: true })).toMatchObject({ ok: false, motivo: "venda_cancelada" });
    expect(conferirNotaComVenda(itens, { total: 50, cancelada: false })).toMatchObject({ ok: false, motivo: "total_diferente" });
  });

  it("um centavo por item de arredondamento passa", () => {
    expect(conferirNotaComVenda(itens, { total: 41.51, cancelada: false })).toEqual({ ok: true });
    expect(conferirNotaComVenda(itens, { total: 41.52, cancelada: false })).toMatchObject({ ok: false });
  });
});


// C4 da varredura de 2026-12-17: venda de cortesia (desconto de 100%) ia para
// a emissão sem forma de pagamento. A função de borda reservava um número, a
// montagem do XML falhava e a fila pedia de novo a cada minuto, gastando um
// número por tentativa.
describe("nota sem valor a pagar", () => {
  it("sem pagamento, ou só com pagamento zerado, não há valor a pagar", () => {
    expect(notaSemValorAPagar([])).toBe(true);
    expect(notaSemValorAPagar(undefined)).toBe(true);
    expect(notaSemValorAPagar(null)).toBe(true);
    expect(notaSemValorAPagar([{ tPag: "01", vPag: 0 }])).toBe(true);
    expect(notaSemValorAPagar([{ tPag: "01", vPag: 0.004 }])).toBe(true);
  });

  it("um centavo pago já é valor a pagar", () => {
    expect(notaSemValorAPagar([{ tPag: "17", vPag: 0.01 }])).toBe(false);
    expect(notaSemValorAPagar([{ tPag: "01", vPag: 0 }, { tPag: "03", vPag: 12.5 }])).toBe(false);
  });

  it("a mensagem diz o motivo em português do balcão, sem travessão", () => {
    expect(MENSAGEM_SEM_VALOR_A_PAGAR).toMatch(/sem valor a pagar/i);
    expect(MENSAGEM_SEM_VALOR_A_PAGAR).not.toContain("—");
  });

  describe("a função emitir-nfce recusa antes de reservar número", () => {
    const src = readFileSync(join(__dirname, "../../../../supabase/functions/emitir-nfce/index.ts"), "utf8");

    it("usa a mesma regra do caixa, carregada do mesmo arquivo", () => {
      expect(src).toMatch(/import \{[^}]*\bnotaSemValorAPagar\b[^}]*\} from "\.\.\/\.\.\/\.\.\/src\/features\/fiscal\/regras\/nfceConferencia\.js";/);
      expect(src).toMatch(/import \{[^}]*\bMENSAGEM_SEM_VALOR_A_PAGAR\b[^}]*\} from "\.\.\/\.\.\/\.\.\/src\/features\/fiscal\/regras\/nfceConferencia\.js";/);
    });

    it("responde 422 com o motivo, antes da trava e antes de numerar", () => {
      expect(src).toMatch(
        /if \(notaSemValorAPagar\(venda\?\.pagamentos\)\) \{\s+return json\(\{ error: MENSAGEM_SEM_VALOR_A_PAGAR, motivo: "sem_valor_a_pagar" \}, 422\);/,
      );
      const recusa = src.indexOf("if (notaSemValorAPagar(venda?.pagamentos))");
      expect(recusa).toBeGreaterThan(-1);
      expect(recusa).toBeLessThan(src.indexOf('from("nfce_emissao_trava").insert'));
      expect(recusa).toBeLessThan(src.indexOf('rpc("proximo_numero_nfce"'));
    });
  });
});
