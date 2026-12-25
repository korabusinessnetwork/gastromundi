// @vitest-environment jsdom
// Rodada 301: o chamado da mesa chega à equipe ao vivo, e um toque tira o destaque
// de todos os aparelhos.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock };
});
const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});
vi.mock("@/lib/observabilidade", async (original) => ({ ...(await original()), reportarFalha: vi.fn() }));

import { setAppMock } from "@/test/mockApp";
import { reportarFalha } from "@/lib/observabilidade";
import { pausarTempoReal, retomarTempoReal } from "@/lib/dados/tempoReal";
import { ATENDER_SEM_INTERNET } from "@/features/qrNaMesa/regras/chamados";
import { useChamadosDaMesa } from "./useChamadosDaMesa";

const LOJA = "11111111-1111-1111-1111-111111111111";
const CANAL = `chamados-realtime:${LOJA}`;
const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const TOKEN = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", app_metadata: { tenant_id: LOJA, gastro_role: "garcom" } })}.x`;
const linha = ({ chamado_em = "2026-12-24T23:11:00+00:00", ...campos } = {}) => ({ id: "a", mesa: "5", motivo: "garcom", vez: 1, chamado_em, esperando_desde: chamado_em, atendido_em: null, ...campos });

let aoChegar;
const esperar = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function abrir() {
  const r = renderHook(() => useChamadosDaMesa({ aoChegar }));
  await esperar();
  await esperar();
  return r;
}
const responder = (linhas) => mock.supabase.setTableResult("chamados_da_mesa", { data: linhas, error: null });
const chega = (evento) => act(() => { expect(mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", ...evento })).toBeGreaterThan(0); });
const leituras = () => mock.supabase.calls.filter((c) => c.table === "chamados_da_mesa" && c.method === "select").length;
const rpcs = () => mock.supabase.calls.filter((c) => c.rpc);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-24T23:14:00Z"));
  retomarTempoReal();
  mock.supabase.reset();
  mock.supabase.channel.mockClear();
  mock.supabase.auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: { access_token: TOKEN } } }));
  reportarFalha.mockClear();
  aoChegar = vi.fn();
  setAppMock();
});
afterEach(() => { pausarTempoReal(); vi.useRealTimers(); });

