// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const listarCombosParaVenda = vi.fn();
const carregarTodosGrupos = vi.fn();
vi.mock("@/features/cardapio/dados/combos", () => ({ listarCombosParaVenda: (...a) => listarCombosParaVenda(...a) }));
vi.mock("@/features/cardapio/dados/gruposEscolha", () => ({ carregarTodosGrupos: (...a) => carregarTodosGrupos(...a) }));

import { useOpcoesDeVenda } from "./useOpcoesDeVenda";

// Item 7 da varredura de 2026-12-16: se os combos ou as escolhas não
// carregavam, o erro ia só para o console. Os combos sumiam e o produto com
// escolha obrigatória entrava no carrinho sem perguntar a opção.
const okCombos = { data: [{ id: "c1", nome: "Combo" }], error: null };
const okGrupos = { porProduto: { 1: [{ id: "g1" }] }, porCombo: { c1: [{ id: "g2" }] }, error: null };

beforeEach(() => vi.clearAllMocks());

describe("useOpcoesDeVenda", () => {
  it("carga boa: combos com os grupos e estado ok", async () => {
    listarCombosParaVenda.mockResolvedValue(okCombos);
    carregarTodosGrupos.mockResolvedValue(okGrupos);
    const { result } = renderHook(() => useOpcoesDeVenda());

    expect(result.current.cargaOpcoes).toBe("carregando");
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("ok"));
    expect(result.current.combos).toEqual([{ id: "c1", nome: "Combo", grupos: [{ id: "g2" }] }]);
    expect(result.current.gruposPorProduto).toEqual({ 1: [{ id: "g1" }] });
  });

  it.each([
    ["combos", () => { listarCombosParaVenda.mockResolvedValue({ data: null, error: { message: "rls" } }); carregarTodosGrupos.mockResolvedValue(okGrupos); }],
    ["escolhas", () => { listarCombosParaVenda.mockResolvedValue(okCombos); carregarTodosGrupos.mockResolvedValue({ porProduto: {}, porCombo: {}, error: { message: "rls" } }); }],
    ["exceção", () => { listarCombosParaVenda.mockRejectedValue(new Error("fetch failed")); carregarTodosGrupos.mockResolvedValue(okGrupos); }],
  ])("falha nos %s: estado erro", async (_caso, preparar) => {
    preparar();
    const { result } = renderHook(() => useOpcoesDeVenda());
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("erro"));
  });

  it("tentar de novo refaz a carga e, dando certo, volta a ok", async () => {
    listarCombosParaVenda.mockResolvedValue({ data: null, error: { message: "rls" } });
    carregarTodosGrupos.mockResolvedValue(okGrupos);
    const { result } = renderHook(() => useOpcoesDeVenda());
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("erro"));

    listarCombosParaVenda.mockResolvedValue(okCombos);
    act(() => result.current.tentarCarregarOpcoes());
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("ok"));
    expect(listarCombosParaVenda).toHaveBeenCalledTimes(2);
    expect(result.current.combos).toHaveLength(1);
  });
});
