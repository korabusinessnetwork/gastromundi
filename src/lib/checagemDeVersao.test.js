import { describe, it, expect, vi } from "vitest";
import { instalarChecagemDeVersao } from "./checagemDeVersao";

function documentoFalso() {
  const ouvintes = {};
  return {
    visibilityState: "visible",
    addEventListener: (ev, fn) => { ouvintes[ev] = fn; },
    disparar(ev) { ouvintes[ev]?.(); },
  };
}

describe("instalarChecagemDeVersao", () => {
  it("logo depois de abrir não pergunta (o carregamento já perguntou)", () => {
    const doc = documentoFalso();
    const registro = { update: vi.fn(() => Promise.resolve()) };
    instalarChecagemDeVersao(registro, { doc, agora: () => 1000 });
    doc.disparar("visibilitychange");
    expect(registro.update).not.toHaveBeenCalled();
  });

  it("ao voltar para o app, pergunta ao servidor se há versão nova", () => {
    const doc = documentoFalso();
    const registro = { update: vi.fn(() => Promise.resolve()) };
    let agora = 0;
    instalarChecagemDeVersao(registro, { doc, agora: () => agora });
    agora = 10 * 60 * 1000;
    doc.disparar("visibilitychange");
    expect(registro.update).toHaveBeenCalledTimes(1);
  });

  it("não pergunta de novo antes de 5 minutos", () => {
    const doc = documentoFalso();
    const registro = { update: vi.fn(() => Promise.resolve()) };
    let agora = 0;
    instalarChecagemDeVersao(registro, { doc, agora: () => agora });
    agora = 10 * 60 * 1000;
    doc.disparar("visibilitychange");
    agora += 60 * 1000;
    doc.disparar("visibilitychange");
    expect(registro.update).toHaveBeenCalledTimes(1);
    agora += 5 * 60 * 1000;
    doc.disparar("visibilitychange");
    expect(registro.update).toHaveBeenCalledTimes(2);
  });

  it("aba escondida não pergunta", () => {
    const doc = documentoFalso();
    doc.visibilityState = "hidden";
    const registro = { update: vi.fn(() => Promise.resolve()) };
    instalarChecagemDeVersao(registro, { doc, agora: () => 10 * 60 * 1000 });
    doc.disparar("visibilitychange");
    expect(registro.update).not.toHaveBeenCalled();
  });

  it("sem registro do service worker, não faz nada e não quebra", () => {
    expect(() => instalarChecagemDeVersao(undefined, { doc: documentoFalso() })).not.toThrow();
  });

  it("falha de rede na checagem é engolida", async () => {
    const doc = documentoFalso();
    const registro = { update: vi.fn(() => Promise.reject(new Error("offline"))) };
    let agora = 0;
    instalarChecagemDeVersao(registro, { doc, agora: () => agora });
    agora = 10 * 60 * 1000;
    doc.disparar("visibilitychange");
    await Promise.resolve();
    expect(registro.update).toHaveBeenCalled();
  });
});
