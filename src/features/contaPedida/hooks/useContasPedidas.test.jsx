// @vitest-environment jsdom
// Rodada 252: os pedidos de conta chegam ao caixa ao vivo, e nada disso toca na
// comanda, na fila sem internet nem em outro estabelecimento.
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
import { useContasPedidas } from "./useContasPedidas";

const LOJA = "11111111-1111-1111-1111-111111111111";
const CANAL = `contas-realtime:${LOJA}`;
const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const TOKEN = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", app_metadata: { tenant_id: LOJA, gastro_role: "caixa" } })}.x`;
const linha = (campos = {}) => ({
  id: "p1", comanda_id: "c7", pedido_em: "2026-12-23T00:14:00+00:00", pedido_por: "Bruno",
  itens_no_pedido: {}, encerrado_em: null, ...campos,
});
const SETE = { id: "c7", comanda: "7", items: [{ uid: "u1", qty: 1 }] };
const OITO = { id: "c8", comanda: "8", items: [{ uid: "u2", qty: 1 }] };

let app;
let aoChegar;
const montarApp = (extra = {}) => { app = setAppMock({ pending: [SETE, OITO], ...extra }); };
const esperar = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function abrir(comandaDaFolha) {
  const r = renderHook((p) => useContasPedidas({ aoChegar, ...p }), { initialProps: { comandaDaFolha } });
  await esperar();
  await esperar();
  return r;
}
const leituras = () => mock.supabase.calls.filter((c) => c.table === "pedidos_de_conta" && c.method === "select").length;
const rpcs = () => mock.supabase.calls.filter((c) => c.rpc);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-23T00:17:00Z"));
  retomarTempoReal();
  mock.supabase.reset();
  mock.supabase.channel.mockClear();
  mock.supabase.auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: { access_token: TOKEN } } }));
  reportarFalha.mockClear();
  aoChegar = vi.fn();
  montarApp();
});
afterEach(() => { pausarTempoReal(); vi.useRealTimers(); });

describe("a lista do caixa", () => {
  it("mostra os pedidos abertos das comandas abertas, sem avisar do que já estava lá", async () => {
    mock.supabase.setTableResult("pedidos_de_conta", { data: [linha(), linha({ id: "p5", comanda_id: "ja-paga" })], error: null });
    const { result } = await abrir();
    expect(Object.keys(result.current.contas)).toEqual(["c7"]);
    expect(result.current.disponivel).toBe(true);
    expect(aoChegar).not.toHaveBeenCalled();
    // Só os abertos, e só as colunas da tela: nada de select *.
    const select = mock.supabase.calls.find((c) => c.table === "pedidos_de_conta" && c.method === "select");
    expect(select.args[0]).not.toContain("*");
    expect(mock.supabase.calls).toContainEqual({ table: "pedidos_de_conta", method: "is", args: ["encerrado_em", null] });
  });

  it("o pedido de outro celular chega na hora e avisa uma vez; o encerrado sai", async () => {
    const { result, rerender } = await abrir();
    act(() => { expect(mock.supabase.emitRealtime(CANAL, { eventType: "INSERT", new: linha() })).toBeGreaterThan(0); });
    expect(result.current.contas.c7.pedido_por).toBe("Bruno");
    rerender();
    expect(aoChegar).toHaveBeenCalledTimes(1);
    expect(aoChegar.mock.calls[0][0].map((c) => c.id)).toEqual(["c7"]);
    act(() => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: linha({ encerrado_em: "2026-12-23T00:18:00Z" }) }); });
    expect(result.current.contas).toEqual({});
  });

  it("comanda paga tira o destaque sem ninguém mexer no pedido", async () => {
    mock.supabase.setTableResult("pedidos_de_conta", { data: [linha()], error: null });
    const { result, rerender } = await abrir();
    expect(result.current.contas.c7).toBeTruthy();
    montarApp({ pending: [OITO] });
    rerender();
    expect(result.current.contas).toEqual({});
    expect(rpcs()).toEqual([]);
  });

  it("o pedido que chega antes da comanda (lançada agora em outro aparelho) avisa quando ela aparece", async () => {
    montarApp({ pending: [] });
    const { result, rerender } = await abrir();
    act(() => { mock.supabase.emitRealtime(CANAL, { eventType: "INSERT", new: linha() }); });
    expect(aoChegar).not.toHaveBeenCalled();
    montarApp({ pending: [SETE] });
    rerender();
    expect(result.current.contas.c7).toBeTruthy();
    expect(aoChegar).toHaveBeenCalledTimes(1);
  });

  it("o que foi pedido enquanto o canal abria, ou com ele fora do ar, chega pela releitura, com aviso", async () => {
    const { result } = await abrir();
    mock.supabase.setTableResult("pedidos_de_conta", { data: [linha()], error: null });
    await esperar(15_000);
    expect(result.current.contas.c7).toBeTruthy();
    expect(aoChegar).toHaveBeenCalledTimes(1);
    mock.supabase.setTableResult("pedidos_de_conta", { data: [linha(), linha({ id: "p2", comanda_id: "c8" })], error: null });
    act(() => { globalThis.dispatchEvent(new Event("kora:tempo-real-voltou")); });
    await esperar();
    expect(aoChegar.mock.calls[1][0].map((c) => c.id)).toEqual(["c8"]);
  });

  it("o pedido que chega no meio de uma leitura não se perde", async () => {
    const { result } = await abrir();
    let responder;
    mock.supabase.setTableHandler("pedidos_de_conta", () => (responder
      ? { data: [linha()], error: null }
      : new Promise((r) => { responder = () => r({ data: [], error: null }); })));
    act(() => { globalThis.dispatchEvent(new Event("kora:tempo-real-voltou")); });
    await esperar();
    act(() => { mock.supabase.emitRealtime(CANAL, { eventType: "INSERT", new: linha() }); });
    await act(async () => { responder(); await vi.advanceTimersByTimeAsync(0); });
    await esperar();
    expect(result.current.contas.c7?.id).toBe("p1");
  });
});

