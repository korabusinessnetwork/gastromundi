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
