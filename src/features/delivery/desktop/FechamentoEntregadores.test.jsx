// @vitest-environment jsdom
//
// Ajuste 2 da integração da rodada 298, ponto 8 (feito no ajuste 3 da integração
// das rodadas 298 a 300): na aba Entregadores, "retirada" é o pedido que o cliente
// busca no balcão, e a nota do pagamento dizia que o valor saía do caixa "como uma
// retirada (sangria)". O manual já diz "O valor sai do caixa como uma sangria.", o
// nome que o movimento tem no caixa; a nota passa a dizer o mesmo, e o que o código
// faz depois: marca as corridas como pagas.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
const dados = vi.hoisted(() => ({ listarPedidosDelivery: vi.fn() }));
vi.mock("@/features/delivery/dados/deliveryPedidos", async (original) => ({
  ...(await original()),
  listarPedidosDelivery: dados.listarPedidosDelivery,
}));

import FechamentoEntregadores from "./FechamentoEntregadores";

const ENTREGADOR = { id: "e1", nome: "Rui" };

beforeEach(() => {
  vi.clearAllMocks();
  dados.listarPedidosDelivery.mockResolvedValue({
    data: [{
      id: "p1", status: "entregue", tipo_entrega: "entrega", entregador_id: "e1", valor_entregador: 8,
      entregador_pago_em: null, created_at: new Date().toISOString(),
    }],
    error: null,
  });
});

describe("FechamentoEntregadores, a nota do pagamento", () => {
  it("diz que o valor sai do caixa como uma sangria, sem chamar o dinheiro de retirada", async () => {
    render(
      <FechamentoEntregadores
        entregadores={[ENTREGADOR]} aviso={vi.fn()} isAdmin currentUser={{ username: "gil" }}
        caixaAberto dinheiroNaGaveta={100} registrarMovimentoCaixa={vi.fn()}
      />,
    );

    const nota = (await screen.findByText(/Paga-se apenas a corrida concluída/)).textContent.replace(/\s+/g, " ");
    expect(nota).toContain("Ao confirmar o pagamento, o valor sai do caixa como uma sangria e as corridas ficam marcadas como pagas.");
    expect(nota).not.toMatch(/retirada/i);
  });
});
