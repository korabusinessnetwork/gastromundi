import { describe, it, expect, vi } from "vitest";
import { comTravaEntreAbas } from "./travaEntreAbas";

// Rodada 0.4 da revisão (D-04): duas abas drenavam a mesma fila ao mesmo tempo.
describe("comTravaEntreAbas", () => {
  it("com a trava livre, executa e devolve true", async () => {
    const locks = { request: vi.fn((_nome, _opcoes, fn) => fn({ name: "x" })) };
    const tarefa = vi.fn(() => Promise.resolve());
    expect(await comTravaEntreAbas("fila", tarefa, locks)).toBe(true);
    expect(tarefa).toHaveBeenCalledTimes(1);
    expect(locks.request.mock.calls[0][1]).toEqual({ ifAvailable: true });
  });

  it("com outra aba segurando a trava, não executa e devolve false", async () => {
    const locks = { request: vi.fn((_nome, _opcoes, fn) => fn(null)) };
    const tarefa = vi.fn();
    expect(await comTravaEntreAbas("fila", tarefa, locks)).toBe(false);
    expect(tarefa).not.toHaveBeenCalled();
  });

  it("navegador sem Web Locks executa direto", async () => {
    const tarefa = vi.fn(() => Promise.resolve());
    expect(await comTravaEntreAbas("fila", tarefa, null)).toBe(true);
    expect(tarefa).toHaveBeenCalledTimes(1);
  });
});