describe("banco sem a migration, falha e internet", () => {
  it.each(["PGRST205", "42P01"])("sem a tabela (%s) nada aparece, nenhum canal abre e não insiste", async (code) => {
    mock.supabase.setTableError("pedidos_de_conta", { code, message: "relation does not exist" });
    const { result } = await abrir();
    expect(result.current).toMatchObject({ contas: {}, disponivel: false, semInternet: false });
    expect(mock.supabase.channel.mock.calls.map(([n]) => n)).not.toContain(CANAL);
    const antes = leituras();
    await esperar(5 * 60_000);
    expect(leituras()).toBe(antes);
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("sem a tabela, a internet que cai depois não faz a tela falar de um recurso que o banco não tem", async () => {
    mock.supabase.setTableError("pedidos_de_conta", { code: "PGRST205", message: "Could not find the table" });
    const { result, rerender } = await abrir();
    montarApp({ redeOnline: false });
    rerender();
    await esperar();
    expect(result.current).toMatchObject({ disponivel: false, semInternet: false });
    // A migration entrou enquanto a internet estava fora: a volta relê, e a próxima queda já avisa.
    mock.supabase.setTableError("pedidos_de_conta", null);
    montarApp();
    rerender();
    await esperar();
    expect(result.current).toMatchObject({ disponivel: true, semInternet: false });
    montarApp({ redeOnline: false });
    rerender();
    expect(result.current.semInternet).toBe(true);
  });

  it("aberto sem internet, a tela sabe que é a rede, e a leitura volta sozinha", async () => {
    mock.supabase.setTableError("pedidos_de_conta", { message: "TypeError: Failed to fetch" });
    const { result } = await abrir();
    expect(result.current).toMatchObject({ disponivel: false, semInternet: true });
    mock.supabase.setTableError("pedidos_de_conta", null);
    await esperar(31_000);
    expect(result.current).toMatchObject({ disponivel: true, semInternet: false });
  });

  it("releitura que falha mantém o destaque que estava na tela", async () => {
    mock.supabase.setTableResult("pedidos_de_conta", { data: [linha()], error: null });
    const { result } = await abrir();
    mock.supabase.setTableError("pedidos_de_conta", { message: "TypeError: Failed to fetch" });
    act(() => { globalThis.dispatchEvent(new Event("kora:tempo-real-voltou")); });
    await esperar();
    expect(result.current.contas.c7).toBeTruthy();
  });
});

describe("pedir, cancelar e entregar", () => {
  it("pedir chama só a função do banco, mostra o pedido na hora e não avisa quem pediu", async () => {
    mock.supabase.setRpcResult("pedir_conta", { data: linha(), error: null });
    const { result } = await abrir();
    let r;
    await act(async () => { r = await result.current.pedirConta(SETE); });
    expect(r).toEqual({ error: null, pedido: linha() });
    expect(rpcs()).toEqual([{ rpc: "pedir_conta", args: [{ p_comanda_id: "c7" }] }]);
    expect(result.current.contas.c7.id).toBe("p1");
    // O tempo real devolve a mesma linha para este aparelho também.
    act(() => { mock.supabase.emitRealtime(CANAL, { eventType: "INSERT", new: linha() }); });
    expect(aoChegar).not.toHaveBeenCalled();
    expect(app.updatePending).not.toHaveBeenCalled();
    expect(app.enfileirarOffline).not.toHaveBeenCalled();
  });

  it("sem internet não tenta, não vai para a fila de vendas e manda ir ao caixa", async () => {
    montarApp({ redeOnline: false });
    const { result } = await abrir();
    expect(result.current.semInternet).toBe(true);
    let r;
    await act(async () => { r = await result.current.pedirConta(SETE); });
    expect(r.error.message).toBe("Sem internet, o aviso não chega ao caixa. Vá até o caixa pedir a conta.");
    expect(rpcs()).toEqual([]);
    expect(app.enfileirarOffline).not.toHaveBeenCalled();
  });

  it("a internet que cai no meio dá a mesma frase, e nada fica marcado como pedido", async () => {
    mock.supabase.setRpcError("pedir_conta", { message: "TypeError: Failed to fetch" });
    const { result } = await abrir();
    let r;
    await act(async () => { r = await result.current.pedirConta(SETE); });
    expect(r.error.message).toMatch(/Vá até o caixa/);
    expect(result.current.contas).toEqual({});
    expect(app.enfileirarOffline).not.toHaveBeenCalled();
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("a recusa do banco aparece com a frase dele, e a falha desconhecida é registrada", async () => {
    mock.supabase.setRpcError("pedir_conta", { code: "P0002", message: "Esta comanda não está mais aberta no caixa." });
    const { result } = await abrir();
    let r;
    await act(async () => { r = await result.current.pedirConta(SETE); });
    expect(r.error.message).toBe("Esta comanda não está mais aberta no caixa.");
    expect(reportarFalha).not.toHaveBeenCalled();
    // Resposta vazia não é confirmação.
    mock.supabase.setRpcError("pedir_conta", null);
    mock.supabase.setRpcResult("pedir_conta", { data: null, error: null });
    await act(async () => { r = await result.current.pedirConta(SETE); });
    expect(r.error.message).toMatch(/Não deu para avisar o caixa agora/);
    expect(reportarFalha).toHaveBeenCalledTimes(1);
  });

  it.each([["cancelarConta", "cancelado"], ["entregarConta", "entregue"]])("%s encerra aquele pedido, e o aberto que chega atrasado não o traz de volta", async (acao, desfecho) => {
    mock.supabase.setTableResult("pedidos_de_conta", { data: [linha()], error: null });
    mock.supabase.setRpcResult("encerrar_pedido_de_conta", { data: linha({ encerrado_em: "2026-12-23T00:18:00Z", desfecho }), error: null });
    const { result } = await abrir();
    await act(async () => { await result.current[acao](result.current.contas.c7); });
    expect(rpcs()).toEqual([{ rpc: "encerrar_pedido_de_conta", args: [{ p_pedido_id: "p1", p_desfecho: desfecho }] }]);
    expect(result.current.contas).toEqual({});
    act(() => { mock.supabase.emitRealtime(CANAL, { eventType: "INSERT", new: linha() }); });
    expect(result.current.contas).toEqual({});
  });
});

describe("a comanda que já pediu a conta, e desfazer a entrega", () => {
  it("jaPediu continua valendo depois de entregue, pelo tempo real ou pela releitura", async () => {
    mock.supabase.setTableResult("pedidos_de_conta", { data: [linha(), linha({ id: "p2", comanda_id: "c8" })], error: null });
    const { result } = await abrir();
    act(() => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: linha({ encerrado_em: "2026-12-23T00:18:00Z", desfecho: "entregue" }) }); });
    mock.supabase.setTableResult("pedidos_de_conta", { data: [], error: null });
    act(() => { globalThis.dispatchEvent(new Event("kora:tempo-real-voltou")); });
    await esperar();
    expect(result.current.contas).toEqual({});
    expect(["c7", "c8", "c9"].map(result.current.jaPediu)).toEqual([true, true, false]);
  });

  it("desfazer a entrega pede a conta de novo, sem avisar quem desfez", async () => {
    mock.supabase.setRpcResult("pedir_conta", { data: linha({ id: "p3", pedido_por: "Caio" }), error: null });
    const { result } = await abrir();
    let r;
    await act(async () => { r = await result.current.desfazerEntrega(SETE); });
    expect(r).toEqual({ error: null, pedido: linha({ id: "p3", pedido_por: "Caio" }) });
    expect(rpcs()).toEqual([{ rpc: "pedir_conta", args: [{ p_comanda_id: "c7" }] }]);
    expect(result.current.contas.c7.id).toBe("p3");
    expect(aoChegar).not.toHaveBeenCalled();
  });

  it.each([
    [{ message: "TypeError: Failed to fetch" }, "Sem internet, não deu para desfazer. Confira a rede e toque de novo.", 0],
    [{ code: "XX000", message: "algo quebrou" }, "Não deu para desfazer agora. Toque de novo.", 1],
    [{ code: "P0002", message: "Esta comanda não está mais aberta no caixa." }, "Esta comanda não está mais aberta no caixa.", 0],
  ])("a falha ao desfazer fala com quem está no caixa", async (erro, frase, registros) => {
    mock.supabase.setRpcError("pedir_conta", erro);
    const { result } = await abrir();
    let r;
    await act(async () => { r = await result.current.desfazerEntrega(SETE); });
    expect(r.error.message).toBe(frase);
    expect(reportarFalha).toHaveBeenCalledTimes(registros);
  });
});

// Ajuste da revisão da rodada 252.
describe("quem pede não é avisado do próprio pedido", () => {
  const segurar = () => {
    let responder;
    mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    return (resposta) => responder(resposta);
  };
  const chegaEvento = (campos) => act(() => { mock.supabase.emitRealtime(CANAL, { eventType: "INSERT", new: linha(campos) }); });

  it.each(["pedirConta", "desfazerEntrega"])("%s: o evento que chega antes da resposta não avisa, e o pedido seguinte de outra pessoa avisa", async (acao) => {
    const { result } = await abrir();
    const responder = segurar();
    let pedido;
    act(() => { pedido = result.current[acao](SETE); });
    chegaEvento();
    expect(result.current.contas.c7).toBeTruthy();
    expect(aoChegar).not.toHaveBeenCalled();
    // Enquanto espera, a mesa de outra pessoa avisa.
    chegaEvento({ id: "p8", comanda_id: "c8" });
    expect(aoChegar.mock.calls.map(([l]) => l.map((c) => c.id))).toEqual([["c8"]]);
    await act(async () => { responder({ data: linha(), error: null }); await pedido; });
    act(() => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: linha({ encerrado_em: "2026-12-23T00:18:00Z", desfecho: "cancelado" }) }); });
    chegaEvento({ id: "p9", pedido_em: "2026-12-23T00:19:00+00:00" });
    expect(aoChegar).toHaveBeenCalledTimes(2);
  });

  it("a chamada que falha também esquece a marca: o pedido que outra pessoa fizer depois avisa", async () => {
    const { result } = await abrir();
    mock.supabase.setRpcError("pedir_conta", { message: "TypeError: Failed to fetch" });
    await act(async () => { await result.current.pedirConta(SETE); });
    chegaEvento();
    expect(aoChegar).toHaveBeenCalledTimes(1);
  });
});

