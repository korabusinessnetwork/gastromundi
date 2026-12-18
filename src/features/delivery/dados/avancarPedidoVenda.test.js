import { describe, it, expect, vi, beforeEach } from "vitest";

// Na entrega, avancarPedido registra a venda (registrar_venda_delivery) e só
// depois muda o status. Desde a 20270205 a resposta da venda volta junto, para
// o gancho useAvancarPedidoDelivery baixar o estoque só da venda que nasceu.
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));

import { avancarPedido, registrarVendaDelivery, mensagemFalhaNaVenda } from "./deliveryPedidos";
import { supabase } from "@/lib/supabase";

const EM_ROTA = { id: "p1", numero: "A1", status: "saiu_entrega" };
const VENDA_NOVA = { ok: true, venda_id: "dlv_1", ja_existia: false, estoque: [{ produto_id: 101, qtd: 1 }] };

beforeEach(() => {
  vi.clearAllMocks();
  supabase.reset();
});

describe("registrarVendaDelivery", () => {
  it("devolve a venda com a lista do estoque que o servidor mandou", async () => {
    supabase.setRpcResult("registrar_venda_delivery", { data: VENDA_NOVA, error: null });
    const { data, error } = await registrarVendaDelivery("p1");
    expect(error).toBeNull();
    expect(data).toEqual(VENDA_NOVA);
    expect(supabase.rpc).toHaveBeenCalledWith("registrar_venda_delivery", { p_pedido_id: "p1" });
  });

  it("resposta sem ok vira erro, sem venda", async () => {
    supabase.setRpcResult("registrar_venda_delivery", { data: { ok: false }, error: null });
    const { data, error } = await registrarVendaDelivery("p1");
    expect(data).toBeNull();
    expect(error).toBeTruthy();
  });
});

describe("avancarPedido na entrega", () => {
  it("devolve a venda junto com o novo status", async () => {
    supabase.setRpcResult("registrar_venda_delivery", { data: VENDA_NOVA, error: null });
    supabase.setTableResult("delivery_pedidos", { data: { id: "p1", status: "entregue" }, error: null });
    const { error, proximo, venda } = await avancarPedido(EM_ROTA, "ana");
    expect(error).toBeNull();
    expect(proximo).toBe("entregue");
    expect(venda).toEqual(VENDA_NOVA);
  });

  it("a venda volta mesmo quando a troca de status falha depois", async () => {
    // A venda já existe: o estoque tem de acompanhar a venda, não o status.
    supabase.setRpcResult("registrar_venda_delivery", { data: VENDA_NOVA, error: null });
    supabase.setTableError("delivery_pedidos", { message: "sem permissão" });
    const { error, venda } = await avancarPedido(EM_ROTA, "ana");
    expect(error).toBeTruthy();
    expect(venda).toEqual(VENDA_NOVA);
  });

  it("venda recusada para antes do status e não devolve venda", async () => {
    supabase.setRpcError("registrar_venda_delivery", { message: "rede" });
    const resultado = await avancarPedido(EM_ROTA, "ana");
    expect(resultado.etapa).toBe("venda");
    expect(resultado.venda).toBeUndefined();
    expect(supabase.from).not.toHaveBeenCalledWith("delivery_pedidos");
  });

  it("os outros passos do fluxo não falam de venda", async () => {
    supabase.setTableResult("delivery_pedidos", { data: { id: "p1", status: "em_preparo" }, error: null });
    const resultado = await avancarPedido({ id: "p1", status: "recebido" }, "ana");
    expect(resultado).not.toHaveProperty("venda");
    expect(supabase.rpc).not.toHaveBeenCalled();
  });
});

describe("mensagemFalhaNaVenda, o motivo da recusa com palavras do balcão", () => {
  it("loja bloqueada pela mensalidade diz o motivo, em vez de mandar tentar de novo", () => {
    const texto = mensagemFalhaNaVenda({ code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." });
    expect(texto).toContain("bloqueada pela mensalidade");
    expect(texto).not.toContain("tente de novo");
  });

  it("cargo sem permissão diz quem pode confirmar", () => {
    expect(mensagemFalhaNaVenda({ code: "42501", message: "Seu usuário não pode confirmar a entrega de um pedido de delivery." }))
      .toBe("Seu usuário não pode confirmar a entrega. Peça para alguém do caixa ou da gerência confirmar.");
  });

  it("pedido fora da etapa de entrega manda conferir a etapa", () => {
    expect(mensagemFalhaNaVenda({ code: "55000", message: "x" })).toContain("ainda não saiu para entrega");
  });

  it("falha de rede ou desconhecida continua com o texto de sempre", () => {
    expect(mensagemFalhaNaVenda(new Error("Failed to fetch"))).toBe(
      "Não foi possível registrar a venda deste pedido. Ele continua em rota, tente de novo.",
    );
    expect(mensagemFalhaNaVenda(null)).toContain("Não foi possível registrar a venda");
  });

  it("nenhum texto tem travessão", () => {
    for (const e of [{ code: "42501", message: "mensalidade" }, { code: "42501" }, { code: "55000" }, null]) {
      expect(mensagemFalhaNaVenda(e)).not.toMatch(/\u2014/);
    }
  });
});
