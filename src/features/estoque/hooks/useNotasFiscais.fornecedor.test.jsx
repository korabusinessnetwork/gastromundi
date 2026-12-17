// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/features/estoque/dados/notasEntrada", () => ({
  importarNotaFiscal: vi.fn(),
  listarNotasEntrada: vi.fn(() => Promise.resolve({ data: [], error: null })),
  buscarNotaPorChave: vi.fn(),
  listarItensDaNota: vi.fn(),
}));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));

import { setAppMock } from "@/test/mockApp";
import { useNotasFiscais } from "./useNotasFiscais";

beforeEach(() => setAppMock({}));

// Item 6 da varredura de 2026-12-16: o "Cadastrar fornecedor" da nota manual
// ignorava a recusa do banco. A janela ficava aberta sem dizer nada.
describe("useNotasFiscais, cadastrar fornecedor da nota manual", () => {
  it("recusa do banco aparece na janela", async () => {
    const onAddFornecedor = vi.fn(() => Promise.resolve({ error: { message: "rls" }, mensagem: "Não deu para salvar. A alteração não foi gravada, tente de novo." }));
    const { result } = renderHook(() => useNotasFiscais({ fornecedores: [], onAddFornecedor }));

    await act(async () => { await result.current.salvarNovoFornecedor("Atacadão Norte", ""); });

    expect(result.current.novoFornErro).toBe("Não deu para salvar. A alteração não foi gravada, tente de novo.");
    expect(result.current.fornSaving).toBe(false);
    expect(result.current.pendingFornNome).toBeNull();
  });

  it("cadastro que dá certo não mostra erro", async () => {
    const onAddFornecedor = vi.fn(() => Promise.resolve({ error: null }));
    const { result } = renderHook(() => useNotasFiscais({ fornecedores: [], onAddFornecedor }));

    await act(async () => { await result.current.salvarNovoFornecedor("Atacadão Norte", ""); });

    expect(result.current.novoFornErro).toBe("");
    expect(onAddFornecedor).toHaveBeenCalledWith({ nome: "Atacadão Norte", cnpj: "" });
  });
});