describe("como terminou o último pedido da comanda da folha", () => {
  const ENTREGUE = linha({ encerrado_em: "2026-12-23T00:16:00+00:00", desfecho: "entregue" });
  const daFolha = (linhaDoBanco, abertos = []) => mock.supabase.setTableHandler("pedidos_de_conta", ({ args }) => (
    args[0].includes("desfecho") ? { data: linhaDoBanco, error: null } : { data: abertos, error: null }));
  const lidos = () => mock.supabase.calls.filter((c) => c.method === "select" && c.args[0].includes("desfecho"));
  const relerLista = async () => { act(() => { globalThis.dispatchEvent(new Event("kora:tempo-real-voltou")); }); await esperar(); };

  it("quem abre a folha depois lê só o último daquela comanda, e sem folha aberta nada é lido", async () => {
    daFolha(ENTREGUE);
    const { result, rerender } = await abrir(null);
    expect(lidos()).toHaveLength(0);
    rerender({ comandaDaFolha: "c7" });
    await esperar();
    expect(result.current.desfechoDe("c7")).toMatchObject({ desfecho: "entregue" });
    expect(lidos()).toHaveLength(1);
    expect(lidos()[0].args[0]).not.toMatch(/\*|itens_no_pedido/);
    expect(mock.supabase.calls).toEqual(expect.arrayContaining([
      { table: "pedidos_de_conta", method: "eq", args: ["comanda_id", "c7"] },
      { table: "pedidos_de_conta", method: "limit", args: [1] },
    ]));
    // Saber como terminou não solta a trava de uma comanda que esta tela não viu pedir.
    expect(result.current.jaPediu("c7")).toBe(false);
    expect(aoChegar).not.toHaveBeenCalled();
  });

  it("continua sabendo depois de reler a lista, e esquece quando a comanda pede de novo", async () => {
    daFolha(ENTREGUE);
    const { result } = await abrir("c7");
    daFolha(null);
    await relerLista();
    expect(result.current.desfechoDe("c7")).toMatchObject({ id: "p1" });
    act(() => { mock.supabase.emitRealtime(CANAL, { eventType: "INSERT", new: linha({ id: "p2", pedido_em: "2026-12-23T00:20:00+00:00" }) }); });
    expect(result.current.desfechoDe("c7")).toBe(null);
  });

  it("o pedido encerrado com o tempo real fora do ar é lido de novo, e o desfecho antigo não fica no lugar dele", async () => {
    const segundo = linha({ id: "p2", pedido_em: "2026-12-23T00:20:00+00:00" });
    daFolha(ENTREGUE, [segundo]);
    const { result } = await abrir("c7");
    act(() => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: ENTREGUE }); });
    expect(result.current.desfechoDe("c7")).toBe(null);
    // A lista relida vem sem o p2, e a leitura do desfecho falha: não se sabe como terminou.
    mock.supabase.setTableHandler("pedidos_de_conta", ({ args }) => (
      args[0].includes("desfecho") ? { data: null, error: { message: "TypeError: Failed to fetch" } } : { data: [], error: null }));
    await relerLista();
    expect(result.current.contas).toEqual({});
    expect(result.current.desfechoDe("c7")).toBe(null);
    expect(result.current.jaPediu("c7")).toBe(true);
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("a resposta de quem já saiu da aba não entra", async () => {
    let responder;
    mock.supabase.setTableHandler("pedidos_de_conta", ({ args }) => (
      args[0].includes("desfecho") ? new Promise((r) => { responder = r; }) : { data: [], error: null }));
    const { result } = await abrir("c7");
    app.aindaComQuemPediu.mockReturnValue(false);
    await act(async () => { responder({ data: ENTREGUE, error: null }); });
    expect(result.current.desfechoDe("c7")).toBe(null);
  });

  it("sem a tabela ou sem internet, nada é lido", async () => {
    mock.supabase.setTableError("pedidos_de_conta", { code: "PGRST205", message: "Could not find the table" });
    await abrir("c7");
    montarApp({ redeOnline: false });
    mock.supabase.setTableError("pedidos_de_conta", null);
    await abrir("c7");
    expect(lidos()).toHaveLength(0);
  });
});

