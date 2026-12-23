// @vitest-environment jsdom
// Editar um produto podia apagar as opções de escolha dele (sabor, ponto da
// carne). Salvar regrava os grupos inteiros (apaga e grava a lista), e a lista
// começava vazia: se a carga falhasse, ou se a pessoa salvasse antes de ela
// chegar, a lista vazia ia para o banco e as escolhas sumiam. Agora salvar
// espera a carga dar certo, e a resposta de um produto aberto antes não
// preenche o produto aberto depois.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const addProduct = vi.fn(async (p) => ({ data: { id: p.id }, error: null }));
const updateProduct = vi.fn(async () => ({ error: null }));
const carregarGruposDoProduto = vi.fn();
const salvarGrupos = vi.fn(async () => ({ error: null }));

vi.mock("@/context/AppContext", () => ({
  useSessao: () => ({ currentUser: { username: "dono", role: "dono" }, loading: false }),
  useOffline: () => ({ aindaComQuemPediu: () => true }),
  useCatalogo: () => ({
    products: [], addProduct, updateProduct, removeProduct: vi.fn(),
    categoriaGrupos: [], setCategoriaGrupo: vi.fn(), gruposCategoria: [],
  }),
}));
vi.mock("@/features/cardapio/dados/categorias", () => ({
  lerCategoriasExtra: async () => ({ data: [], error: null }),
  mudarCategoriasExtra: async ({ mudar }) => ({ data: mudar([]), error: null }),
}));
vi.mock("@/features/estoque/dados/unidadesMedida", () => ({ listarUnidadesMedida: async () => ({ data: [], error: null }) }));
vi.mock("@/features/cardapio/dados/gruposEscolha", () => ({
  carregarGruposDoProduto: (...a) => carregarGruposDoProduto(...a),
  salvarGrupos: (...a) => salvarGrupos(...a),
}));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));

import { useProdutos } from "./useProdutos";

const PIZZA = { id: "p1", name: "Pizza", price: 40, category: "Pizzas", unidade_estoque: "un" };
const BURGER = { id: "p2", name: "Burger", price: 30, category: "Lanches", unidade_estoque: "un" };
const GRUPO_PIZZA = { nome: "Sabor", min: 1, max: 1, itens: [] };
const GRUPO_BURGER = { nome: "Ponto da carne", min: 1, max: 1, itens: [] };

/** Promessa que o teste resolve na hora que quiser. */
function adiada() {
  let resolver;
  const promessa = new Promise((r) => { resolver = r; });
  return { promessa, resolver };
}

async function montar() {
  const r = renderHook(() => useProdutos());
  await waitFor(() => expect(r.result.current.catExtraCarregado).toBe(true));
  return r;
}

beforeEach(() => {
  addProduct.mockClear();
  updateProduct.mockClear();
  salvarGrupos.mockClear();
  carregarGruposDoProduto.mockReset();
});

