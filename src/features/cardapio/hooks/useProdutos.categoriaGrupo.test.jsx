// @vitest-environment jsdom
// Renomear ou excluir uma categoria leva junto a ligação dela com o grupo do
// Radar de oportunidades (comida, bebida, café, sobremesa). Antes a ligação
// ficava para trás: "Bebidas" foi excluída, os sucos caíram em "Sem
// Categoria" e o Radar passou a dizer que comanda com suco não tinha bebida.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const setCategoriaGrupo = vi.fn(async () => ({ error: null }));
const updateProduct = vi.fn(async () => ({ error: null }));
let categoriaGrupos = [];

vi.mock("@/context/AppContext", () => ({
  useSessao: () => ({ currentUser: { username: "dono", role: "dono" }, loading: false }),
  useOffline: () => ({ aindaComQuemPediu: () => true }),
  useCatalogo: () => ({
    products: [
      { id: 1, name: "Suco", category: "Bebidas" },
      { id: 2, name: "Fritas", category: "Comidas" },
    ],
    addProduct: vi.fn(), updateProduct, removeProduct: vi.fn(),
    categoriaGrupos, setCategoriaGrupo,
    gruposCategoria: [{ id: 1, nome: "comida" }, { id: 2, nome: "bebida" }],
  }),
}));
vi.mock("@/features/cardapio/dados/categorias", () => ({
  lerCategoriasExtra: async () => ({ data: ["Bebidas", "Comidas"], error: null }),
  lerProdutosDaCategoria: async (nome) => ({ data: nome === "Bebidas" ? [1] : [2], error: null }),
  mudarCategoriasExtra: async ({ mudar }) => ({ data: mudar(["Bebidas", "Comidas"]), error: null }),
}));
vi.mock("@/features/estoque/dados/unidadesMedida", () => ({ listarUnidadesMedida: async () => ({ data: [], error: null }) }));
vi.mock("@/features/cardapio/dados/gruposEscolha", () => ({ carregarGruposDoProduto: async () => [], salvarGrupos: async () => ({}) }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));

import { useProdutos } from "./useProdutos";

async function montar() {
  const r = renderHook(() => useProdutos());
  await waitFor(() => expect(r.result.current.catExtraCarregado).toBe(true));
  return r;
}

describe("useProdutos, ligação da categoria com o grupo do Radar", () => {
  beforeEach(() => {
    setCategoriaGrupo.mockClear();
    updateProduct.mockClear();
    categoriaGrupos = [{ category: "Bebidas", grupo_id: 2 }];
  });

  it("renomear leva a ligação para o nome novo e tira do antigo", async () => {
    const { result } = await montar();
    act(() => result.current.setCatEditando({ name: "Bebidas", input: "Bebidas e sucos" }));
    await act(() => result.current.renomearCategoria());
    expect(setCategoriaGrupo).toHaveBeenCalledWith("Bebidas e sucos", 2);
    expect(setCategoriaGrupo).toHaveBeenCalledWith("Bebidas", null);
  });

  it("excluir apaga a ligação da categoria", async () => {
    const { result } = await montar();
    await act(() => result.current.excluirCategoria("Bebidas"));
    expect(setCategoriaGrupo).toHaveBeenCalledWith("Bebidas", null);
  });

  it("categoria sem ligação não mexe em grupo nenhum", async () => {
    const { result } = await montar();
    await act(() => result.current.excluirCategoria("Comidas"));
    expect(setCategoriaGrupo).not.toHaveBeenCalled();
  });

  it("criar categoria exige o tipo e grava o grupo escolhido", async () => {
    const { result } = await montar();
    act(() => result.current.setCatNova("Drinks"));
    await act(() => result.current.criarCategoria());
    expect(setCategoriaGrupo).not.toHaveBeenCalled();
    expect(result.current.catNova).toBe("Drinks");
    act(() => result.current.setCatNovaTipo("2"));
    await act(() => result.current.criarCategoria());
    expect(setCategoriaGrupo).toHaveBeenCalledWith("Drinks", 2);
    expect(result.current.catNova).toBe("");
    expect(result.current.catNovaTipo).toBe("");
  });

  it("criar categoria do tipo Outro não liga a grupo nenhum", async () => {
    const { result } = await montar();
    act(() => { result.current.setCatNova("Adicionais"); result.current.setCatNovaTipo("outro"); });
    await act(() => result.current.criarCategoria());
    expect(setCategoriaGrupo).not.toHaveBeenCalled();
    expect(result.current.catNova).toBe("");
  });

  it("tipo da categoria: id do grupo, ou null sem ligação; trocar grava", async () => {
    const { result } = await montar();
    expect(result.current.tipoDaCategoria("Bebidas")).toBe("2");
    expect(result.current.tipoDaCategoria("Comidas")).toBeNull();
    expect(result.current.opcoesTipo.map(o => o.rotulo)).toEqual(["Comida", "Bebida", "Outro"]);
    await act(() => result.current.definirTipoCategoria("Comidas", "1"));
    expect(setCategoriaGrupo).toHaveBeenCalledWith("Comidas", 1);
    await act(() => result.current.definirTipoCategoria("Bebidas", "outro"));
    expect(setCategoriaGrupo).toHaveBeenCalledWith("Bebidas", null);
  });
});