describe("cancelar devolve a comanda à trava", () => {
  const encerra = (campos) => linha({ encerrado_em: "2026-12-23T00:18:00Z", ...campos });

  it.each([["cancelado", false], ["entregue", true]])("visto pelo tempo real, o pedido %s deixa jaPediu em %s", async (desfecho, esperado) => {
    mock.supabase.setTableResult("pedidos_de_conta", { data: [linha()], error: null });
    const { result } = await abrir();
    expect(result.current.jaPediu("c7")).toBe(true);
    act(() => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: encerra({ desfecho }) }); });
    expect(result.current.jaPediu("c7")).toBe(esperado);
  });

  it("cancelado neste aparelho também, e pedir de novo solta outra vez", async () => {
    mock.supabase.setTableResult("pedidos_de_conta", { data: [linha()], error: null });
    mock.supabase.setRpcResult("encerrar_pedido_de_conta", { data: encerra({ desfecho: "cancelado" }), error: null });
    const { result } = await abrir();
    await act(async () => { await result.current.cancelarConta(result.current.contas.c7); });
    expect(result.current.jaPediu("c7")).toBe(false);
    act(() => { mock.supabase.emitRealtime(CANAL, { eventType: "INSERT", new: linha({ id: "p2", pedido_em: "2026-12-23T00:20:00+00:00" }) }); });
    expect(result.current.jaPediu("c7")).toBe(true);
  });

  it("cancelar o que o caixa já tinha entregado não volta a segurar: vale o que o banco respondeu", async () => {
    mock.supabase.setTableResult("pedidos_de_conta", { data: [linha()], error: null });
    mock.supabase.setRpcResult("encerrar_pedido_de_conta", { data: encerra({ desfecho: "entregue" }), error: null });
    const { result } = await abrir();
    await act(async () => { await result.current.cancelarConta(result.current.contas.c7); });
    expect(result.current.jaPediu("c7")).toBe(true);
    expect(result.current.desfechoDe("c7")).toMatchObject({ desfecho: "entregue" });
  });

  it("o cancelamento que falhou não muda nada", async () => {
    mock.supabase.setTableResult("pedidos_de_conta", { data: [linha()], error: null });
    mock.supabase.setRpcError("encerrar_pedido_de_conta", { message: "TypeError: Failed to fetch" });
    const { result } = await abrir();
    await act(async () => { await result.current.cancelarConta(result.current.contas.c7); });
    expect(result.current.jaPediu("c7")).toBe(true);
  });
});

