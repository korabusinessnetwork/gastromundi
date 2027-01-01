// @vitest-environment jsdom
//
// Rodada 348, ajuste 3 da revisão (ponto 9). Com o tempo real fora do ar, a lista mostra uma comanda que já fechou, ou uma
// que outra pessoa está usando. A trava lia as duas como "em uso", e pedia de novo na mesma hora, sem parar: 11 pedidos
// por segundo ao banco com 40 ms por resposta.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => (await import("@/test/mockApp")).ganchosDoMock);

import { useTravaComanda } from "./useTravaComanda";
import { createAppMockValue, setAppMock } from "@/test/mockApp";
import { HEARTBEAT_MS } from "@/features/comandas/regras/comandaLock";

const RESPOSTA_MS = 40;
const RUI = () => ({ editando_por: "rui.ap-000000000000", editando_nome: "Rui", editando_desde: new Date().toISOString() });
const c5 = (mais = {}) => ({ id: "c5", comanda: "5", items: [], ...mais });
let app, resposta;
const montar = (order = c5()) => renderHook(({ comanda }) => useTravaComanda(comanda, true), { initialProps: { comanda: order } });
const passar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const pedidos = () => app.adquirirTrava.mock.calls.length;
const naLista = (...comandas) => { app = { ...app, pending: comandas }; setAppMock(app); };

beforeEach(() => {
  vi.useFakeTimers();
  app = createAppMockValue({ pending: [c5()], adquirirTrava: vi.fn(() => new Promise((r) => { setTimeout(() => r(resposta), RESPOSTA_MS); })) });
  setAppMock(app);
});
afterEach(() => { vi.useRealTimers(); });

it("a comanda que não está no banco não é comanda em uso, e a trava é pedida uma vez, e não sem parar", async () => {
  resposta = { ok: false, sumiu: true };
  const { result, rerender } = montar();
  await passar(1000);
  expect(result.current).toEqual({ bloqueio: null, sumiu: true });
  expect(pedidos()).toBe(1);
  // Fica com o intervalo de sempre: a que foi aberta aqui sem internet chega ao banco quando a fila sobe.
  resposta = { ok: true };
  await passar(HEARTBEAT_MS);
  expect(pedidos()).toBe(2);
  expect(result.current).toEqual({ bloqueio: null, sumiu: false });
  // Em outra comanda, nada disso fica.
  resposta = { ok: false, sumiu: true };
  rerender({ comanda: null });
  await passar(10);
  expect(result.current).toEqual({ bloqueio: null, sumiu: false });
});

describe("a que outra pessoa está usando", () => {
  beforeEach(() => { resposta = { ok: false, nome: "Rui", desde: "x" }; });

  it("com a lista atrasada, que não mostra a trava, também não pede sem parar", async () => {
    const { result } = montar();
    await passar(1000);
    expect(result.current.bloqueio).toEqual({ nome: "Rui", desde: "x" });
    expect(pedidos()).toBe(1);
    await passar(HEARTBEAT_MS);
    expect(pedidos()).toBe(2);
  });

  it("com a trava à vista, tenta na hora em que ela é solta, uma vez", async () => {
    naLista(c5(RUI()));
    const { result, rerender } = montar();
    await passar(1000);
    expect([result.current.bloqueio?.nome, pedidos()]).toEqual(["Rui", 1]);
    resposta = { ok: true };
    naLista(c5());
    rerender({ comanda: c5() });
    await passar(RESPOSTA_MS + 10);
    expect([result.current.bloqueio, pedidos()]).toEqual([null, 2]);
  });

  it("se outro entra antes, espera o intervalo", async () => {
    naLista(c5(RUI()));
    const { rerender } = montar();
    await passar(1000);
    naLista(c5());
    rerender({ comanda: c5() });
    await passar(2000);
    expect(pedidos()).toBe(2);
  });
});
