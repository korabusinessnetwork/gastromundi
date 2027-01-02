// @vitest-environment jsdom
// Rodada 231: o PDV rápido do celular pergunta à regra central (produtoVendavel),
// então o prato que a cozinha avisou que acabou não é oferecido nem entra no
// carrinho. Mostrar o prato travado, como na aba Pedido, é da tela dele.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, renderHook, act, waitFor, screen, fireEvent, within } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});
vi.mock("./useFinalizarPagamento", () => ({ useFinalizarPagamento: () => ({ finalizarPagamento: vi.fn() }) }));

import { setAppMock } from "@/test/mockApp";
import PdvModulo from "@/pages/mobile/modulos/pdv/PdvModulo";
import { usePdvCelular } from "./usePdvCelular";

const agora = new Date();
const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(agora);
const AVISO = { id: "a1", acabou_por: "Bea", acabou_em: agora.toISOString(), volta_em: null };
const SUCO = { id: 2, name: "Suco", price: 9, category: "Bebidas" };
const PUDIM = { id: 3, name: "Pudim", price: 14, category: "Sobremesas", acabou: AVISO };

const comCatalogo = (products) => setAppMock({
  caixaAberto: true, products, redeOnline: true,
  currentUser: { id: 1, username: "caixa1", name: "Caixa", role: "caixa", permissions: { pdv: true } },
});

beforeEach(() => {
  window.localStorage.clear();
  mockSupabase.current.reset();
  comCatalogo([SUCO, PUDIM]);
});

describe("PDV rápido do celular, prato que a cozinha avisou que acabou", () => {
  it("não é oferecido nem entra no carrinho", async () => {
    const { result } = renderHook(() => usePdvCelular({ onVoltar: vi.fn() }));
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("ok"));
    expect(result.current.produtosFiltrados.map((p) => p.name)).toEqual(["Suco"]);
    act(() => result.current.adicionar(PUDIM));
    act(() => result.current.adicionar(SUCO));
    expect(result.current.carrinho.map((i) => i.id)).toEqual([SUCO.id]);
  });
});

// Ajuste 2: a folha guarda o produto de quando abriu, e o aviso chega com ela
// aberta. O prato entrava no carrinho e era cobrado.
describe("PDV rápido do celular, o prato acaba com a folha de escolhas dele aberta", () => {
  const PIZZA = { id: 30, name: "Pizza grande", price: 0, category: "Pizzas", active: true };
  const CALABRESA = { id: 31, name: "Calabresa", price: 60, category: "Sabores", active: true };
  const daFolha = () => within(screen.getByRole("dialog", { name: "Pizza grande" }));
  const adicionar = () => fireEvent.click(daFolha().getByRole("button", { name: "Adicionar ao pedido" }));
  const carrinho = () => screen.queryByRole("heading", { name: "No carrinho" });

  async function abrirFolhaComSabor() {
    mockSupabase.current.setTableResult("grupos_escolha", {
      data: [{
        id: "g1", produto_id: 30, nome: "Sabor", minimo: 1, maximo: 1, origem: "lista", regra_preco: "maior", ordem: 0,
        grupo_escolha_itens: [{ id: "i1", produto_id: 31, preco_customizado: null, ordem: 0, ativo: true }],
      }],
      error: null,
    });
    comCatalogo([PIZZA, CALABRESA]);
    const { rerender } = render(<PdvModulo onVoltar={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("button", { name: /Pizza grande/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Pizza grande/ }));
    fireEvent.click(daFolha().getByRole("button", { name: "Calabresa" }));
    return (products) => { comCatalogo(products); rerender(<PdvModulo onVoltar={vi.fn()} />); };
  }

  it.each([
    ["que a cozinha avisou", [{ ...PIZZA, acabou: AVISO }, CALABRESA], `Pizza grande acabou. Bea avisou às ${hora}.`],
    ["que o dono desligou", [{ ...PIZZA, active: false }, CALABRESA], "Pizza grande não está mais à venda."],
    ["que saiu do cadastro", [CALABRESA], "Pizza grande não está mais à venda."],
  ])("o prato %s não entra no carrinho, e a folha diz por quê junto do botão", async (_qual, catalogo, frase) => {
    const chegarCatalogo = await abrirFolhaComSabor();
    chegarCatalogo(catalogo);
    adicionar();
    expect(daFolha().getByRole("alert")).toHaveTextContent(frase);
    expect(carrinho()).not.toBeInTheDocument();
  });

  it("voltando antes de fechar a folha, o mesmo botão adiciona", async () => {
    const chegarCatalogo = await abrirFolhaComSabor();
    chegarCatalogo([{ ...PIZZA, acabou: AVISO }, CALABRESA]);
    adicionar();
    expect(screen.getByText(/Pizza grande acabou/)).toBeInTheDocument();
    chegarCatalogo([PIZZA, CALABRESA]);
    expect(screen.queryByText(/Pizza grande acabou/)).not.toBeInTheDocument();
    adicionar();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(carrinho()).toBeInTheDocument();
  });
});