describe("os chamados ao vivo", () => {
  it("mostra quem já estava esperando sem avisar, e só lê os abertos e as colunas da tela", async () => {
    responder([linha()]);
    const { result } = await abrir();
    expect(result.current.chamados.map((c) => c.mesa)).toEqual(["5"]);
    expect(aoChegar).not.toHaveBeenCalled();
    const select = mock.supabase.calls.find((c) => c.table === "chamados_da_mesa" && c.method === "select");
    expect(select.args[0]).toBe("id,mesa,motivo,vez,chamado_em,esperando_desde,atendido_em,comandas");
    expect(mock.supabase.calls).toContainEqual({ table: "chamados_da_mesa", method: "is", args: ["atendido_em", null] });
  });

  it("o chamado novo avisa uma vez; atendido em outro aparelho, sai; a mesma mesa chamando de novo avisa outra vez", async () => {
    const { result, rerender } = await abrir();
    chega({ eventType: "INSERT", new: linha() });
    rerender();
    expect(aoChegar).toHaveBeenCalledTimes(1);
    expect(aoChegar.mock.calls[0][0].map((c) => c.mesa)).toEqual(["5"]);
    chega({ new: linha({ atendido_em: "2026-12-24T23:15:00Z" }) });
    expect(result.current.chamados).toEqual([]);
    chega({ new: linha({ vez: 2, chamado_em: "2026-12-24T23:14:00Z" }) });
    expect(result.current.chamados).toHaveLength(1);
    expect(aoChegar).toHaveBeenCalledTimes(2);
  });

  it("a mesa que insiste, sem ninguém ter tocado em Já vou, avisa outra vez e não perde o lugar na fila", async () => {
    responder([linha({ chamado_em: "2026-12-24T23:00:00Z" }), linha({ id: "b", mesa: "7", chamado_em: "2026-12-24T23:12:00Z" })]);
    const { result } = await abrir();
    expect(aoChegar).not.toHaveBeenCalled();
    chega({ new: linha({ vez: 2, esperando_desde: "2026-12-24T23:00:00Z", chamado_em: "2026-12-24T23:14:00Z" }) });
    expect(aoChegar).toHaveBeenCalledTimes(1);
    expect(aoChegar.mock.calls[0][0]).toEqual([expect.objectContaining({ mesa: "5", vez: 2 })]);
    expect(result.current.chamados.map((c) => c.mesa)).toEqual(["5", "7"]);
  });

  it("a comanda que pediu a conta mudou de mesa: a lista mostra a de agora, sem avisar outra vez", async () => {
    const aberta = (mesa) => ({ id: "c1", comanda: "1", mesa, status: "open", items: [{ uid: "i", qty: 1 }] });
    setAppMock({ pending: [aberta("5")] });
    const { result, rerender } = await abrir();
    chega({ eventType: "INSERT", new: linha({ motivo: "conta", comandas: ["c1"] }) });
    expect(result.current.chamados[0].mesa).toBe("5");
    setAppMock({ pending: [aberta("7")] });
    rerender();
    expect(result.current.chamados[0].mesa).toBe("7");
    expect(aoChegar).toHaveBeenCalledTimes(1);
  });

  it("a conta de uma mesa com duas comandas sai sozinha quando as duas são pagas", async () => {
    const aberta = (id) => ({ id, comanda: id, mesa: "5", status: "open", items: [{ uid: "i", qty: 1 }] });
    setAppMock({ pending: [aberta("c1"), aberta("c2")] });
    responder([linha({ motivo: "conta", comandas: ["c1", "c2"] })]);
    const { result, rerender } = await abrir();
    expect(result.current.chamados).toHaveLength(1);
    setAppMock({ pending: [aberta("c2")] });
    rerender();
    expect(result.current.chamados).toHaveLength(1);
    setAppMock({ pending: [] });
    rerender();
    expect(result.current.chamados).toEqual([]);
  });

  it("com o relógio do computador adiantado, o chamado aparece e avisa do mesmo jeito", async () => {
    vi.setSystemTime(Date.parse("2026-12-25T02:14:00Z")); // três horas à frente do banco
    responder([linha({ id: "b", mesa: "6" })]);
    const { result } = await abrir();
    chega({ eventType: "INSERT", new: linha({ chamado_em: "2026-12-24T23:14:00Z" }) });
    expect(result.current.chamados.map((c) => c.mesa).sort()).toEqual(["5", "6"]);
    expect(aoChegar).toHaveBeenCalledTimes(1);
  });

  it("a mesa excluída leva o chamado junto", async () => {
    responder([linha(), linha({ id: "b", mesa: "6" })]);
    const { result } = await abrir();
    chega({ eventType: "DELETE", old: { id: "a" } });
    expect(result.current.chamados.map((c) => c.id)).toEqual(["b"]);
  });

  it("o que chegou com o canal fora do ar entra pela releitura, com aviso", async () => {
    const { result } = await abrir();
    responder([linha()]);
    act(() => { globalThis.dispatchEvent(new Event("kora:tempo-real-voltou")); });
    await esperar();
    expect(result.current.chamados).toHaveLength(1);
    expect(aoChegar).toHaveBeenCalledTimes(1);
  });

  it("o chamado que ninguém viu sai sozinho, sem precisar de internet nem de toque", async () => {
    responder([linha({ chamado_em: "2026-12-24T21:14:30Z" })]);
    const { result } = await abrir();
    expect(result.current.chamados).toHaveLength(1);
    await esperar(60_000);
    expect(result.current.chamados).toEqual([]);
  });
});

describe("banco sem a migration, falha e internet", () => {
  it.each(["PGRST205", "42P01"])("sem a tabela (%s) nada aparece, nenhum canal abre e não insiste", async (code) => {
    mock.supabase.setTableError("chamados_da_mesa", { code, message: "relation does not exist" });
    const { result } = await abrir();
    expect(result.current.chamados).toEqual([]);
    expect(mock.supabase.channel.mock.calls.map(([n]) => n)).not.toContain(CANAL);
    const antes = leituras();
    await esperar(5 * 60_000);
    expect(leituras()).toBe(antes);
  });

  it("a leitura que falhou tenta de novo sozinha: a tela do caixa fica aberta o turno inteiro", async () => {
    mock.supabase.setTableError("chamados_da_mesa", { message: "Failed to fetch" });
    const { result } = await abrir();
    mock.supabase.setTableError("chamados_da_mesa", null);
    responder([linha()]);
    await esperar(30_000);
    expect(result.current.chamados).toHaveLength(1);
  });

  it("sem internet não tenta atender, e diz por quê", async () => {
    setAppMock({ redeOnline: false });
    const { result } = await abrir();
    let resposta;
    await act(async () => { resposta = await result.current.atender(linha()); });
    expect(resposta.error.message).toBe(ATENDER_SEM_INTERNET);
    expect(rpcs()).toEqual([]);
  });
});

