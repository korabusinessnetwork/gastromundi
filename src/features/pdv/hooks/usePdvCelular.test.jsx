// @vitest-environment jsdom
//
// Rodada 199 (TD031): no PDV rápido do hub Mais do celular, o produto que no
// caixa pede sabor, ponto ou tamanho entrava no carrinho com um toque, sem a
// escolha e pelo preço base, e o carrinho juntava as linhas só pelo id do
// produto. É o mesmo defeito que a rodada 195 corrigiu na aba Pedido do garçom,
// e a correção reaproveita as mesmas peças: a carga com cópia guardada
// (useOpcoesDoCelular), o item montado pela regra do computador
// (montarItemProdutoEscolhas) e a identidade de item (mesmoItemDeVenda).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("./useFinalizarPagamento", () => ({
  useFinalizarPagamento: () => ({ finalizarPagamento: vi.fn(() => Promise.resolve()) }),
}));
// A carga dos combos e dos grupos de escolha é a mesma do PDV
// (useOpcoesDeVenda); aqui o teste decide o que ela devolve.
const listarCombosParaVenda = vi.hoisted(() => vi.fn());
const carregarTodosGrupos = vi.hoisted(() => vi.fn());
vi.mock("@/features/cardapio/dados/combos", async (original) => ({
  ...(await original()),
  listarCombosParaVenda: (...a) => listarCombosParaVenda(...a),
}));
vi.mock("@/features/cardapio/dados/gruposEscolha", async (original) => ({
  ...(await original()),
  carregarTodosGrupos: (...a) => carregarTodosGrupos(...a),
}));

import { setAppMock } from "@/test/mockApp";
import { guardarTokenDeTeste } from "@/test/sessaoDeTeste";
import { montarItemProdutoEscolhas } from "@/features/cardapio/regras/combos";
import { usePdvCelular } from "./usePdvCelular";

const SUCO = { id: 2, name: "Suco", price: 9, category: "Bebidas" };
const REFRI = { id: 10, name: "Refrigerante", price: 6, category: "Bebidas" };
const COCA = { id: 11, name: "Coca", price: 6, category: "Opções" };
const FANTA = { id: 12, name: "Fanta", price: 6, category: "Opções" };

const GRUPO_SABOR = {
  id: "g-sabor", nome: "Qual refrigerante?", minimo: 1, maximo: 1, origem: "lista",
  regraPreco: "soma", ordem: 0,
  itens: [{ produtoId: COCA.id, preco: 2 }, { produtoId: FANTA.id, preco: 0 }],
};
const gruposOk = () => ({ porProduto: { [REFRI.id]: [GRUPO_SABOR] }, porCombo: {}, error: null });
const falhaDeRede = () => ({ porProduto: {}, porCombo: {}, error: { message: "Failed to fetch" } });

/** Escolha no formato que a folha de escolhas devolve (o mesmo do computador). */
const escolha = (produto, preco) => ({
  produtoId: produto.id, nome: produto.name, qtd: 1, preco, grupoId: GRUPO_SABOR.id, regra: "soma",
});

const montar = () => renderHook(() => usePdvCelular({ onVoltar: vi.fn() }));
/** Monta e espera a carga das opções terminar bem. */
const montarCarregado = async () => {
  const r = montar();
  await waitFor(() => expect(r.result.current.cargaOpcoes).toBe("ok"));
  return r;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  listarCombosParaVenda.mockResolvedValue({ data: [], error: null });
  carregarTodosGrupos.mockResolvedValue(gruposOk());
  setAppMock({
    caixaAberto: true,
    products: [SUCO, REFRI, COCA, FANTA],
    currentUser: { id: 1, username: "caixa1", name: "Caixa", role: "caixa", permissions: { pdv: true } },
    redeOnline: true,
  });
});

