// @vitest-environment jsdom
//
// Rodada 300, ajuste 1: a via reimpressa do pedido que foi agendado leva a hora
// marcada no nome da comanda, igual à que saiu sozinha.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";

const enviarViaProducao = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock("@/features/impressao/regras/despacho", () => ({ enviarViaProducao }));
vi.mock("@/features/delivery/dados/deliveryPedidos", () => ({
  carregarItensPedido: vi.fn(async () => ({ data: [{ id: "i1", produto_id: 7, nome: "Marmita", qtd: 1 }], error: null })),
  obsDaVia: () => [],
}));

import BotaoReimprimirPedido from "./BotaoReimprimirPedido";

const PEDIDO = { id: "p1", numero: "270421-001", cliente_nome: "Ana", tipo_entrega: "entrega" };
async function reimprimir(pedido) {
  render(<BotaoReimprimirPedido pedido={pedido} />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Reimprimir" })); });
  return enviarViaProducao.mock.calls.at(-1)[0].comanda;
}

beforeEach(() => enviarViaProducao.mockClear());

describe("reimprimir a via do pedido", () => {
  it("o que foi agendado diz para que hora é", async () => {
    expect(await reimprimir({ ...PEDIDO, agendado_para: "2027-04-21T15:30:00Z" })).toBe("Delivery 270421-001, para 12:30");
  });

  it("o pedido de sempre continua como era", async () => {
    expect(await reimprimir({ ...PEDIDO, tipo_entrega: "retirada", agendado_para: null })).toBe("Retirada 270421-001");
  });
});