describe("atender", () => {
  it("um toque manda o chamado e a vez que a pessoa viu, e tira da tela", async () => {
    responder([linha({ vez: 3 })]);
    mock.supabase.setRpcResult("atender_chamado_da_mesa", { data: linha({ vez: 3, atendido_em: "2026-12-24T23:14:00Z" }), error: null });
    const { result } = await abrir();
    let resposta;
    await act(async () => { resposta = await result.current.atender(result.current.chamados[0]); });
    expect(rpcs()).toEqual([{ rpc: "atender_chamado_da_mesa", args: [{ p_id: "a", p_vez: 3 }] }]);
    expect(resposta.error).toBeNull();
    expect(result.current.chamados).toEqual([]);
  });

  it("a tela atrasada recebe o chamado novo, que continua à espera", async () => {
    responder([linha()]);
    mock.supabase.setRpcResult("atender_chamado_da_mesa", { data: linha({ vez: 2 }), error: null });
    const { result } = await abrir();
    await act(async () => { await result.current.atender(result.current.chamados[0]); });
    expect(result.current.chamados[0].vez).toBe(2);
  });

  it("a recusa volta com frase, e a falha sem explicação vai para o registro de erros", async () => {
    responder([linha()]);
    mock.supabase.setRpcError("atender_chamado_da_mesa", { code: "XX000", message: "cache lookup failed" });
    const { result } = await abrir();
    let resposta;
    await act(async () => { resposta = await result.current.atender(result.current.chamados[0]); });
    expect(resposta.error.message).toBe("Não deu para atender agora. Toque de novo.");
    expect(reportarFalha).toHaveBeenCalledTimes(1);
    expect(result.current.chamados).toHaveLength(1);
  });
});

describe("troca de login na mesma aba", () => {
  it("a resposta de quem já saiu não entra na tela, e o toque não sai com o login de quem entrou", async () => {
    responder([linha()]);
    setAppMock({ aindaComQuemPediu: () => false });
    const { result } = await abrir();
    expect(result.current.chamados).toEqual([]);
    let resposta;
    await act(async () => { resposta = await result.current.atender(linha()); });
    expect(resposta.error.message).toMatch(/a sessão mudou/);
    expect(rpcs()).toEqual([]);
  });

  it("sem ninguém logado não lê nada", async () => {
    setAppMock({ currentUser: null });
    await abrir();
    expect(leituras()).toBe(0);
  });
});