describe("PDV rápido do celular, produto com escolha", () => {
  it("produto com grupo de escolha abre o seletor em vez de ir para o carrinho", async () => {
    const { result } = await montarCarregado();
    act(() => result.current.adicionar(REFRI));
    expect(result.current.carrinho).toEqual([]);
    expect(result.current.seletorEscolhas).toMatchObject({ produto: { id: REFRI.id }, grupos: [GRUPO_SABOR] });
  });

  it("confirmar as escolhas põe o item com o preço e a forma do computador", async () => {
    const { result } = await montarCarregado();
    act(() => result.current.adicionar(REFRI));
    const escolhas = [escolha(COCA, 2)];
    act(() => result.current.confirmarEscolhas(escolhas));

    expect(result.current.seletorEscolhas).toBeNull();
    expect(result.current.carrinho).toHaveLength(1);
    const item = result.current.carrinho[0];
    expect(item).toMatchObject({ ...montarItemProdutoEscolhas(REFRI, escolhas), qty: 1 });
    // Preço base 6 mais o acréscimo de 2 da Coca.
    expect(item.price).toBe(8);
    expect(item.combo.escolhas.map((e) => e.nome)).toEqual(["Coca"]);
    expect(result.current.total).toBe(8);
  });

  it("o mesmo produto com escolhas diferentes fica em linhas separadas, e escolhas iguais empilham", async () => {
    const { result } = await montarCarregado();
    for (const esc of [[escolha(COCA, 2)], [escolha(FANTA, 0)], [escolha(COCA, 2)]]) {
      act(() => result.current.adicionar(REFRI));
      act(() => result.current.confirmarEscolhas(esc));
    }
    expect(result.current.carrinho.map((i) => [i.combo.escolhas[0].nome, i.qty, i.price])).toEqual([
      ["Coca", 2, 8],
      ["Fanta", 1, 6],
    ]);
    expect(result.current.total).toBe(22);
    // O contador do cartão soma as linhas do mesmo produto.
    expect(result.current.qtdPorId[REFRI.id]).toBe(3);
  });

  it("produto com escolha não se junta com o mesmo produto sem escolha", async () => {
    // Grupo opcional: dá para adicionar sem escolher nada, pelo preço base.
    carregarTodosGrupos.mockResolvedValue({
      porProduto: { [REFRI.id]: [{ ...GRUPO_SABOR, minimo: 0 }] }, porCombo: {}, error: null,
    });
    const { result } = await montarCarregado();
    act(() => result.current.adicionar(REFRI));
    act(() => result.current.confirmarEscolhas([]));
    act(() => result.current.adicionar(REFRI));
    act(() => result.current.confirmarEscolhas([escolha(COCA, 2)]));
    expect(result.current.carrinho.map((i) => [i.combo.escolhas.length, i.qty, i.price])).toEqual([
      [0, 1, 6],
      [1, 1, 8],
    ]);
  });

  it("fechar o seletor não põe nada no carrinho", async () => {
    const { result } = await montarCarregado();
    act(() => result.current.adicionar(REFRI));
    act(() => result.current.fecharSeletorEscolhas());
    expect(result.current.seletorEscolhas).toBeNull();
    expect(result.current.carrinho).toEqual([]);
  });

  it("produto sem grupo continua entrando com um toque, sem seletor", async () => {
    const { result } = await montarCarregado();
    act(() => result.current.adicionar(SUCO));
    act(() => result.current.adicionar(SUCO));
    expect(result.current.seletorEscolhas).toBeNull();
    expect(result.current.carrinho).toHaveLength(1);
    expect(result.current.carrinho[0]).toMatchObject({ id: SUCO.id, price: 9, qty: 2 });
  });

  it("diz quais produtos pedem escolha, para o cartão mostrar o preço a partir de", async () => {
    const { result } = await montarCarregado();
    expect(result.current.temEscolhas(REFRI)).toBe(true);
    expect(result.current.temEscolhas(SUCO)).toBe(false);
  });
});

