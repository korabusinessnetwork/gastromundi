import { describe, it, expect } from "vitest";
import { planejarRecarga, decidirCredito, idDaRecarga } from "../../../../supabase/functions/_shared/assinaturaRecarga.ts";

const pago = (extra = {}) => ({ id: "pay_1", situacao: "paga", valor: 89.9, referencia: null, assinaturaId: null, billingType: "PIX", ...extra });

describe("planejarRecarga", () => {
  it("1 mês no cartão é a assinatura recorrente", () => {
    const r = planejarRecarga({ meses: 1, forma: "cartao" }, 89.9);
    expect(r.ok).toBe(true);
    expect(r.plano).toMatchObject({ recorrente: true, valorCentavos: 8990 });
  });

  it("1 mês no Pix é avulso, sem renovar sozinho", () => {
    expect(planejarRecarga({ meses: 1, forma: "pix" }, 89.9).plano.recorrente).toBe(false);
  });

  it("1 ano no Pix tem 40% de desconto e diz isso na descrição", () => {
    const r = planejarRecarga({ meses: 12, forma: "pix" }, 89.9);
    expect(r.plano).toMatchObject({ recorrente: false, valorCentavos: 64728 });
    expect(r.plano.descricao).toContain("1 ano de uso com 40% de desconto");
  });

  it("6 meses no débito também tem desconto, avulso", () => {
    expect(planejarRecarga({ meses: 6, forma: "debito" }, 89.9).plano).toMatchObject({ recorrente: false, valorCentavos: 43152 });
  });

  it("recusa período e forma que não existem", () => {
    expect(planejarRecarga({ meses: 2, forma: "pix" })).toMatchObject({ ok: false, campo: "meses" });
    expect(planejarRecarga({ meses: 3, forma: "boleto" })).toMatchObject({ ok: false, campo: "forma" });
  });
});

describe("decidirCredito", () => {
  const cobranca = { id: "abc", tenant_id: "t1", meses: 6, forma: "pix", recorrente: false, valor: "431.52" };

  it("recarga paga dá os meses do pedido ao estabelecimento dela", () => {
    expect(decidirCredito(pago({ referencia: "recarga:abc", valor: 431.52 }), { cobranca }))
      .toEqual({ tenantId: "t1", meses: 6, valor: 431.52, metodo: "online:pix" });
  });

  it("assinatura recorrente dá um mês por pagamento", () => {
    const rec = { ...cobranca, meses: 1, forma: "cartao", recorrente: true, valor: 89.9 };
    expect(decidirCredito(pago({ referencia: "recarga:abc" }), { cobranca: rec }).meses).toBe(1);
  });

  it("pagamento não confirmado não dá nada", () => {
    expect(decidirCredito(pago({ situacao: "pendente", referencia: "recarga:abc" }), { cobranca })).toBeNull();
  });

  it("referência de outra recarga não credita esta", () => {
    expect(decidirCredito(pago({ referencia: "recarga:outra" }), { cobranca })).toBeNull();
  });

  it("mensalidade do cadastro pelo site: um mês por pagamento, menos o primeiro", () => {
    const cadastro = { id: "cad1", tenant_id: "t2", situacao: "pronto", cobranca_id: "pay_0" };
    expect(decidirCredito(pago({ id: "pay_0", referencia: "cad1" }), { cadastro })).toBeNull();
    expect(decidirCredito(pago({ id: "pay_2", referencia: "cad1" }), { cadastro }))
      .toEqual({ tenantId: "t2", meses: 1, valor: 89.9, metodo: "online:assinatura" });
  });

  it("cadastro que ainda não virou estabelecimento não recebe crédito", () => {
    const cadastro = { id: "cad1", tenant_id: null, situacao: "pago", cobranca_id: "pay_0" };
    expect(decidirCredito(pago({ id: "pay_2", referencia: "cad1" }), { cadastro })).toBeNull();
  });

  it("idDaRecarga só aceita a nossa referência", () => {
    expect(idDaRecarga("recarga:abc")).toBe("abc");
    expect(idDaRecarga("recarga:")).toBeNull();
    expect(idDaRecarga("cad1")).toBeNull();
    expect(idDaRecarga(null)).toBeNull();
  });
});
