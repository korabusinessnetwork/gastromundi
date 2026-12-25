// @vitest-environment jsdom
// Rodada 320, ajuste da revisão: duas abas do mesmo celular são duas cópias do gancho sobre a
// mesma sacola guardada. O que uma mandou não fica na sacola da outra para ir de novo.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});

import { useMeuPedido } from "./useMeuPedido";

const CODIGO = "aB3_dE6-gH9jK2mN5pQ8rS";
const CHOPE = { ref: "p1", nome: "Chope", preco: 12, acabou: false, escolhe: false };
const REFRI = { ref: "p2", nome: "Refri", preco: 8, acabou: false, escolhe: false };
const PAGINA = { pede: true, itens: [CHOPE, REFRI] };
const abrirAba = () => renderHook(() => useMeuPedido(CODIGO, { pagina: PAGINA, pronta: true, recarregar: vi.fn(), invalidar: vi.fn() }));
const guardada = () => JSON.parse(localStorage.getItem(`kora.mesa.${CODIGO}`));
const chegou = (envio, itens) => [{ envio, estado: "enviado", hora: "20:14", itens: itens.map(({ ref, nome, preco, qtd, obs = null }) => ({ ref, nome, preco, qtd, obs })) }];
const mandados = () => mock.supabase.calls.filter((c) => c.rpc === "mesa_pedir" && c.args).map((c) => c.args[0]);
const itensDa = (aba) => aba.result.current.linhas.map((l) => [l.nome, l.qtd]);
const depois = (fazer) => act(async () => { fazer(); await vi.advanceTimersByTimeAsync(1_000); });
// O navegador só avisa a outra aba; a que gravou lê o que ela mesma escreveu, e nada muda.
const aOutraAbaFicaSabendo = () => depois(() => window.dispatchEvent(new StorageEvent("storage")));

/** A primeira aba manda um Chope, e a resposta fica no ar. */
async function mandarPelaPrimeira() {
  const primeira = abrirAba();
  const segunda = abrirAba();
  await depois(() => primeira.result.current.porQuantidade(CHOPE, 1));
  await aOutraAbaFicaSabendo();
  let responder;
  mock.supabase.rpc.mockImplementationOnce((rpc, args) => {
    mock.supabase.calls.push({ rpc, args: [args] });
    return new Promise((r) => { responder = r; });
  });
  await depois(() => { primeira.result.current.mandar(); });
  await aOutraAbaFicaSabendo();
  const { envio } = guardada();
  const pedidos = chegou(envio, [{ ...CHOPE, qtd: 1 }]);
  return { primeira, segunda, entrou: async () => {
    mock.supabase.setRpcResult("mesa_meus_pedidos", { data: pedidos, error: null });
    await depois(() => responder({ data: { resultado: "enviado", fora: [], pedidos }, error: null }));
    await aOutraAbaFicaSabendo();
  }, noBanco: () => mock.supabase.setRpcResult("mesa_meus_pedidos", { data: pedidos, error: null }) };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-24T23:14:00Z"));
  mock.supabase.reset();
  mock.supabase.setRpcResult("mesa_meus_pedidos", { data: [], error: null });
  localStorage.clear();
});
afterEach(() => { vi.useRealTimers(); });

