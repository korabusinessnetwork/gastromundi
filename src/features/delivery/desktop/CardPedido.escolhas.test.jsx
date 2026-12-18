// @vitest-environment jsdom
// Revisão do delivery de 2026-12-18, item 8, no computador: o Ver itens e a
// reimpressão da via perdiam sabores, borda e adicionais escolhidos.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";

const { carregar, enviarViaProducao } = vi.hoisted(() => ({
  carregar: vi.fn(),
  enviarViaProducao: vi.fn(async () => ({ error: null })),
}));
vi.mock("@/features/delivery/dados/deliveryPedidos", async (original) => ({
  ...(await original()),
  carregarItensPedido: carregar,
}));
vi.mock("@/features/impressao/regras/despacho", () => ({ enviarViaProducao }));

import CardPedido from "./CardPedido";

const UUID = "9b2f6a3e-1c4d-4e8f-a1b2-3c4d5e6f7a8b";
const PEDIDO = { id: "p1", numero: 12, status: "recebido", total: 30, created_at: new Date().toISOString(), cliente_nome: "Ana" };
const ITENS = [
  { id: 1, produto_id: 7, combo_id: null, qtd: 1, nome: "Pizza grande", complementos: [UUID, "cat:42"], escolhas_texto: "Meia Calabresa, Meia Portuguesa, Borda: Cheddar", obs: "bem assada" },
  { id: 2, produto_id: 8, combo_id: null, qtd: 2, nome: "Coca lata", complementos: [UUID], escolhas_texto: null, obs: null },
];

beforeEach(() => {
  carregar.mockReset();
  enviarViaProducao.mockClear();
  carregar.mockResolvedValue({ data: ITENS, error: null });
});

describe("CardPedido, escolhas do cliente", () => {
  it("Ver itens mostra as escolhas pelo nome e nunca o código cru", async () => {
    render(<CardPedido pedido={PEDIDO} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ver itens" })); });

    expect(screen.getByText("Meia Calabresa, Meia Portuguesa, Borda: Cheddar")).toBeInTheDocument();
    expect(screen.getByText(/2× Coca lata/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(UUID);
    expect(document.body.textContent).not.toContain("cat:42");
  });

  it("a reimpressão sai com as escolhas, na mesma linha de observação da via automática", async () => {
    render(<CardPedido pedido={PEDIDO} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Reimprimir/ })); });

    expect(enviarViaProducao).toHaveBeenCalledTimes(1);
    const { items } = enviarViaProducao.mock.calls[0][0];
    expect(items).toEqual([
      { id: 7, name: "Pizza grande", qty: 1, obs: ["Meia Calabresa, Meia Portuguesa, Borda: Cheddar · bem assada"] },
      { id: 8, name: "Coca lata", qty: 2, obs: [] },
    ]);
  });

  it("destacado pelo aviso de pedido novo: rola até o cartão e marca", () => {
    const rolar = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = rolar;
    try {
      const { container } = render(<CardPedido pedido={PEDIDO} destacado />);
      expect(rolar).toHaveBeenCalled();
      expect(container.querySelector(".delivery-view__pedido--destacado")).not.toBeNull();
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });
});
