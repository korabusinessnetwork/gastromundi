// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const listarMesas = vi.fn();
vi.mock("@/features/mesas/dados/mesas", () => ({
  listarMesas: (...a) => listarMesas(...a),
  alterarStatusManualMesa: vi.fn(),
}));
vi.mock("@/lib/dados/tempoReal", () => ({ assinarMudancas: () => () => {} }));

import { useMesas } from "./useMesas";

// Item 8 da varredura de 2026-12-16: a carga ignorava o erro (o mapa dizia
// "Nenhuma mesa cadastrada") e não tratava exceção (ficava carregando).
beforeEach(() => vi.clearAllMocks());

describe("useMesas, carga", () => {
  it("carga boa: mesas e sem erro", async () => {
    listarMesas.mockResolvedValue({ data: [{ numero: "1" }], error: null });
    const { result } = renderHook(() => useMesas());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.mesas).toEqual([{ numero: "1" }]);
    expect(result.current.erroCarga).toBe(false);
  });

  it("erro devolvido: erroCarga, não lista vazia calada", async () => {
    listarMesas.mockResolvedValue({ data: null, error: { message: "rls" } });
    const { result } = renderHook(() => useMesas());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.erroCarga).toBe(true);
  });

  it("exceção: sai do carregando e marca erroCarga", async () => {
    listarMesas.mockRejectedValue(new Error("fetch failed"));
    const { result } = renderHook(() => useMesas());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.erroCarga).toBe(true);
  });

  it("recarregar refaz a carga e tira o erro", async () => {
    listarMesas.mockResolvedValue({ data: null, error: { message: "rls" } });
    const { result } = renderHook(() => useMesas());
    await waitFor(() => expect(result.current.erroCarga).toBe(true));

    listarMesas.mockResolvedValue({ data: [{ numero: "2" }], error: null });
    await act(async () => { await result.current.recarregarMesas(); });
    expect(result.current.erroCarga).toBe(false);
    expect(result.current.mesas).toEqual([{ numero: "2" }]);
  });
});
