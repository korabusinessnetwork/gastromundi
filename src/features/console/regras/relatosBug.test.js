import { describe, it, expect } from "vitest";
import { situacaoDoRelato, ordenarRelatos, contarEsperandoDono, podeDecidir } from "./relatosBug";

const r = (id, triagem, created_at, plano) => ({ id, triagem, created_at, plano });

describe("relatos de bug no Console", () => {
  it("relato sem triagem é novo; situação desconhecida também", () => {
    expect(situacaoDoRelato(r("1", null)).chave).toBe("novo");
    expect(situacaoDoRelato(r("1", "outra")).texto).toBe("Ainda não analisado");
  });

  it("o que espera o dono vem primeiro, o mais antigo antes; concluídos por último, o mais novo antes", () => {
    const lista = [
      r("c1", "corrigido", "2026-11-01T10:00:00Z"),
      r("c2", "nao_e_bug", "2026-11-05T10:00:00Z"),
      r("n", null, "2026-11-02T10:00:00Z"),
      r("e2", "aguardando_aprovacao", "2026-11-04T10:00:00Z"),
      r("e1", "precisa_dono", "2026-11-03T10:00:00Z"),
    ];
    expect(ordenarRelatos(lista).map((x) => x.id)).toEqual(["e1", "e2", "n", "c2", "c1"]);
    expect(contarEsperandoDono(lista)).toBe(2);
  });

  it("só decide quem está esperando aprovação e tem plano", () => {
    expect(podeDecidir(r("1", "aguardando_aprovacao", null, "Trocar a conta do troco."))).toBe(true);
    expect(podeDecidir(r("1", "aguardando_aprovacao", null, " "))).toBe(false);
    expect(podeDecidir(r("1", "aprovado", null, "x"))).toBe(false);
  });
});