// Rodada 310: o pedido que o cliente mandou pela página entra na mesma lista.
describe("os pedidos das mesas ao vivo", () => {
  const CANAL_DOS_PEDIDOS = `pedidos-da-mesa-realtime:${LOJA}`;
  const pedido = (campos = {}) => ({
    id: "p1", mesa: "7", itens: [{ produto_id: 1, nome: "Chope", qtd: 2, preco: 12 }], enviado_em: "2026-12-24T23:09:00+00:00", vez: 1, situacao: "aberto",
    pego_em: null, pego_por: null, pego_aparelho: null, resolvido_em: null, ...campos,
  });
  const comPedidos = (linhas) => mock.supabase.setTableResult("pedidos_da_mesa", { data: linhas, error: null });
  const chegaPedido = (evento) => act(() => { expect(mock.supabase.emitRealtime(CANAL_DOS_PEDIDOS, { eventType: "UPDATE", ...evento })).toBeGreaterThan(0); });
  const anotou = () => rpcs().filter((c) => c.rpc === "anotar_pedido_da_mesa").map((c) => c.args[0].p_id);
  const comanda = (items) => ({ id: "o1", comanda: "7", mesa: "7", status: "open", items });

  it("os dois na mesma lista, quem espera há mais tempo primeiro, e quem já estava lá não avisa", async () => {
    responder([linha()]);
    comPedidos([pedido()]);
    const { result } = await abrir();
    expect(result.current.chamados.map((c) => [c.motivo, c.mesa])).toEqual([["pedido", "7"], ["garcom", "5"]]);
    expect(aoChegar).not.toHaveBeenCalled();
    expect(mock.supabase.calls).toContainEqual({ table: "pedidos_da_mesa", method: "eq", args: ["situacao", "aberto"] });
    expect(mock.supabase.calls.find((c) => c.table === "pedidos_da_mesa" && c.method === "select").args[0]).not.toMatch(/\baparelho\b|envio\b|\*/);
  });

  it("o que chega avisa uma vez; alguém pegar não avisa de novo; resolvido, sai", async () => {
    const { result } = await abrir();
    chegaPedido({ eventType: "INSERT", new: pedido() });
    expect(aoChegar).toHaveBeenCalledTimes(1);
    chegaPedido({ new: pedido({ vez: 2, pego_por: "Ana", pego_em: "2026-12-24T23:14:00Z" }) });
    expect(aoChegar).toHaveBeenCalledTimes(1);
    expect(result.current.chamados[0].pego_por).toBe("Ana");
    // O aviso atrasado, de antes de ela pegar, não apaga o nome dela.
    chegaPedido({ new: pedido() });
    expect(result.current.chamados[0].pego_por).toBe("Ana");
    chegaPedido({ new: pedido({ vez: 3, situacao: "recusado", resolvido_em: "2026-12-24T23:14:30Z" }) });
    expect(result.current.chamados).toEqual([]);
  });

  it("a marca numa comanda o tira na hora, e, se quem lançou caiu antes de avisar, este aparelho avisa o banco", async () => {
    comPedidos([pedido()]);
    setAppMock({ pending: [] });
    const { result, rerender } = await abrir();
    expect(result.current.chamados).toHaveLength(1);
    setAppMock({ pending: [comanda([{ name: "Chope", qty: 2, pedidoDaMesa: "p1" }])] });
    rerender();
    expect(result.current.chamados).toEqual([]);
    expect(anotou()).toEqual([]);
    mock.supabase.setRpcResult("anotar_pedido_da_mesa", { data: { resultado: "aberto", pedido: pedido() }, error: null });
    await esperar(8_000);
    expect(anotou()).toEqual(["p1"]);
    // Ainda na fila sem internet de quem lançou: tenta de novo, e para quando o banco confirma.
    mock.supabase.setRpcResult("anotar_pedido_da_mesa", { data: { resultado: "anotado", pedido: pedido({ vez: 3, situacao: "anotado", resolvido_em: "2026-12-24T23:14:40Z" }) }, error: null });
    await esperar(30_000);
    expect(anotou()).toEqual(["p1", "p1"]);
    await esperar(120_000);
    expect(anotou()).toHaveLength(2);
    // Paga a comanda, ele não volta.
    setAppMock({ pending: [] });
    rerender();
    expect(result.current.chamados).toEqual([]);
  });

  it("o lançamento que falhou e saiu da tela traz o pedido de volta: nada se perde", async () => {
    comPedidos([pedido()]);
    setAppMock({ pending: [comanda([{ name: "Chope", qty: 2, pedidoDaMesa: "p1" }])] });
    const { result, rerender } = await abrir();
    expect(result.current.chamados).toEqual([]);
    setAppMock({ pending: [comanda([])] });
    rerender();
    expect(result.current.chamados.map((c) => c.id)).toEqual(["p1"]);
    await esperar(60_000);
    expect(anotou()).toEqual([]);
  });

  it("banco sem a migration do pedido: os chamados funcionam como antes, e o canal novo não abre", async () => {
    responder([linha()]);
    mock.supabase.setTableError("pedidos_da_mesa", { code: "PGRST205", message: "Could not find the table" });
    const { result } = await abrir();
    expect(result.current.chamados.map((c) => c.id)).toEqual(["a"]);
    expect(mock.supabase.channel.mock.calls.map(([nome]) => nome)).toEqual([CANAL]);
  });
});
