import { describe, it, expect, vi, beforeEach } from "vitest";

// Rodada 291 (QA de 24/12/2026, g24): o registro da troca de etapa saía como
// "delivery:status" com o código cru, sem quem mudou nem de onde veio; e com
// o mesmo pedido aberto em duas abas, a segunda gravava a mesma troca de novo
// e deixava dois registros de uma mudança só.
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
const { logAction } = vi.hoisted(() => ({ logAction: vi.fn() }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction }));

import { supabase } from "@/lib/supabase";
import { atualizarStatusPedido, avancarPedido, cancelarPedido } from "./deliveryPedidos";

const OPERADOR = { id: 3, username: "cx1", name: "Carla do Caixa", role: "caixa", permissions: { pdv: true } };

/** Responde o UPDATE e a releitura de `delivery_pedidos` com linhas diferentes. */
function banco({ update, releitura }) {
  supabase.setTableHandler("delivery_pedidos", ({ method }) =>
    method === "update" ? { data: update, error: null } : { data: releitura, error: null });
}

const filtrosDoUpdate = () => {
  const i = supabase.calls.findIndex((c) => c.table === "delivery_pedidos" && c.method === "update");
  const filtros = [];
  for (const c of supabase.calls.slice(i + 1)) {
    if (c.method === "eq") filtros.push(c.args);
    if (c.method === "select") break;
  }
  return filtros;
};

beforeEach(() => {
  supabase.reset();
  logAction.mockClear();
});

describe("registro da troca de etapa do pedido", () => {
  it("escreve uma frase que se lê, com o nome e o cargo de quem mudou", async () => {
    banco({ update: { id: "p1", numero: "261224-011", status: "entregue" } });
    const { error } = await atualizarStatusPedido("p1", "entregue", {
      de: "saiu_entrega", operador: OPERADOR, numero: "261224-011",
    });
    expect(error).toBeNull();
    expect(logAction).toHaveBeenCalledTimes(1);
    expect(logAction).toHaveBeenCalledWith("cx1", "delivery:status", expect.objectContaining({
      msg: "Pedido 261224-011: Saiu para entrega para Entregue",
      name: "Carla do Caixa",
      role: "caixa",
      pedido_id: "p1",
      numero: "261224-011",
      de: "saiu_entrega",
      para: "entregue",
    }));
  });

  it("na retirada, a frase usa os nomes da retirada", async () => {
    banco({ update: { id: "p2", numero: "261224-012", status: "entregue" } });
    await atualizarStatusPedido("p2", "entregue", {
      de: "saiu_entrega", operador: OPERADOR, numero: "261224-012", tipoEntrega: "retirada",
    });
    expect(logAction.mock.calls[0][2].msg).toBe("Pedido 261224-012: Pronto para retirar para Retirado");
  });

  it("quem chama com o login em texto, como antes, continua registrado", async () => {
    banco({ update: { id: "p1", numero: "7", status: "em_preparo" } });
    await atualizarStatusPedido("p1", "em_preparo", { de: "recebido", operador: "ana", numero: "7" });
    expect(logAction).toHaveBeenCalledWith("ana", "delivery:status", expect.objectContaining({
      msg: "Pedido 7: Novo pedido para Em preparo",
    }));
  });

  it("a troca só vale se o pedido ainda está na etapa que a tela viu", async () => {
    banco({ update: { id: "p1", numero: "7", status: "em_preparo" } });
    await atualizarStatusPedido("p1", "em_preparo", { de: "recebido", operador: OPERADOR, numero: "7" });
    expect(filtrosDoUpdate()).toEqual([["id", "p1"], ["status", "recebido"]]);
  });

  it("segunda aba: o pedido já está na etapa nova, então dá certo sem registrar de novo", async () => {
    banco({ update: null, releitura: { id: "p1", numero: "7", status: "em_preparo" } });
    const r = await atualizarStatusPedido("p1", "em_preparo", { de: "recebido", operador: OPERADOR, numero: "7" });
    expect(r.error).toBeNull();
    expect(r.jaEstava).toBe(true);
    expect(r.data).toEqual({ id: "p1", numero: "7", status: "em_preparo" });
    expect(logAction).not.toHaveBeenCalled();
  });

  it("o pedido andou para outra etapa noutro aparelho: avisa em vez de gravar por cima", async () => {
    banco({ update: null, releitura: { id: "p1", numero: "7", status: "cancelado" } });
    const r = await atualizarStatusPedido("p1", "em_preparo", { de: "recebido", operador: OPERADOR, numero: "7" });
    expect(r.data).toBeNull();
    expect(r.error.message).toBe("Este pedido mudou em outro aparelho. Atualize a lista e confira em que etapa ele está.");
    expect(logAction).not.toHaveBeenCalled();
  });

  it("pedido que não existe ou de outro estabelecimento continua sendo o erro de sempre", async () => {
    banco({ update: null, releitura: null });
    const r = await atualizarStatusPedido("p1", "em_preparo", { de: "recebido", operador: OPERADOR });
    expect(r.error.message).toBe("Não foi possível atualizar este pedido (não encontrado ou sem permissão).");
  });

  it("mesma etapa de antes e de agora não vira registro", async () => {
    banco({ update: { id: "p1", numero: "7", status: "cancelado" } });
    await atualizarStatusPedido("p1", "cancelado", { de: "cancelado", operador: OPERADOR, numero: "7" });
    expect(logAction).not.toHaveBeenCalled();
  });

  it("avançar e cancelar levam o tipo do pedido e quem opera até o registro", async () => {
    banco({ update: { id: "p3", numero: "9", status: "saiu_entrega" } });
    await avancarPedido({ id: "p3", numero: "9", status: "em_preparo", tipo_entrega: "retirada" }, OPERADOR);
    expect(logAction.mock.calls[0][2]).toMatchObject({ msg: "Pedido 9: Em preparo para Pronto para retirar", name: "Carla do Caixa" });

    logAction.mockClear();
    banco({ update: { id: "p3", numero: "9", status: "cancelado" } });
    await cancelarPedido({ id: "p3", numero: "9", status: "saiu_entrega", tipo_entrega: "retirada" }, OPERADOR);
    expect(logAction.mock.calls[0][2].msg).toBe("Pedido 9: Pronto para retirar para Cancelado");
  });
});