describe("useProdutos, editar produto não apaga as opções de escolha", () => {
  it("carga que falha trava o salvar e não regrava os grupos", async () => {
    carregarGruposDoProduto.mockResolvedValue({ data: [], error: { message: "network error" } });
    const { result } = await montar();

    act(() => result.current.abrirEditar(PIZZA));
    await waitFor(() => expect(result.current.cargaGrupos).toBe("erro"));

    await act(() => result.current.salvar());
    expect(salvarGrupos).not.toHaveBeenCalled();
    expect(updateProduct).not.toHaveBeenCalled();
    expect(result.current.modal).toBe("editar");
  });

  it("carga que rejeita também vira erro, sem ficar carregando para sempre", async () => {
    carregarGruposDoProduto.mockRejectedValue(new Error("offline"));
    const { result } = await montar();

    act(() => result.current.abrirEditar(PIZZA));
    await waitFor(() => expect(result.current.cargaGrupos).toBe("erro"));
  });

  it("durante a carga o salvar não faz nada", async () => {
    const { promessa, resolver } = adiada();
    carregarGruposDoProduto.mockReturnValue(promessa);
    const { result } = await montar();

    act(() => result.current.abrirEditar(PIZZA));
    expect(result.current.cargaGrupos).toBe("carregando");

    await act(() => result.current.salvar());
    expect(salvarGrupos).not.toHaveBeenCalled();
    expect(updateProduct).not.toHaveBeenCalled();

    await act(async () => resolver({ data: [GRUPO_PIZZA], error: null }));
    expect(result.current.cargaGrupos).toBe("ok");
  });

  it("carga certa libera e salva com os grupos que vieram do banco", async () => {
    carregarGruposDoProduto.mockResolvedValue({ data: [GRUPO_PIZZA], error: null });
    const { result } = await montar();

    act(() => result.current.abrirEditar(PIZZA));
    await waitFor(() => expect(result.current.cargaGrupos).toBe("ok"));

    await act(() => result.current.salvar());
    expect(updateProduct).toHaveBeenCalledTimes(1);
    expect(salvarGrupos).toHaveBeenCalledWith({ produtoId: "p1", grupos: [GRUPO_PIZZA] });
    expect(result.current.modal).toBe(null);
  });

  it("produto novo salva na hora, sem esperar carga nenhuma", async () => {
    const { result } = await montar();

    act(() => result.current.abrirNovo());
    expect(result.current.cargaGrupos).toBe("ok");
    act(() => {
      result.current.setField("name", "Suco");
      result.current.setField("price", "8");
      result.current.setField("category", "Bebidas");
      result.current.setField("unidade_estoque", "un");
    });

    await act(() => result.current.salvar());
    expect(carregarGruposDoProduto).not.toHaveBeenCalled();
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(salvarGrupos).toHaveBeenCalledTimes(1);
  });

  it("insumo e item de produção não esperam carga de opções", async () => {
    const { result } = await montar();

    act(() => result.current.abrirEditar({ ...PIZZA, name: "Farinha", category: "Insumo" }));
    expect(result.current.cargaGrupos).toBe("ok");
    await act(() => result.current.salvar());
    expect(updateProduct).toHaveBeenCalledTimes(1);

    act(() => result.current.abrirEditar({ ...PIZZA, name: "Molho", category: "Produção" }));
    expect(result.current.cargaGrupos).toBe("ok");
    await act(() => result.current.salvar());
    expect(updateProduct).toHaveBeenCalledTimes(2);

    expect(carregarGruposDoProduto).not.toHaveBeenCalled();
    expect(salvarGrupos).not.toHaveBeenCalled();
  });

  it("resposta atrasada do produto aberto antes não preenche o produto aberto depois", async () => {
    const a = adiada();
    const b = adiada();
    carregarGruposDoProduto.mockImplementation((id) => (id === "p1" ? a.promessa : b.promessa));
    const { result } = await montar();

    act(() => result.current.abrirEditar(PIZZA));
    act(() => result.current.abrirEditar(BURGER));
    await act(async () => b.resolver({ data: [GRUPO_BURGER], error: null }));
    await act(async () => a.resolver({ data: [GRUPO_PIZZA], error: null }));

    expect(result.current.cargaGrupos).toBe("ok");
    expect(result.current.grupos).toEqual([GRUPO_BURGER]);
  });

  it("erro atrasado do produto aberto antes não trava o produto aberto depois", async () => {
    const a = adiada();
    const b = adiada();
    carregarGruposDoProduto.mockImplementation((id) => (id === "p1" ? a.promessa : b.promessa));
    const { result } = await montar();

    act(() => result.current.abrirEditar(PIZZA));
    act(() => result.current.abrirEditar(BURGER));
    await act(async () => b.resolver({ data: [GRUPO_BURGER], error: null }));
    await act(async () => a.resolver({ data: [], error: { message: "timeout" } }));

    expect(result.current.cargaGrupos).toBe("ok");
  });
});