describe("troca de login na mesma aba", () => {
  it("a lista lida com o login de outro estabelecimento não entra na tela", async () => {
    montarApp({ aindaComQuemPediu: vi.fn(() => false) });
    mock.supabase.setTableResult("pedidos_de_conta", { data: [linha()], error: null });
    const { result } = await abrir();
    expect(result.current).toMatchObject({ contas: {}, disponivel: false });
  });

  it("com outra pessoa já nesta aba, o pedido não sai com o login dela", async () => {
    const { result } = await abrir();
    app.aindaComQuemPediu.mockReturnValue(false);
    let r;
    await act(async () => { r = await result.current.pedirConta(SETE); });
    expect(rpcs()).toEqual([]);
    expect(r.error.message).toMatch(/a sessão mudou/);
  });

  it("a resposta que chega depois da saída não escreve na tela de quem entrou", async () => {
    mock.supabase.setRpcResult("pedir_conta", { data: linha(), error: null });
    const { result } = await abrir();
    await act(async () => {
      const pedido = result.current.pedirConta(SETE);
      app.aindaComQuemPediu.mockReturnValue(false);
      await pedido;
    });
    expect(result.current.contas).toEqual({});
  });

  it("sem ninguém logado não lê nem assina", async () => {
    montarApp({ currentUser: null });
    await abrir();
    expect(leituras()).toBe(0);
    expect(mock.supabase.channel.mock.calls.map(([n]) => n)).not.toContain(CANAL);
  });
});
