import { describe, it, expect, vi } from "vitest";
import { creditarPagamento } from "../../../../supabase/functions/_shared/creditoRecarga.ts";

function bancoFalso({ cobranca = null } = {}) {
  const rpc = vi.fn(async () => ({ data: true, error: null }));
  const consulta = (dado) => {
    const q = { select: () => q, eq: () => q, update: () => q, maybeSingle: async () => ({ data: dado }) };
    return q;
  };
  return { rpc, from: vi.fn(() => consulta(cobranca)) };
}
const provedor = (pagamento) => ({ nome: "asaas", detalharPagamento: vi.fn(async () => pagamento) });

describe("creditarPagamento", () => {
  it("pagamento estornado no gateway tira os dias", async () => {
    const admin = bancoFalso();
    await creditarPagamento(admin, provedor({ id: "pay_1", situacao: "cancelada", valor: 89.9, referencia: "recarga:x", assinaturaId: null }), "pay_1");
    expect(admin.rpc).toHaveBeenCalledWith("estornar_credito_assinatura", expect.objectContaining({ p_provedor: "asaas", p_pagamento_id: "pay_1" }));
    expect(admin.rpc).not.toHaveBeenCalledWith("creditar_assinatura", expect.anything());
  });

  it("pagamento confirmado de uma recarga dá os meses", async () => {
    const id = "1b4e28ba-2fa1-11d2-883f-0016d3cca427";
    const admin = bancoFalso({ cobranca: { id, tenant_id: "t1", meses: 3, forma: "pix", recorrente: false, valor: 242.73 } });
    const r = await creditarPagamento(admin, provedor({ id: "pay_2", situacao: "paga", valor: 242.73, referencia: `recarga:${id}`, assinaturaId: null }), "pay_2");
    expect(admin.rpc).toHaveBeenCalledWith("creditar_assinatura", expect.objectContaining({ p_tenant_id: "t1", p_meses: 3, p_pagamento_id: "pay_2" }));
    expect(r).toEqual({ creditado: true, tenantId: "t1" });
  });

  it("pagamento pendente não mexe em nada", async () => {
    const admin = bancoFalso();
    await creditarPagamento(admin, provedor({ id: "pay_3", situacao: "pendente", valor: 89.9, referencia: null, assinaturaId: null }), "pay_3");
    expect(admin.rpc).not.toHaveBeenCalled();
  });
});
