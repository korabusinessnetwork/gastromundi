// Rodada 300: o pedido agendado do lado da loja. Ele é um pedido que ainda não
// começou: tem grupo próprio, não avança pelo caminho de sempre, não entra nas
// contas, e só vai para a cozinha pela função do banco.
import { describe, it, expect, vi, beforeEach } from "vitest";

const mockSupabase = vi.hoisted(() => ({ atual: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.atual = createMockSupabase();
  return { supabase: mockSupabase.atual };
});
const logAction = vi.hoisted(() => vi.fn());
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction }));

import {
  agruparPorStatus,
  atualizarStatusPedido,
  comecarPedidoAgendado,
  listarPedidosDelivery,
  mensagemDoStatus,
  mensagemFalhaAoComecar,
  podeCancelar,
  proximoStatus,
  rotuloAcao,
  statusLabel,
  transicaoValida,
} from "./deliveryPedidos";
import { hojeLocalISO, inicioDoDiaNoFuso } from "@/utils/datas";

const supa = () => mockSupabase.atual;
const chamadas = (metodo) => supa().calls.filter((c) => c.method === metodo);

beforeEach(() => {
  supa().reset();
  logAction.mockClear();
});

describe("o status agendado", () => {
  it("tem nome e grupo próprio, antes dos outros e na ordem do horário", () => {
    expect(statusLabel("agendado")).toBe("Agendado");
    const grupos = agruparPorStatus([
      { id: "n", status: "recebido" },
      { id: "tarde", status: "agendado", agendado_para: "2027-04-21T16:30:00Z" },
      { id: "cedo", status: "agendado", agendado_para: "2027-04-21T14:30:00Z" },
    ]);
    expect(grupos.map((g) => [g.status, g.pedidos.map((p) => p.id)])).toEqual([
      ["agendado", ["cedo", "tarde"]],
      ["recebido", ["n"]],
    ]);
    expect(grupos[0].label).toBe("Agendados");
  });

  it("não avança pelo botão de sempre, e cancela", () => {
    expect(proximoStatus("agendado")).toBeNull();
    expect(rotuloAcao("agendado")).toBeNull();
    expect(podeCancelar("agendado")).toBe(true);
    expect(transicaoValida("agendado", "cancelado")).toBe(true);
    expect(transicaoValida("agendado", "em_preparo")).toBe(false);
    expect(transicaoValida("recebido", "agendado")).toBe(false);
  });
});

describe("a leitura", () => {
  it("o quadro traz o agendado, com a hora marcada e a de começar", async () => {
    await listarPedidosDelivery({ encerradosDesde: "2027-04-20T00:00:00.000Z" });
    const campos = chamadas("select")[0].args[0].split(",");
    expect(campos).toContain("agendado_para");
    expect(campos).toContain("comecar_em");
    // A comanda guardada é do banco; a tela não precisa dela.
    expect(campos).not.toContain("comanda_agendada");
    expect(chamadas("neq")).toHaveLength(0);
  });

  it("o Fechamento e o relatório, que leem tudo, não contam o que ainda não começou", async () => {
    await listarPedidosDelivery();
    expect(chamadas("neq").map((c) => c.args)).toEqual([["status", "agendado"]]);
  });
});

