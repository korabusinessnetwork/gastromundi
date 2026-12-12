// @vitest-environment jsdom
//
// Rodada 1.3 da revisão (D-11): comandas e cozinha não reliam depois de uma
// queda do tempo real. Ao voltar para o app, relê; com operação na fila sem
// internet, não relê (a comanda feita offline sumiria da tela).
import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useReleituraAoVoltar } from "./useReleituraAoVoltar";

const voltar = async () => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
};

afterEach(() => vi.restoreAllMocks());

describe("useReleituraAoVoltar", () => {
  it("ao voltar depois de um minuto, relê e entrega o que veio do banco", async () => {
    const buscar = vi.fn(() => Promise.resolve({ data: [{ id: "c1" }], error: null }));
    const definir = vi.fn();
    const inicio = Date.now();
    const relogio = vi.spyOn(Date, "now").mockReturnValue(inicio);
    renderHook(() => useReleituraAoVoltar({ ativo: true, filaVazia: () => true, buscar, definir }));
    relogio.mockReturnValue(inicio + 61_000);
    await voltar();
    expect(definir).toHaveBeenCalledWith([{ id: "c1" }]);
  });

  it("com algo na fila sem internet, não relê", async () => {
    const buscar = vi.fn(() => Promise.resolve({ data: [], error: null }));
    const inicio = Date.now();
    const relogio = vi.spyOn(Date, "now").mockReturnValue(inicio);
    renderHook(() => useReleituraAoVoltar({ ativo: true, filaVazia: () => false, buscar, definir: vi.fn() }));
    relogio.mockReturnValue(inicio + 61_000);
    await voltar();
    expect(buscar).not.toHaveBeenCalled();
  });

  it("leitura com erro não apaga a lista da tela", async () => {
    const definir = vi.fn();
    const inicio = Date.now();
    const relogio = vi.spyOn(Date, "now").mockReturnValue(inicio);
    renderHook(() => useReleituraAoVoltar({ ativo: true, filaVazia: () => true, buscar: () => Promise.resolve({ data: null, error: { message: "x" } }), definir }));
    relogio.mockReturnValue(inicio + 61_000);
    await voltar();
    expect(definir).not.toHaveBeenCalled();
  });

  it("sem sessão, não faz nada", async () => {
    const buscar = vi.fn();
    const inicio = Date.now();
    const relogio = vi.spyOn(Date, "now").mockReturnValue(inicio);
    renderHook(() => useReleituraAoVoltar({ ativo: false, filaVazia: () => true, buscar, definir: vi.fn() }));
    relogio.mockReturnValue(inicio + 61_000);
    await voltar();
    expect(buscar).not.toHaveBeenCalled();
  });
});
