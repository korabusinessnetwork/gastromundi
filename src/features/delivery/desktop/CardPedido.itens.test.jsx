// @vitest-environment jsdom
// D-18: falha ao ler os itens do pedido aparece como erro, com "Tentar de
// novo", e não como "Sem itens detalhados".
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";

const carregar = vi.hoisted(() => vi.fn());
vi.mock("@/features/delivery/dados/deliveryPedidos", async (original) => ({
  ...(await original()),
  carregarItensPedido: carregar,
}));
vi.mock("@/features/delivery/desktop/BotaoReimprimirPedido", () => ({ default: () => null }));

import CardPedido from "./CardPedido";

const PEDIDO = { id: "p1", numero: 12, status: "recebido", total: 30, created_at: new Date().toISOString(), cliente_nome: "Ana", tipo: "entrega" };

beforeEach(() => carregar.mockReset());

describe("CardPedido, itens do pedido", () => {
  it("falha na leitura mostra erro e tenta de novo", async () => {
    carregar.mockResolvedValueOnce({ data: null, error: { message: "rede" } });
    carregar.mockResolvedValueOnce({ data: [{ id: 1, qtd: 2, nome: "Pastel" }], error: null });
    render(<CardPedido pedido={PEDIDO} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ver itens" })); });
    expect(screen.getByRole("alert")).toHaveTextContent("Não deu para carregar os itens.");
    expect(screen.queryByText("Sem itens detalhados.")).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" })); });
    expect(screen.getByText(/2× Pastel/)).toBeInTheDocument();
  });
});
