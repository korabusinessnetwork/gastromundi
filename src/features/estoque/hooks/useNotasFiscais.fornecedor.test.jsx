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

// Ajuste da revisão da rodada 236: a nota escolhia o fornecedor pelo nome, e
// matriz e filial têm o mesmo. A nota da filial ficava com a matriz.
describe("useNotasFiscais, qual fornecedor a nota escolhe depois do cadastro", () => {
  const MATRIZ = { id: "matriz", nome: "Atacadão", cnpj: "11.222.333/0001-81" };
  const FILIAL = { id: "filial", nome: "Atacadão", cnpj: "11222333000262" };
  const montar = (onAddFornecedor) => {
    const tela = renderHook(({ fornecedores }) => useNotasFiscais({ fornecedores, onAddFornecedor }), { initialProps: { fornecedores: [MATRIZ] } });
    const nota = () => tela.result.current;
    act(() => { nota().startManual(); });
    return { ...tela, nota };
  };
  /** O que o botão Cadastrar da janela faz. */
  const cadastrar = async (nota) => {
    nota().setPendingFornNome("Atacadão");
    await nota().salvarNovoFornecedor("Atacadão", "11222333000262");
  };

  it("é o que foi gravado, pelo id, e não o primeiro de mesmo nome", async () => {
    let soltar;
    const { nota, rerender } = montar(() => new Promise((r) => { soltar = r; }));
    act(() => { nota().setShowNovoForn(true); });
    let fim;
    await act(async () => { fim = cadastrar(nota); });
    // Enquanto salva, a janela continua aberta e ninguém foi escolhido.
    expect(nota().showNovoForn).toBe(true);
    expect(nota().fornecedorSelecionado).toBeNull();
    rerender({ fornecedores: [MATRIZ, FILIAL] });
    await act(async () => { soltar({ error: null, id: "filial" }); await fim; });
    expect(nota().fornecedorSelecionado).toEqual(FILIAL);
    expect(nota().showNovoForn).toBe(false);
  });

  it("com a recusa, a janela continua aberta e ninguém é escolhido", async () => {
    const { nota } = montar(() => Promise.resolve({ error: { message: "rls" }, mensagem: "Nada foi salvo." }));
    act(() => { nota().setShowNovoForn(true); });
    await act(() => cadastrar(nota));
    expect(nota()).toMatchObject({ showNovoForn: true, fornecedorSelecionado: null, novoFornErro: "Nada foi salvo." });
  });

  it("quem cancelou a janela enquanto salvava e escolheu outro fica com o que escolheu", async () => {
    let soltar;
    const { nota, rerender } = montar(() => new Promise((r) => { soltar = r; }));
    act(() => { nota().setShowNovoForn(true); });
    let fim;
    await act(async () => { fim = cadastrar(nota); });
    act(() => { nota().setShowNovoForn(false); });
    act(() => { nota().setManualFornId("matriz"); });
    rerender({ fornecedores: [MATRIZ, FILIAL] });
    await act(async () => { soltar({ error: null, id: "filial" }); await fim; });
    expect(nota().fornecedorSelecionado).toEqual(MATRIZ);
  });

  it("o cadastro pedido na nota por XML não escolhe fornecedor na nota digitada", async () => {
    const { nota } = montar(() => Promise.resolve({ error: null, id: "matriz" }));
    await act(() => nota().salvarNovoFornecedor("Atacadão", "11222333000181"));
    expect(nota().fornecedorSelecionado).toBeNull();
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
