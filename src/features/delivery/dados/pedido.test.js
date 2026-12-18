import { describe, it, expect, vi } from "vitest";

// A camada importa o client Supabase (que exige VITE_* no import). Aqui só
// entram as funções puras da recusa; o client é dublê para não exigir env.
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import {
  CODIGO_SEM_PEDIDOS_ONLINE,
  RECADO_SEM_PEDIDOS_ONLINE,
  mensagemDeErroDoPedido,
  montarPayloadPedido,
  recusaSemPedidosOnline,
} from "./pedido";

// C12 da varredura de 2026-12-17 (rodada 198). O estabelecimento com a
// mensalidade vencida além da carência, ou cancelado, continua com o cardápio
// no ar, mas o servidor recusa o pedido (20270201). A vitrine reconhece a
// recusa pelo código e mostra o mesmo recado do banco, que não fala de
// pagamento: quem lê é o cliente do estabelecimento, não o dono.
describe("recusa do estabelecimento que não está recebendo pedidos (C12)", () => {
  it("o recado é neutro, em português, e é o mesmo que o banco levanta", () => {
    expect(RECADO_SEM_PEDIDOS_ONLINE).toBe(
      "Este estabelecimento não está recebendo pedidos pelo cardápio online agora."
    );
    expect(RECADO_SEM_PEDIDOS_ONLINE).not.toMatch(/pag|assinatura|mensalidade|venc|bloque|plano/i);
  });

  it("o código é o que a 20270201 usa no RAISE", () => {
    expect(CODIGO_SEM_PEDIDOS_ONLINE).toBe("GMV01");
  });

  it("reconhece a recusa só pelo código, nunca pelo texto", () => {
    expect(recusaSemPedidosOnline({ code: "GMV01", message: RECADO_SEM_PEDIDOS_ONLINE })).toBe(true);
    expect(recusaSemPedidosOnline({ code: "GMV01" })).toBe(true);
    // O mesmo texto com outro código não é a recusa: a decisão não pode
    // depender de uma frase que alguém reescreve.
    expect(recusaSemPedidosOnline({ code: "P0001", message: RECADO_SEM_PEDIDOS_ONLINE })).toBe(false);
    expect(recusaSemPedidosOnline({ message: "TypeError: Failed to fetch" })).toBe(false);
    expect(recusaSemPedidosOnline(null)).toBe(false);
    expect(recusaSemPedidosOnline(undefined)).toBe(false);
  });

  it("a mensagem do envio recusado é o recado neutro, venha o texto que vier", () => {
    expect(mensagemDeErroDoPedido({ code: "GMV01", message: RECADO_SEM_PEDIDOS_ONLINE }))
      .toBe(RECADO_SEM_PEDIDOS_ONLINE);
    expect(mensagemDeErroDoPedido({ code: "GMV01" })).toBe(RECADO_SEM_PEDIDOS_ONLINE);
    expect(mensagemDeErroDoPedido({ code: "GMV01", message: "texto técnico qualquer" }))
      .toBe(RECADO_SEM_PEDIDOS_ONLINE);
  });

  it("as outras recusas continuam como eram", () => {
    expect(mensagemDeErroDoPedido({ code: "P0001", message: "Pedido sem itens." })).toBe("Pedido sem itens.");
    expect(mensagemDeErroDoPedido({ code: "42501", message: "new row violates row-level security policy" }))
      .toBe("Não foi possível enviar o pedido. Tente novamente.");
  });
});

// Rodada do delivery de 18/12/2026. Contratos C1 (cartao_tipo) e C3 (item de
// combo no mesmo formato de escolhas do produto), e a maquininha que só
// existe na entrega.

describe("payload do pedido, combo e cartão (rodada do delivery)", () => {
  const base = {
    cliente: { nome: "Ana", telefone: "11912345678" },
    entrega: { tipo: "entrega", cep: "90000000", bairro: "Centro", rua: "Rua X", numero: "10" },
    itens: [],
  };

  it("item de combo vai com combo_id e as escolhas no formato do produto (C3)", () => {
    const payload = montarPayloadPedido({
      ...base,
      pagamento: { forma: "pix" },
      itens: [
        {
          combo_id: "c1",
          produto_id: null,
          qtd: 2,
          complementosEscolhidos: [
            { id: "o-suco", qtd: 1, preco: 3, grupoId: "g", regra: "soma" },
            { id: "cat:12", qtd: 1, preco: 0, grupoId: "g2", regra: "soma" },
          ],
          obs: " sem gelo ",
        },
        {
          combo_id: "c2",
          produto_id: null,
          qtd: 1,
          complementosEscolhidos: [{ id: "o-coca", qtd: 2, preco: 0 }],
        },
      ],
    });

    expect(payload.itens).toEqual([
      { produto_id: null, combo_id: "c1", qtd: 2, complementos: ["o-suco", "cat:12"], obs: "sem gelo" },
      { produto_id: null, combo_id: "c2", qtd: 1, complementos: [{ id: "o-coca", qtd: 2 }], obs: null },
    ]);
  });

  it("cartão leva crédito ou débito (C1)", () => {
    const credito = montarPayloadPedido({ ...base, pagamento: { forma: "cartao", cartaoTipo: "credito" } });
    expect(credito.pagamento).toEqual({
      forma: "cartao",
      troco_para: null,
      levar_maquininha: false,
      cartao_tipo: "credito",
    });
    const debito = montarPayloadPedido({
      ...base,
      pagamento: { forma: "cartao", cartaoTipo: "debito", levarMaquininha: true },
    });
    expect(debito.pagamento.cartao_tipo).toBe("debito");
    expect(debito.pagamento.levar_maquininha).toBe(true);
  });

  it("valor fora dos dois vira null, e as outras formas nem levam o campo", () => {
    const estranho = montarPayloadPedido({ ...base, pagamento: { forma: "cartao", cartaoTipo: "voucher" } });
    expect(estranho.pagamento.cartao_tipo).toBeNull();
    const pix = montarPayloadPedido({ ...base, pagamento: { forma: "pix", cartaoTipo: "credito" } });
    expect(pix.pagamento).not.toHaveProperty("cartao_tipo");
  });

  it("na retirada a maquininha nunca vai, mesmo marcada antes", () => {
    const payload = montarPayloadPedido({
      ...base,
      entrega: { tipo: "retirada" },
      pagamento: { forma: "cartao", cartaoTipo: "debito", levarMaquininha: true },
    });
    expect(payload.pagamento.levar_maquininha).toBe(false);
    expect(payload.pagamento.cartao_tipo).toBe("debito");
  });
});
