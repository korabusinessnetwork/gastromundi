import { describe, it, expect, vi } from "vitest";
import { aoVoltarParaOApp } from "./aoVoltarParaOApp";

function documentoFalso() {
  const ouvintes = new Set();
  return {
    visibilityState: "visible",
    addEventListener: (ev, fn) => { if (ev === "visibilitychange") ouvintes.add(fn); },
    removeEventListener: (ev, fn) => { ouvintes.delete(fn); },
    disparar() { for (const fn of ouvintes) fn(); },
    get quantos() { return ouvintes.size; },
  };
}

describe("aoVoltarParaOApp", () => {
  it("chama ao voltar, respeitando o intervalo mínimo", () => {
    const doc = documentoFalso();
    const fn = vi.fn();
    let agora = 0;
    aoVoltarParaOApp(fn, { doc, agora: () => agora, intervaloMs: 60_000 });
    agora = 30_000; doc.disparar();
    expect(fn).not.toHaveBeenCalled();
    agora = 61_000; doc.disparar();
    expect(fn).toHaveBeenCalledTimes(1);
    agora = 90_000; doc.disparar();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("aba escondida não chama", () => {
    const doc = documentoFalso();
    doc.visibilityState = "hidden";
    const fn = vi.fn();
    let agora = 0;
    aoVoltarParaOApp(fn, { doc, agora: () => agora, intervaloMs: 1 });
    agora = 10; doc.disparar();
    expect(fn).not.toHaveBeenCalled();
  });

  it("devolve a função que desliga o ouvinte", () => {
    const doc = documentoFalso();
    const desligar = aoVoltarParaOApp(() => {}, { doc });
    expect(doc.quantos).toBe(1);
    desligar();
    expect(doc.quantos).toBe(0);
  });

  it("erro da função não escapa", () => {
    const doc = documentoFalso();
    let agora = 0;
    aoVoltarParaOApp(() => Promise.reject(new Error("offline")), { doc, agora: () => agora, intervaloMs: 1 });
    agora = 10;
    expect(() => doc.disparar()).not.toThrow();
  });
});

// D-14: o tempo real que volta depois de cair também pede releitura.
describe("aoVoltarParaOApp e o tempo real que volta", () => {
  it("o aviso do tempo real chama, sem esperar o intervalo da aba", () => {
    const doc = documentoFalso();
    const ouvintes = new Set();
    const alvo = { addEventListener: (ev, f) => { if (ev === "kora:tempo-real-voltou") ouvintes.add(f); }, removeEventListener: (ev, f) => ouvintes.delete(f) };
    const fn = vi.fn();
    let agora = 0;
    const parar = aoVoltarParaOApp(fn, { doc, alvo, agora: () => agora, intervaloMs: 60_000 });
    agora = 10_000;
    for (const f of ouvintes) f();
    expect(fn).toHaveBeenCalledTimes(1);
    parar();
    expect(ouvintes.size).toBe(0);
  });
});

