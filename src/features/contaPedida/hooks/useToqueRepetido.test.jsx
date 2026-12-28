// @vitest-environment jsdom
// Rodada 252: o segundo toque de um toque repetido não vale no botão que tomou o
// lugar do primeiro.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useToqueRepetido } from "./useToqueRepetido";

let agora;
beforeEach(() => { agora = Date.parse("2026-12-23T00:14:30Z"); vi.spyOn(Date, "now").mockImplementation(() => agora); });
afterEach(() => { vi.restoreAllMocks(); });

function trocado() {
  const r = renderHook(({ id }) => useToqueRepetido(id), { initialProps: { id: "p7" } });
  expect(r.result.current()).toBe(false);
  r.rerender({ id: "p9" });
  return r.result.current;
}

describe("o botão que acabou de trocar", () => {
  it("não vale por um instante, e depois vale", () => {
    const acabouDeTrocar = trocado();
    agora += 300;
    expect(acabouDeTrocar()).toBe(true);
    agora += 600;
    expect(acabouDeTrocar()).toBe(false);
  });

  it("o relógio do aparelho acertado para trás não desliga o botão", () => {
    const acabouDeTrocar = trocado();
    agora -= 60 * 60_000;
    expect(acabouDeTrocar()).toBe(false);
  });
});