describe("uma aba manda, e a pessoa mexe na outra antes da resposta", () => {
  it("o que já foi sai das duas, o que ela pôs fica, e mandar de novo leva só ele", async () => {
    const { primeira, segunda, entrou } = await mandarPelaPrimeira();
    await depois(() => segunda.result.current.porQuantidade(REFRI, 1));
    expect(itensDa(segunda)).toEqual([["Chope", 1], ["Refri", 1]]);
    await entrou();
    expect(itensDa(segunda)).toEqual([["Refri", 1]]);
    expect(itensDa(primeira)).toEqual([["Refri", 1]]);
    expect(segunda.result.current.pedidos.map((p) => p.hora)).toEqual(["20:14"]);
    expect(segunda.result.current.aviso).toBe("O pedido das 20:14 já tinha chegado. Aqui ficou só o que falta mandar.");
    mock.supabase.setRpcResult("mesa_pedir", { data: { resultado: "enviado", fora: [], pedidos: [] }, error: null });
    await depois(() => { segunda.result.current.mandar(); });
    const [um, dois] = mandados();
    expect(dois.p_itens).toEqual([{ ref: "p2", qtd: 1, obs: "" }]);
    expect(dois.p_envio).not.toBe(um.p_envio);
    expect(dois.p_chave).toBe(um.p_chave);
  });

  it("mais dois do mesmo produto: fica a diferença", async () => {
    const { primeira, segunda, entrou } = await mandarPelaPrimeira();
    await depois(() => segunda.result.current.porQuantidade(CHOPE, 3));
    await entrou();
    expect([itensDa(primeira), itensDa(segunda)]).toEqual([[["Chope", 2]], [["Chope", 2]]]);
  });

  it("só mudou a observação do que já foi: não vai de novo, e a tela diz que a mudança não chegou", async () => {
    const { segunda, entrou } = await mandarPelaPrimeira();
    await depois(() => segunda.result.current.anotar("p1", "sem gelo"));
    await entrou();
    expect(itensDa(segunda)).toEqual([]);
    expect(segunda.result.current.aviso).toBe("O pedido das 20:14 já tinha chegado, sem o que você mudou depois. Se precisar mudar, chame o garçom.");
  });

  it("a consulta demorou, e a pessoa já mandou o resto: o aviso do que faltava não aparece atrasado", async () => {
    const { segunda, entrou } = await mandarPelaPrimeira();
    await depois(() => segunda.result.current.porQuantidade(REFRI, 1));
    // A consulta que traria o aviso fica presa na internet ruim.
    const responde = mock.supabase.rpc.getMockImplementation();
    mock.supabase.rpc.mockImplementation((rpc, args) => (rpc === "mesa_meus_pedidos" ? new Promise(() => {}) : responde(rpc, args)));
    await entrou();
    expect(itensDa(segunda)).toEqual([["Refri", 1]]);
    mock.supabase.rpc.mockImplementation((rpc, args) => {
      const resposta = responde(rpc, args);
      return rpc === "mesa_pedir"
        ? Promise.resolve({ data: { resultado: "enviado", fora: [], pedidos: chegou(args.p_envio, [{ ...REFRI, qtd: 1 }]) }, error: null })
        : resposta;
    });
    await depois(() => { segunda.result.current.mandar(); });
    mock.supabase.rpc.mockImplementation(responde);
    expect(mandados()).toHaveLength(2);
    expect(itensDa(segunda)).toEqual([]);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(segunda.result.current.aviso).toBe("");
  });

  it("a aba que mandou foi fechada: a outra descobre sozinha, e acerta a sacola", async () => {
    const { primeira, segunda, noBanco } = await mandarPelaPrimeira();
    primeira.unmount();
    await depois(() => segunda.result.current.porQuantidade(REFRI, 2));
    noBanco();
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(itensDa(segunda)).toEqual([["Refri", 2]]);
    expect(guardada().envio).toBeNull();
  });

  it("as duas mandam juntas, uma lê espere e a outra entra: o que chegou sai das duas, e não vai de novo", async () => {
    const { primeira, segunda, entrou } = await mandarPelaPrimeira();
    mock.supabase.setRpcResult("mesa_pedir", { data: { resultado: "espere", fora: [], pedidos: [] }, error: null });
    await depois(() => { segunda.result.current.mandar(); });
    expect(segunda.result.current.aviso).toMatch(/Chame o garçom/);
    const [um, dois] = mandados();
    expect(dois.p_envio).toBe(um.p_envio);
    await entrou();
    expect([itensDa(primeira), itensDa(segunda)]).toEqual([[], []]);
    expect(guardada().envio).toBeNull();
  });

  it("ninguém mexeu na outra: ela só mostra o pedido enviado, sem aviso", async () => {
    const { primeira, segunda, entrou } = await mandarPelaPrimeira();
    await entrou();
    for (const aba of [primeira, segunda]) {
      expect(itensDa(aba)).toEqual([]);
      expect(aba.result.current.pedidos).toHaveLength(1);
      expect(aba.result.current.aviso).toBe("");
    }
  });
});
