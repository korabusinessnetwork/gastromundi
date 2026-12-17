// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const listarItensDaNota = vi.fn();
vi.mock("@/features/estoque/dados/notasEntrada", () => ({
  importarNotaFiscal: vi.fn(),
  listarNotasEntrada: vi.fn(() => Promise.resolve({ data: [], error: null })),
  buscarNotaPorChave: vi.fn(),
  listarItensDaNota: (...a) => listarItensDaNota(...a),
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

// Item 10 da varredura de 2026-12-16: itens da nota que não carregavam
// apareciam como uma nota sem item nenhum.
describe("useNotasFiscais, itens da nota que não carregaram", () => {
  it("erro marca erroItens, e recarregar tira o erro", async () => {
    listarItensDaNota.mockResolvedValueOnce({ data: null, error: { message: "rls" } });
    const { result } = renderHook(() => useNotasFiscais({ fornecedores: [] }));

    await act(async () => { await result.current.openDetalhe({ id: "n1", numero: "10" }); });
    expect(result.current.view).toBe("detalhe");
    expect(result.current.erroItens).toBe(true);

    listarItensDaNota.mockResolvedValueOnce({ data: [{ id: "i1" }], error: null });
    await act(async () => { await result.current.recarregarItens(); });
    expect(result.current.erroItens).toBe(false);
    expect(result.current.notaItens).toEqual([{ id: "i1" }]);
  });

  it("exceção também marca erroItens", async () => {
    listarItensDaNota.mockRejectedValueOnce(new Error("fetch failed"));
    const { result } = renderHook(() => useNotasFiscais({ fornecedores: [] }));
    await act(async () => { await result.current.openDetalhe({ id: "n1" }); });
    expect(result.current.erroItens).toBe(true);
  });
});
