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
    expect(planejarRecarga({ meses: 3, forma: "dinheiro" })).toMatchObject({ ok: false, campo: "forma" });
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

  // Rodada 1.1 da revisão (R-10): um pagamento menor que a cobrança (editada
  // no painel do gateway, parcial, com desconto aplicado lá) liberava o
  // período inteiro.
  it("recarga paga com valor menor que a cobrança não credita", () => {
    expect(decidirCredito(pago({ referencia: "recarga:abc", valor: 89.9 }), { cobranca })).toBeNull();
  });

  it("recarga paga com valor igual ou maior credita", () => {
    expect(decidirCredito(pago({ referencia: "recarga:abc", valor: 431.52 }), { cobranca })).not.toBeNull();
    expect(decidirCredito(pago({ referencia: "recarga:abc", valor: 500 }), { cobranca })).not.toBeNull();
  });

  it("recarga sem o valor pago informado pelo gateway não credita", () => {
    expect(decidirCredito(pago({ referencia: "recarga:abc", valor: 0 }), { cobranca })).toBeNull();
  });

  it("mensalidade do cadastro abaixo do preço do mês não credita", () => {
    const cadastro = { id: "cad1", tenant_id: "t2", situacao: "pronto", cobranca_id: "pay_0" };
    expect(decidirCredito(pago({ id: "pay_3", referencia: "cad1", valor: 10 }), { cadastro })).toBeNull();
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

// Pedido do dono (2026-12-12): boleto liberado na recarga, como no cadastro.
describe("boleto na recarga", () => {
  it("aceita boleto em qualquer período, sem renovação automática", () => {
    for (const meses of [1, 3, 6, 12]) {
      const r = planejarRecarga({ meses, forma: "boleto" }, 89.9);
      expect(r.ok).toBe(true);
      expect(r.plano).toMatchObject({ forma: "boleto", recorrente: false });
    }
  });
});
