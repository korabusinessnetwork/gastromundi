import { describe, it, expect, vi, beforeEach } from "vitest";

// Leitura de segurança do aviso de pedido novo (revisão de 2026-12-18, item 3):
// uma pergunta pequena por minuto, só um id, nunca a lista inteira.

const mockSupabase = vi.hoisted(() => ({ atual: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.atual = createMockSupabase();
  return { supabase: mockSupabase.atual };
});

import { haPedidoNovoDesde, carregarItensPedido, listarPedidosDelivery } from "./deliveryPedidos";

const supa = () => mockSupabase.atual;
const chamadas = (metodo) => supa().calls.filter((c) => c.method === metodo);

beforeEach(() => supa().reset());

describe("haPedidoNovoDesde", () => {
  it("pergunta só por um id criado depois do mais novo da tela", async () => {
    supa().setTableResult("delivery_pedidos", { data: [{ id: "p9" }], error: null });
    await expect(haPedidoNovoDesde("2026-12-18T19:10:00Z")).resolves.toEqual({ novo: true, error: null });
    expect(chamadas("select")[0].args).toEqual(["id"]);
    expect(chamadas("gt")[0].args).toEqual(["created_at", "2026-12-18T19:10:00Z"]);
    expect(chamadas("limit")[0].args).toEqual([1]);
  });

  it("nada novo", async () => {
    supa().setTableResult("delivery_pedidos", { data: [], error: null });
    await expect(haPedidoNovoDesde("2026-12-18T19:10:00Z")).resolves.toEqual({ novo: false, error: null });
  });

  it("lista vazia na tela: pergunta se existe algum, sem filtro de data", async () => {
    supa().setTableResult("delivery_pedidos", { data: [{ id: "p1" }], error: null });
    await expect(haPedidoNovoDesde(null)).resolves.toEqual({ novo: true, error: null });
    expect(chamadas("gt")).toHaveLength(0);
  });

  it("falha de rede não vira pedido novo", async () => {
    supa().setTableError("delivery_pedidos", { message: "Failed to fetch" });
    const r = await haPedidoNovoDesde("2026-12-18T19:10:00Z");
    expect(r.novo).toBe(false);
    expect(r.error).toBeTruthy();
  });
});

describe("campos lidos (sem select *)", () => {
  it("o pedido traz o tipo do cartão e o item traz o texto das escolhas", async () => {
    await listarPedidosDelivery();
    await carregarItensPedido("p1");
    const [doPedido, doItem] = chamadas("select").map((c) => c.args[0]);
    expect(doPedido.split(",")).toContain("cartao_tipo");
    expect(doItem.split(",")).toContain("escolhas_texto");
    expect(doPedido).not.toContain("*");
    expect(doItem).not.toContain("*");
  });
});

describe("a lista ao vivo não carrega o histórico inteiro", () => {
  it("com a janela: todo pedido em andamento e os entregues e cancelados só desde o instante dado", async () => {
    await listarPedidosDelivery({ encerradosDesde: "2026-12-17T20:00:00.000Z" });
    expect(chamadas("or")).toHaveLength(1);
    expect(chamadas("or")[0].args[0]).toBe(
      'status.not.in.(entregue,cancelado),created_at.gte."2026-12-17T20:00:00.000Z"',
    );
  });

  it("sem a janela (Fechamento, relatório): o histórico inteiro, como sempre", async () => {
    await listarPedidosDelivery();
    expect(chamadas("or")).toHaveLength(0);
  });
});