describe("PDV rápido do celular, opções que não carregaram", () => {
  it("enquanto as opções carregam, o toque não põe nada no carrinho", () => {
    carregarTodosGrupos.mockReturnValue(new Promise(() => {}));
    const { result } = montar();
    expect(result.current.cargaOpcoes).toBe("carregando");
    act(() => result.current.adicionar(REFRI));
    act(() => result.current.adicionar(SUCO));
    expect(result.current.carrinho).toEqual([]);
    expect(result.current.seletorEscolhas).toBeNull();
  });

  it("com a carga falhando e sem cópia guardada, nenhum produto entra, e tentar de novo libera", async () => {
    carregarTodosGrupos.mockResolvedValueOnce(falhaDeRede());
    const { result } = montar();
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("erro"));

    // Sem a carga não dá para saber quais produtos pedem escolha: nenhum entra.
    act(() => result.current.adicionar(REFRI));
    act(() => result.current.adicionar(SUCO));
    expect(result.current.carrinho).toEqual([]);
    expect(result.current.seletorEscolhas).toBeNull();

    act(() => result.current.tentarCarregarOpcoes());
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("ok"));
    act(() => result.current.adicionar(REFRI));
    expect(result.current.seletorEscolhas).toMatchObject({ produto: { id: REFRI.id } });
  });

  it("com a carga falhando e uma carga boa guardada no aparelho, vale a cópia", async () => {
    guardarTokenDeTeste();
    (await montarCarregado()).unmount(); // carga boa: fica guardada no aparelho

    carregarTodosGrupos.mockResolvedValue(falhaDeRede());
    const { result } = montar();
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("copia"));

    act(() => result.current.adicionar(SUCO));
    expect(result.current.carrinho).toEqual([expect.objectContaining({ id: SUCO.id, qty: 1 })]);
    act(() => result.current.adicionar(REFRI));
    expect(result.current.seletorEscolhas).toMatchObject({ produto: { id: REFRI.id }, grupos: [GRUPO_SABOR] });
  });
});

// Rodada 203 (TD033): a regra de vendável da aba Pedido do garçom
// (produtoVendavel, rodada 192) vale também no PDV rápido. A lista cortava só
// o produto desligado, oferecia insumo e item de produção, e o `adicionar`
// aceitava qualquer produto que chegasse a ele.
describe("PDV rápido do celular, só o que se vende (rodada 203, TD033)", () => {
  const FARINHA = { id: 30, name: "Farinha de trigo", price: 0, category: "Insumo", active: true };
  const MOLHO = { id: 31, name: "Molho da casa", price: 12, category: "Produção", active: true };
  const MASSA = { id: 32, name: "Massa fresca", price: 9, category: " producao ", active: true };
  const PUDIM = { id: 33, name: "Pudim", price: 8, category: "Sobremesas", active: false };

  beforeEach(() => {
    setAppMock({
      caixaAberto: true,
      products: [SUCO, FARINHA, MOLHO, MASSA, PUDIM],
      currentUser: { id: 1, username: "caixa1", name: "Caixa", role: "caixa", permissions: { pdv: true } },
      redeOnline: true,
    });
    // O item de produção com grupo também não pode abrir o seletor.
    carregarTodosGrupos.mockResolvedValue({ porProduto: { [MOLHO.id]: [GRUPO_SABOR] }, porCombo: {}, error: null });
  });

  it("insumo, item de produção e produto desligado não aparecem nem viram categoria", async () => {
    const { result } = await montarCarregado();
    expect(result.current.produtosFiltrados.map((p) => p.name)).toEqual(["Suco"]);
    expect(result.current.categorias).toEqual(["Todos", "Bebidas"]);
  });

  it("nem a busca acha insumo ou item de produção", async () => {
    const { result } = await montarCarregado();
    act(() => result.current.setBusca("molho"));
    expect(result.current.produtosFiltrados).toEqual([]);
  });

  it("insumo, item de produção e produto desligado não entram no carrinho nem abrem o seletor", async () => {
    const { result } = await montarCarregado();
    for (const p of [FARINHA, MOLHO, MASSA, PUDIM]) act(() => result.current.adicionar(p));
    expect(result.current.carrinho).toEqual([]);
    expect(result.current.seletorEscolhas).toBeNull();
  });

  it("o produto vendável continua entrando", async () => {
    const { result } = await montarCarregado();
    act(() => result.current.adicionar(SUCO));
    expect(result.current.carrinho.map((i) => [i.id, i.qty])).toEqual([[SUCO.id, 1]]);
  });
});
