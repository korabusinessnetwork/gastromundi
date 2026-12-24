import { describe, it, expect } from "vitest";
import { fecharDelivery } from "./fechamentoDelivery";

// Rodada 291 (QA de 24/12/2026, g3): a venda do pedido entregue pode ser
// cancelada no caixa depois (cancelar_venda_fechada). O pedido continua
// entregue (DELIVERY.md, a entrega aconteceu), mas o Fechamento seguia
// somando aquela venda no Vendido, no Ticket médio, nas Taxas de entrega e
// nas formas de pagamento. Agora ela sai dessas contas e aparece à parte.

const pedido = (over = {}) => ({
  id: "p1", numero: "261224-001", status: "entregue", total: 50, taxa_entrega: 5,
  forma_pagamento: "dinheiro", created_at: "2026-12-24T19:00:00Z", ...over,
});

const A = pedido({ id: "a", numero: "261224-001", total: 50, taxa_entrega: 5, forma_pagamento: "dinheiro" });
const B = pedido({ id: "b", numero: "261224-002", total: 61, taxa_entrega: 6, forma_pagamento: "pix" });
const C = pedido({ id: "c", numero: "261224-003", total: 30, taxa_entrega: 4, forma_pagamento: "dinheiro" });

const CANCELADA_A = { delivery_pedido_id: "a", total: 50, motivo_cancelamento: "Cliente devolveu" };

describe("fecharDelivery com venda cancelada no caixa", () => {
  it("a venda cancelada sai do vendido, do ticket, das taxas e das formas de pagamento", () => {
    const r = fecharDelivery([A, B, C], [CANCELADA_A]);
    expect(r.vendido).toBe(91);
    expect(r.entregues).toBe(2);
    expect(r.ticket).toBe(45.5);
    expect(r.taxas).toBe(10);
    expect(r.porForma).toEqual([
      { forma: "dinheiro", pedidos: 1, total: 30 },
      { forma: "pix", pedidos: 1, total: 61 },
    ]);
  });

  it("o dinheiro em mãos também não conta a venda cancelada: ela não entra no fechamento do caixa", () => {
    expect(fecharDelivery([A, B, C], [CANCELADA_A]).dinheiroEmMaos).toBe(30);
  });

  it("e aparece à parte, com o número do pedido, o valor e o motivo", () => {
    const r = fecharDelivery([A, B, C], [CANCELADA_A]);
    expect(r.vendasCanceladas).toEqual([
      { pedidoId: "a", numero: "261224-001", total: 50, motivo: "Cliente devolveu" },
    ]);
    expect(r.valorVendasCanceladas).toBe(50);
  });

  it("venda cancelada de pedido fora do período não mexe em nada", () => {
    const r = fecharDelivery([B, C], [CANCELADA_A]);
    expect(r.vendido).toBe(91);
    expect(r.vendasCanceladas).toEqual([]);
  });

  it("o pedido continua entregue: não vira cancelado", () => {
    const r = fecharDelivery([A, B], [CANCELADA_A]);
    expect(r.cancelados).toBe(0);
  });

  it("sem a lista das vendas canceladas, a conta é a de antes", () => {
    const r = fecharDelivery([A, B, C]);
    expect(r.vendido).toBe(141);
    expect(r.vendasCanceladas).toEqual([]);
    expect(r.valorVendasCanceladas).toBe(0);
  });

  it("o valor mostrado é o da venda; sem ele, o do pedido", () => {
    const r = fecharDelivery([A], [{ delivery_pedido_id: "a", total: null }]);
    expect(r.vendasCanceladas[0].total).toBe(50);
  });
});