describe("começar o preparo", () => {
  const PEDIDO = { id: "p1", numero: "270421-001", status: "agendado" };

  // Reteste 3 pela tela (rodada 298): o registro do Começar o preparo saía no
  // Histórico de ações como "caixa-delivery, cargo vazio, delivery:status", sem a
  // frase, o nome e o cargo que a troca de etapa de sempre grava.
  const CAIO = { id: 7, username: "caio", name: "Caio Caixa", role: "caixa" };

  it("pede ao banco, sem mexer no status por fora, e registra quem começou com a frase, o nome e o cargo", async () => {
    supa().setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: false }, error: null });
    await expect(comecarPedidoAgendado(PEDIDO, { operador: CAIO })).resolves.toEqual({ emFalta: [], jaComecou: false, error: null });
    expect(supa().calls).toEqual([{ rpc: "comecar_pedido_agendado", args: [{ p_pedido_id: "p1", p_mesmo_assim: false }] }]);
    expect(logAction).toHaveBeenCalledTimes(1);
    expect(logAction).toHaveBeenCalledWith("caio", "delivery:status", {
      msg: "Pedido 270421-001: Agendado para Em preparo",
      name: "Caio Caixa",
      role: "caixa",
      pedido_id: "p1",
      numero: "270421-001",
      de: "agendado",
      para: "em_preparo",
    });
  });

  it("o registro tem a mesma forma da troca de etapa de sempre, também na retirada", async () => {
    supa().setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: false }, error: null });
    await comecarPedidoAgendado({ ...PEDIDO, tipo_entrega: "retirada" }, { operador: CAIO });
    // A troca de sempre, para comparar: avançar um pedido de retirada.
    supa().setTableResult("delivery_pedidos", { data: { id: "p2", numero: "270421-002", status: "em_preparo", tipo_entrega: "retirada" }, error: null });
    await atualizarStatusPedido("p2", "saiu_entrega", { de: "em_preparo", operador: CAIO, numero: "270421-002", tipoEntrega: "retirada" });
    const [comecou, avancou] = logAction.mock.calls;
    expect(comecou[2].msg).toBe("Pedido 270421-001: Agendado para Em preparo");
    expect(avancou[2].msg).toBe("Pedido 270421-002: Em preparo para Pronto para retirar");
    expect(Object.keys(comecou[2]).sort()).toEqual(Object.keys(avancou[2]).sort());
    expect([comecou[0], comecou[1], comecou[2].name, comecou[2].role]).toEqual([avancou[0], avancou[1], avancou[2].name, avancou[2].role]);
  });

  it("o pedido sem número também registra, como na troca de sempre", async () => {
    supa().setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: false }, error: null });
    await comecarPedidoAgendado({ id: "p9", status: "agendado" }, { operador: CAIO });
    expect(logAction.mock.calls[0][2]).toMatchObject({ msg: "Pedido: Agendado para Em preparo", numero: null, de: "agendado", para: "em_preparo" });
  });

  it("com algo em falta, devolve os nomes e não registra nada", async () => {
    supa().setRpcResult("comecar_pedido_agendado", { data: { ok: false, em_falta: ["Bolo", "Molho verde, em Marmita"] }, error: null });
    await expect(comecarPedidoAgendado(PEDIDO, { operador: "caio" })).resolves.toEqual({
      emFalta: ["Bolo", "Molho verde, em Marmita"], jaComecou: false, error: null,
    });
    expect(logAction).not.toHaveBeenCalled();
  });

  it("começar mesmo assim vai escrito no pedido ao banco", async () => {
    supa().setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: false }, error: null });
    await comecarPedidoAgendado(PEDIDO, { mesmoAssim: true });
    expect(supa().calls[0].args[0].p_mesmo_assim).toBe(true);
  });

  it("outro aparelho começou antes: não é erro, e quem começou já ficou registrado", async () => {
    supa().setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: true }, error: null });
    await expect(comecarPedidoAgendado(PEDIDO, {})).resolves.toEqual({ emFalta: [], jaComecou: true, error: null });
    expect(logAction).not.toHaveBeenCalled();
  });

  it("falha e resposta estranha viram erro, nunca sucesso calado", async () => {
    supa().setRpcError("comecar_pedido_agendado", { code: "42501", message: "Seu usuário não pode." });
    expect((await comecarPedidoAgendado(PEDIDO, {})).error).toMatchObject({ code: "42501" });
    supa().reset();
    supa().setRpcResult("comecar_pedido_agendado", { data: null, error: null });
    expect((await comecarPedidoAgendado(PEDIDO, {})).error).toBeTruthy();
    expect((await comecarPedidoAgendado(null, {})).error).toBeTruthy();
  });

  it("o motivo da recusa com palavras do balcão", () => {
    expect(mensagemFalhaAoComecar({ code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." })).toMatch(/mensalidade/);
    expect(mensagemFalhaAoComecar({ code: "42501", message: "x" })).toMatch(/caixa ou da gerência/);
    expect(mensagemFalhaAoComecar({ code: "55000" })).toMatch(/cancelado/);
    // Recusa do banco: nada foi gravado, e dá para dizer isso.
    expect(mensagemFalhaAoComecar({ code: "57014", message: "canceling statement due to statement timeout" })).toBe("Não foi possível começar este pedido. Ele continua agendado, tente de novo.");
  });

  it("sem resposta do banco, não afirma que o pedido continua agendado: ele pode ter começado", () => {
    const semResposta = "A conexão falhou e não deu para confirmar. Se o pedido continuar nesta lista, toque de novo em Começar o preparo.";
    // O que o supabase-js devolve com a rede caída: código vazio. E a resposta que não veio inteira.
    expect(mensagemFalhaAoComecar({ code: "", message: "TypeError: Failed to fetch" })).toBe(semResposta);
    expect(mensagemFalhaAoComecar(new Error("Resposta inesperada do servidor."))).toBe(semResposta);
  });
});

describe("a mensagem ao cliente", () => {
  const hoje = hojeLocalISO();
  const as1130 = new Date(inicioDoDiaNoFuso(hoje) + 11.5 * 3600000).toISOString();
  const pedido = {
    numero: "270421-001", cliente_nome: "Ana Souza", total: 40, forma_pagamento: "pix", endereco: "Rua X, 10",
    status: "agendado", agendado_para: as1130,
  };

  it("enquanto espera, diz para quando está agendado, e não que já começou", () => {
    const texto = mensagemDoStatus(pedido, { nome: "Pizzaria Bella", tempoPreparo: 30 });
    expect(texto).toContain("Seu pedido *270421-001* está agendado para hoje, 11:30.");
    expect(texto).not.toMatch(/começamos a preparar|cerca de/);
    expect(texto).toContain("*Entrega em:* Rua X, 10");
  });

  it("ao começar, diz a hora marcada no lugar do tempo de preparo", () => {
    const texto = mensagemDoStatus({ ...pedido, status: "em_preparo" }, { nome: "Pizzaria Bella", tempoPreparo: 30 });
    expect(texto).toContain("já começamos a preparar");
    expect(texto).toContain("Ele está marcado para hoje, 11:30.");
    expect(texto).not.toContain("cerca de");
  });

  it("o pedido de sempre continua com a mensagem de sempre", () => {
    const texto = mensagemDoStatus({ ...pedido, status: "em_preparo", agendado_para: null }, { tempoPreparo: 30 });
    expect(texto).toContain("Recebemos seu pedido *270421-001* e já começamos a preparar.\nDeve chegar em cerca de 30 min.");
  });
});
