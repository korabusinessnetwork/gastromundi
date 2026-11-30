// @vitest-environment jsdom
// Ao voltar para o app, o catálogo (produtos e tipos das categorias do Radar)
// é lido de novo: essas tabelas não chegam em tempo real.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";

const produtos = { data: [], error: null };
const grupos = { data: [], error: null };
const catGrupos = { data: [], error: null };
let usuario = { username: "ana" };

vi.mock("./SessaoContext", () => ({ useSessao: () => ({ currentUser: usuario }) }));
vi.mock("./OfflineContext", () => ({ useOffline: () => ({ enfileirarOffline: vi.fn() }) }));
vi.mock("@/features/estoque/dados/saldos", () => ({
  listarSaldos: vi.fn(), garantirLinhaDeSaldo: vi.fn(), gravarSaldo: vi.fn(), gravarMinimo: vi.fn(),
  baixarEstoqueNoBanco: vi.fn(), entradaEstoqueNoBanco: vi.fn(), baixarEstoqueSubprodutoNoBanco: vi.fn(),
  assinarSaldos: () => () => {},
}));
vi.mock("@/features/cardapio/dados/produtos", () => ({
  listarProdutos: vi.fn(async () => produtos), criarProduto: vi.fn(), atualizarProduto: vi.fn(), excluirProduto: vi.fn(),
}));
vi.mock("@/features/cardapio/dados/gruposCategoria", () => ({
  listarGruposCategoria: vi.fn(async () => grupos), listarCategoriaGrupos: vi.fn(async () => catGrupos),
  removerGrupoDaCategoria: vi.fn(), definirGrupoDaCategoria: vi.fn(),
}));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));

import { CatalogoProvider, useCatalogoCarga } from "./CatalogoProvider";
import { useCatalogo } from "./CatalogoContext";

let visto;
function Espiao() {
  const carga = useCatalogoCarga();
  visto = { ...useCatalogo(), carga };
  return null;
}

async function voltarParaOApp(ms = 2 * 60 * 1000) {
  vi.setSystemTime(Date.now() + ms);
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  await act(async () => {});
}

describe("CatalogoProvider, catálogo lido de novo ao voltar para o app", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    usuario = { username: "ana" };
    produtos.data = []; grupos.data = []; catGrupos.data = [];
  });
  afterEach(() => vi.useRealTimers());

  it("traz produtos e tipos das categorias corrigidos em outro aparelho", async () => {
    render(<CatalogoProvider><Espiao /></CatalogoProvider>);
    act(() => {
      visto.carga.definirProdutos([{ id: 4, name: "Suco", category: "Sem Categoria" }]);
      visto.carga.definirGruposCategoria([{ id: 2, nome: "bebida" }]);
      visto.carga.definirCategoriaGrupos([]);
    });
    produtos.data = [{ id: 4, name: "Suco", category: "Drinks" }];
    grupos.data = [{ id: 2, nome: "bebida" }];
    catGrupos.data = [{ category: "Drinks", grupo_id: 2 }];
    await voltarParaOApp();
    expect(visto.products[0].category).toBe("Drinks");
    expect(visto.categoriaGrupoMap).toEqual({ Drinks: "bebida" });
  });

  it("resposta vazia não apaga o que está na tela", async () => {
    render(<CatalogoProvider><Espiao /></CatalogoProvider>);
    act(() => visto.carga.definirProdutos([{ id: 4, name: "Suco", category: "Drinks" }]));
    await voltarParaOApp();
    expect(visto.products).toHaveLength(1);
  });

  it("sem ninguém logado não busca nada", async () => {
    usuario = null;
    const { listarProdutos } = await import("@/features/cardapio/dados/produtos");
    listarProdutos.mockClear();
    render(<CatalogoProvider><Espiao /></CatalogoProvider>);
    await voltarParaOApp();
    expect(listarProdutos).not.toHaveBeenCalled();
  });
});
