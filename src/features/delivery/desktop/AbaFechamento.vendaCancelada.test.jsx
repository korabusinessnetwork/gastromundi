// @vitest-environment jsdom
//
// Rodada 291 (QA de 24/12/2026, g3): pedido entregue com a venda cancelada no
// caixa saía somado no Fechamento do delivery. Agora ele sai das contas e
// aparece à parte, com o número do pedido e o valor.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";

const { listarPedidosDelivery, listarVendasCanceladasDoDelivery } = vi.hoisted(() => ({
  listarPedidosDelivery: vi.fn(),
  listarVendasCanceladasDoDelivery: vi.fn(),
}));
vi.mock("@/features/delivery/dados/deliveryPedidos", async (importOriginal) => ({
  ...(await importOriginal()),
  listarPedidosDelivery,
  listarVendasCanceladasDoDelivery,
}));

import AbaFechamento from "./AbaFechamento";

const agora = () => new Date().toISOString();
const A = { id: "a", numero: "261224-011", status: "entregue", total: 61, taxa_entrega: 6, forma_pagamento: "pix", created_at: agora() };
const B = { id: "b", numero: "261224-012", status: "entregue", total: 40, taxa_entrega: 5, forma_pagamento: "pix", created_at: agora() };

const kpi = (rotulo) => screen.getByText(rotulo, { selector: ".fech-delivery__kpi-label" }).closest(".fech-delivery__kpi");
const sem = (t) => t.replace(/\u00a0/g, " ");

beforeEach(() => {
  vi.clearAllMocks();
  listarPedidosDelivery.mockResolvedValue({ data: [A, B], error: null });
  listarVendasCanceladasDoDelivery.mockResolvedValue({
    data: [{ id: "v1", delivery_pedido_id: "a", total: 61, motivo_cancelamento: "Cobrado duas vezes" }],
    error: null,
  });
});

describe("AbaFechamento, venda cancelada no caixa", () => {
  it("o Vendido, o Ticket médio e as Taxas não contam a venda cancelada", async () => {
    render(<AbaFechamento aviso={vi.fn()} />);
    await screen.findByText("Vendido");
    expect(sem(kpi("Vendido").textContent)).toContain("R$ 40,00");
    expect(sem(kpi("Ticket médio").textContent)).toContain("R$ 40,00");
    expect(sem(kpi("Taxas de entrega").textContent)).toContain("R$ 5,00");
  });

  it("a venda cancelada aparece à parte, com o número do pedido, o valor e o motivo", async () => {
    render(<AbaFechamento aviso={vi.fn()} />);
    const secao = (await screen.findByRole("heading", { name: "Venda cancelada no caixa" })).closest("section");
    expect(within(secao).getByText("261224-011")).toBeInTheDocument();
    expect(sem(secao.textContent)).toContain("R$ 61,00");
    expect(within(secao).getByText("Cobrado duas vezes")).toBeInTheDocument();
  });

  // Ajuste da rodada 291 (revisão, ponto 4): a leitura das vendas canceladas
  // é recortada pelos pedidos entregues que o Fechamento leu.
  it("pede as vendas canceladas só dos pedidos entregues lidos", async () => {
    const C = { id: "c", numero: "261224-013", status: "cancelado", total: 30, created_at: agora() };
    const R = { id: "r", numero: "261224-014", status: "saiu_entrega", total: 20, created_at: agora() };
    listarPedidosDelivery.mockResolvedValue({ data: [A, C, B, R], error: null });
    render(<AbaFechamento aviso={vi.fn()} />);
    await screen.findByText("Vendido");
    expect(listarVendasCanceladasDoDelivery).toHaveBeenCalledWith(["a", "b"]);
  });

  it("uma venda cancelada: a frase fala no singular", async () => {
    render(<AbaFechamento aviso={vi.fn()} />);
    const secao = (await screen.findByRole("heading", { name: "Venda cancelada no caixa" })).closest("section");
    expect(sem(secao.querySelector(".fech-delivery__nota").textContent)).toMatch(/^Este pedido foi entregue, mas a venda foi cancelada no caixa\./);
  });

  // Ajuste da rodada 291 (revisão, ponto 8): no plural, a frase saía sem
  // concordância ("Estes pedidos foram entregues, mas a venda foi cancelada").
  it("duas vendas canceladas: a frase concorda no plural", async () => {
    listarVendasCanceladasDoDelivery.mockResolvedValue({
      data: [
        { id: "v1", delivery_pedido_id: "a", total: 61, motivo_cancelamento: "Cobrado duas vezes" },
        { id: "v2", delivery_pedido_id: "b", total: 40, motivo_cancelamento: null },
      ],
      error: null,
    });
    render(<AbaFechamento aviso={vi.fn()} />);
    const secao = (await screen.findByRole("heading", { name: "Venda cancelada no caixa" })).closest("section");
    expect(sem(secao.querySelector(".fech-delivery__nota").textContent))
      .toMatch(/^Estes pedidos foram entregues, mas as vendas foram canceladas no caixa\./);
  });

  it("sem venda cancelada, a seção não aparece", async () => {
    listarVendasCanceladasDoDelivery.mockResolvedValue({ data: [], error: null });
    render(<AbaFechamento aviso={vi.fn()} />);
    await screen.findByText("Vendido");
    expect(screen.queryByRole("heading", { name: "Venda cancelada no caixa" })).not.toBeInTheDocument();
  });

  it("se as vendas não carregam, avisa em vez de somar a venda cancelada como vendida", async () => {
    listarVendasCanceladasDoDelivery.mockResolvedValue({ data: [], error: { message: "rede" } });
    const aviso = vi.fn();
    render(<AbaFechamento aviso={aviso} />);
    expect(await screen.findByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
    expect(screen.queryByText("Vendido")).not.toBeInTheDocument();
  });
});
