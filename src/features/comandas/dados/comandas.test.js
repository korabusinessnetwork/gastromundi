import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import { excluirComanda, COMANDA_NAO_APAGADA, buscarComandaAbertaPorNumero } from "./comandas";

beforeEach(() => {
  mockSupabase.current.calls.splice(0);
  mockSupabase.current.setTableHandler("pending", () => undefined);
  mockSupabase.current.setTableError("pending", null);
});

// Rodada 220 (E-3 do raio-x do Jarvas): o DELETE de uma comanda que não está no
// banco (a do quadrado vazio, que só existe na tela, a que outro aparelho já
// tirou, ou a barrada pela regra da mensalidade) volta sem erro e sem linha.
// Sem conferir, quem chamava registrava um cancelamento que não aconteceu.
describe("excluirComanda confere se a comanda saiu do banco", () => {
  it("pede de volta o id da linha apagada", async () => {
    mockSupabase.current.setTableResult("pending", { data: [{ id: "c1" }], error: null });

    await excluirComanda("c1");

    const chamadas = mockSupabase.current.calls.filter((c) => c.table === "pending");
    expect(chamadas.map((c) => c.method)).toEqual(["delete", "eq", "select"]);
    expect(chamadas[1].args).toEqual(["id", "c1"]);
    expect(chamadas[2].args).toEqual(["id"]);
  });

  it("quando a comanda saiu, volta sem erro", async () => {
    mockSupabase.current.setTableResult("pending", { data: [{ id: "c1" }], error: null });

    const { error } = await excluirComanda("c1");

    expect(error).toBeNull();
  });

  it("quando nenhuma linha saiu, volta com erro próprio, e não como se tivesse apagado", async () => {
    mockSupabase.current.setTableResult("pending", { data: [], error: null });

    const { error } = await excluirComanda("nao-existe");

    expect(error).toMatchObject({ code: COMANDA_NAO_APAGADA });
    expect(error.message).toMatch(/não saiu/);
  });

  it("a recusa do banco passa como veio", async () => {
    const recusa = { code: "42501", message: "permission denied for table pending" };
    mockSupabase.current.setTableError("pending", recusa);

    const { error } = await excluirComanda("c1");

    expect(error).toBe(recusa);
  });

  it("a falha de rede passa como veio, para a fila sem internet continuar decidindo", async () => {
    const rede = { message: "TypeError: Failed to fetch" };
    mockSupabase.current.setTableError("pending", rede);

    const { error } = await excluirComanda("c1");

    expect(error).toBe(rede);
  });
});

// Integração das rodadas 330 a 336 (27/12/2026, resíduo 6 da rodada 335): o PDV e
// o celular conferem, antes de gravar a comanda nova, se outro aparelho já abriu
// o mesmo número, e mandam os itens para ela. O espelho do pedido do delivery
// (id `dlv_`, autor `delivery`, sem garçom) se chama "Delivery <n>" ou "Retirada
// <n>", e a comanda digitada no salão com esse nome era achada nele: o banco
// recusa mudar os itens do espelho (20270513), e o pedido ficava preso.
describe("buscarComandaAbertaPorNumero pula o espelho do delivery", () => {
  const espelho = { id: "dlv_7f1c", comanda: "Delivery 12", status: "open", created_by: "delivery", garcom: null };
  const doSalao = { id: "c-uuid", comanda: "Delivery 12", status: "open", created_by: "ana", garcom: "Ana" };

  it("com o espelho e a comanda do salão de mesmo nome, devolve a do salão", async () => {
    mockSupabase.current.setTableResult("pending", { data: [espelho, doSalao], error: null });

    const { data, error } = await buscarComandaAbertaPorNumero("Delivery 12");

    expect(error).toBeNull();
    expect(data).toEqual(doSalao);
    const chamadas = mockSupabase.current.calls.filter((c) => c.table === "pending");
    expect(chamadas.find((c) => c.method === "eq").args).toEqual(["comanda", "Delivery 12"]);
    expect(chamadas.find((c) => c.method === "neq").args).toEqual(["status", "closed"]);
  });

  it("só com o espelho, não acha nada: a comanda nova é do salão", async () => {
    mockSupabase.current.setTableResult("pending", { data: [espelho], error: null });

    const { data, error } = await buscarComandaAbertaPorNumero("Delivery 12");

    expect(data).toBeNull();
    expect(error).toBeNull();
  });

  it("a comanda do salão aberta pelo login delivery, com id comum, continua achada; o erro passa como veio", async () => {
    const doLoginDelivery = { ...doSalao, created_by: "delivery", garcom: "Beto" };
    mockSupabase.current.setTableResult("pending", { data: [doLoginDelivery], error: null });
    expect((await buscarComandaAbertaPorNumero("Delivery 12")).data).toEqual(doLoginDelivery);

    const falha = { code: "PGRST000", message: "falhou" };
    mockSupabase.current.setTableError("pending", falha);
    const r = await buscarComandaAbertaPorNumero("5");
    expect(r.error).toBe(falha);
    expect(r.data).toBeNull();
  });
});
