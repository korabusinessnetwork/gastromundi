import { describe, it, expect } from "vitest";
import { resumirRecebimentos, montarPendencias } from "./dashboard";

const HOJE = new Date("2026-12-05T15:00:00-03:00");

describe("resumirRecebimentos", () => {
  it("soma em centavos o recebido no mês, no mês passado e no ano, sem contar estorno", () => {
    const r = resumirRecebimentos([
      { tenant_id: "a", valor: 89.9, confirmado_em: "2026-12-02T13:00:00Z", estornado_em: null },
      { tenant_id: "b", valor: 89.9, confirmado_em: "2026-12-04T13:00:00Z", estornado_em: null },
      { tenant_id: "a", valor: 89.9, confirmado_em: "2026-11-02T13:00:00Z", estornado_em: null },
      { tenant_id: "b", valor: 50, confirmado_em: "2026-11-10T13:00:00Z", estornado_em: "2026-11-11T13:00:00Z" },
      { tenant_id: "a", valor: 100, confirmado_em: "2025-12-20T13:00:00Z", estornado_em: null },
    ], HOJE);
    expect(r.mesAtualCentavos).toBe(17980);
    expect(r.mesPassadoCentavos).toBe(8990);
    expect(r.anoCentavos).toBe(26970);
  });

  it("usa o fuso de São Paulo: pagamento da noite de 30/11 no Brasil conta em novembro", () => {
    const r = resumirRecebimentos([
      { valor: 10, confirmado_em: "2026-12-01T02:00:00Z", estornado_em: null },
    ], HOJE);
    expect(r.mesAtualCentavos).toBe(0);
    expect(r.mesPassadoCentavos).toBe(1000);
  });

  it("devolve os últimos seis meses em ordem, com zero onde não entrou nada", () => {
    const r = resumirRecebimentos([
      { valor: 89.9, confirmado_em: "2026-12-02T13:00:00Z", estornado_em: null },
      { valor: 20, confirmado_em: "2026-09-15T13:00:00Z", estornado_em: null },
    ], HOJE);
    expect(r.porMes.map((m) => m.mes)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(r.porMes.map((m) => m.rotulo)).toEqual(["jul", "ago", "set", "out", "nov", "dez"]);
    expect(r.porMes.map((m) => m.centavos)).toEqual([0, 0, 2000, 0, 0, 8990]);
  });

  it("aguenta lista vazia, nula e valor inválido", () => {
    expect(resumirRecebimentos(null, HOJE).mesAtualCentavos).toBe(0);
    const r = resumirRecebimentos([{ valor: "abc", confirmado_em: "2026-12-02T13:00:00Z" }, { valor: 5, confirmado_em: null }], HOJE);
    expect(r.mesAtualCentavos).toBe(0);
    expect(r.porMes).toHaveLength(6);
  });
});

describe("montarPendencias", () => {
  it("lista só o que tem quantidade, na ordem de urgência, cada um com a aba que resolve", () => {
    const p = montarPendencias({ cobranca: 2, semVender: 0, parados: 1, pedidosDeConta: 3, feedbacks: 1 });
    expect(p.map((i) => i.aba)).toEqual(["planos", "saude", "solicitacoes", "feedbacks"]);
    expect(p[0].texto).toBe("2 estabelecimentos com pagamento atrasado, bloqueado ou sem assinatura");
    expect(p[1].texto).toBe("1 estabelecimento com nota fiscal ou impressão parada");
    expect(p[2].texto).toBe("3 pedidos de conta esperando resposta");
    expect(p[3].texto).toBe("1 feedback esperando sua aprovação");
  });

  it("sem nada pendente devolve lista vazia; número inválido não entra", () => {
    expect(montarPendencias({})).toEqual([]);
    expect(montarPendencias({ cobranca: NaN, semVender: -1 })).toEqual([]);
  });
});
