import { describe, it, expect, vi } from "vitest";
import { lerEmPaginas, lerEmLotes } from "./paginacao";

// Rodada 0.3 da revisão (D-10): a carga de vendas dependia do teto de 1000
// linhas do banco e mandava todos os ids numa URL só.
describe("lerEmPaginas", () => {
  it("lê página por página até vir uma página incompleta", async () => {
    const linhas = Array.from({ length: 2500 }, (_, i) => ({ i }));
    const buscar = vi.fn((de, ate) => Promise.resolve({ data: linhas.slice(de, ate + 1), error: null }));

    const r = await lerEmPaginas(buscar, 1000);

    expect(r.error).toBeNull();
    expect(r.data).toHaveLength(2500);
    expect(buscar.mock.calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it("erro em qualquer página devolve o erro e nenhum dado pela metade", async () => {
    const erro = { message: "falhou" };
    const buscar = vi.fn((de) => Promise.resolve(de === 0 ? { data: Array(10).fill({}), error: null } : { data: null, error: erro }));

    const r = await lerEmPaginas(buscar, 10);

    expect(r).toEqual({ data: null, error: erro });
  });

  it("tabela vazia é uma chamada só", async () => {
    const buscar = vi.fn(() => Promise.resolve({ data: [], error: null }));
    expect(await lerEmPaginas(buscar, 1000)).toEqual({ data: [], error: null });
    expect(buscar).toHaveBeenCalledTimes(1);
  });
});

describe("lerEmLotes", () => {
  it("divide os ids em lotes e junta o resultado", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `v${i}`);
    const buscar = vi.fn((lote) => Promise.resolve({ data: lote.map((id) => ({ id })), error: null }));

    const r = await lerEmLotes(ids, buscar, 100);

    expect(r.error).toBeNull();
    expect(r.data).toHaveLength(250);
    expect(buscar.mock.calls.map(([lote]) => lote.length)).toEqual([100, 100, 50]);
  });

  it("sem ids não chama ninguém", async () => {
    const buscar = vi.fn();
    expect(await lerEmLotes([], buscar, 100)).toEqual({ data: [], error: null });
    expect(buscar).not.toHaveBeenCalled();
  });

  it("erro num lote devolve o erro", async () => {
    const erro = { message: "x" };
    const buscar = vi.fn(() => Promise.resolve({ data: null, error: erro }));
    expect(await lerEmLotes(["a"], buscar, 100)).toEqual({ data: null, error: erro });
  });
});
