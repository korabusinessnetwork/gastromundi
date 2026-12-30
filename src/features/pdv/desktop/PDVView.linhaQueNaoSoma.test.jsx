// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/**
 * Rodada 342, ajuste 3 (S-1 e B-1 da revisão de segurança). Pela API, o garçom grava na comanda uma linha que o
 * banco lê como zero e a tela não sabia somar: sem o preço, um elemento que não é objeto, uma quantidade acima
 * do que o navegador conta, uma quantidade em texto. A soma deixava de ser um número, o round2 a transformava
 * em zero, e a comanda de R$ 68,30 aparecia como "Receber R$ 0,00", com o botão aceso. O nulo derrubava a tela.
 */

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento: vi.fn(() => Promise.resolve({ ok: true })) }));

import { setAppMock } from "@/test/mockApp";
import PDVView from "./index";

const CERVEJA = { uid: "i1", id: 1, name: "Cerveja", price: 16.1, qty: 3 };
const BATATA = { uid: "i2", id: 2, name: "Batata", price: 20, qty: 1 };
const AGUA = { uid: "n1", id: 3, name: "Água", price: 0, qty: 1 };
/** Como o banco as devolve: 1e309 é um número para ele, e infinito para o navegador. */
const doBanco = (texto) => JSON.parse(texto);

let addSale;
beforeEach(() => {
  vi.clearAllMocks();
  addSale = vi.fn(() => Promise.resolve({ error: null }));
});

const clicar = (nome) => act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });

function montar(items) {
  setAppMock({
    caixaAberto: true, products: [], addSale,
    pending: [{ id: "c7", comanda: "7", mesa: "", garcom: "Bruno", status: "open", items, total: 68.3, created_at: new Date().toISOString() }],
  });
  render(<MemoryRouter><PDVView notify={vi.fn()} /></MemoryRouter>);
}
/** Da grade até a tela de receber, passando pelo cartão e pelo carrinho da comanda. */
async function ateReceber(items) {
  montar(items);
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "7" } });
  const cartao = screen.getByRole("button", { name: /Comanda 7/ }).textContent;
  fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
  const carrinho = document.querySelector(".cart-panel__total-valor").textContent;
  fireEvent.click(screen.getByRole("button", { name: /Finalizar comanda/ }));
  await clicar("Sim, finalizar");
  await clicar("Dinheiro");
  return { cartao, carrinho, total: document.querySelector(".checkout-view__total-valor").textContent };
}

describe("a linha que o banco lê e a tela não somava", () => {
  it.each([
    ["sem o preço", [CERVEJA, BATATA, { uid: "n1", id: 3, name: "Água", qty: 1 }]],
    ["que é uma lista", [CERVEJA, BATATA, []]],
    ["que é um número", [3, CERVEJA, BATATA]],
    ["que é nula", [null, CERVEJA, BATATA, null]],
    ["com a quantidade em texto, na frente de outra igual", [{ ...CERVEJA, uid: "n1", qty: "0.0" }, CERVEJA, BATATA]],
    ["duas vezes, com a quantidade em texto", [CERVEJA, BATATA, { ...AGUA, qty: "1.0" }, { ...AGUA, uid: "n2", qty: "1.0" }]],
  ])("%s: a comanda continua valendo o que valia, da grade até a venda", async (_caso, items) => {
    const { cartao, carrinho, total } = await ateReceber(items);
    expect(cartao).toContain("R$ 68,30");
    expect([carrinho, total]).toEqual(["R$ 68,30", "R$ 68,30"]);
    await clicar(/^✓ Receber R\$ 68,30/);
    expect(addSale).toHaveBeenCalledWith(expect.objectContaining({ subtotal: 68.3, total: 68.3 }));
  });

  it("a quantidade em texto também não emenda na contagem dos itens", async () => {
    await ateReceber([{ ...CERVEJA, uid: "n1", qty: "0.0" }, CERVEJA, BATATA]);
    expect(screen.getByText(/Comanda 7 · 4 itens/)).toBeInTheDocument();
    expect(screen.getByText("×3")).toBeInTheDocument();
  });

  it("com um elemento nulo na comanda, a janela de transferir abre só com os itens dela", async () => {
    montar([null, CERVEJA, 3, BATATA]);
    fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
    await clicar("Transferir");
    expect([...document.querySelectorAll(".pdv__transfer-item-nome")].map((n) => n.textContent)).toEqual(["Cerveja", "Batata"]);
  });

  it("a venda grava só o que é linha da comanda", async () => {
    await ateReceber([null, CERVEJA, BATATA, []]);
    await clicar(/^✓ Receber/);
    expect(addSale.mock.calls[0][0].items).toEqual([CERVEJA, BATATA]);
  });

  it.each([
    ["a quantidade", doBanco('{"uid":"n1","id":3,"name":"Água","price":0,"qty":1e309}')],
    ["o preço", doBanco('{"uid":"n1","id":3,"name":"Água","price":1e309,"qty":1}')],
    ["o preço, que nem número é", { ...AGUA, price: "abc" }],
  ])("%s que não dá para contar: o Receber fica travado, a tela diz qual é o item, e nada é cobrado", async (_caso, linha) => {
    const { carrinho, total } = await ateReceber([CERVEJA, BATATA, linha]);
    // Nem zero, nem a conta sem ele: sem o item lido, não há total para mostrar.
    expect([carrinho, total]).toEqual(["—", "—"]);
    const receber = screen.getByRole("button", { name: /^✓ Receber/ });
    expect(receber).toBeDisabled();
    expect(receber).not.toHaveTextContent("R$");
    expect(screen.getByText(/^Não dá para receber: o preço ou a quantidade de “Água” não é um número\./)).toBeInTheDocument();
    fireEvent.click(receber);
    expect(addSale).not.toHaveBeenCalled();
    // Não há conta para levar ao cliente.
    expect(screen.getByRole("button", { name: /Imprimir conta/ })).toBeDisabled();
  });
});
