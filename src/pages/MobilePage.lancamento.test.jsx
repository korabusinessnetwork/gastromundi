// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, within, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/**
 * Run 3 (mesas e comandas) — lançamento pelo Palm (celular do garçom).
 *
 * Dois furos fechados aqui:
 *  - a gravação dos itens não checava `error`: o garçom via "Pedido enviado com
 *    sucesso", o carrinho era limpo e a cozinha nunca recebia o papel. Na fila
 *    de esperas era pior: a espera saía da fila como enviada, para sempre.
 *  - o total era somado inline com `qty || 0` e sem excluir item cancelado: a
 *    mesma comanda tinha um total no celular e outro no PDV.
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
const buscarAberta = vi.hoisted(() => vi.fn());
vi.mock("@/features/comandas/dados/comandas", async (original) => ({
  ...(await original()),
  buscarComandaAbertaPorNumero: buscarAberta,
}));
vi.mock("@/hooks/useTravaComanda", () => ({
  useTravaComanda: () => ({ bloqueio: null }),
}));

import { setAppMock } from "@/test/mockApp";
import MobilePage from "./MobilePage";

const CERVEJA = { id: 1, name: "Cerveja", price: 16.1, category: "Bebidas" };
const RODIZIO_CANCELADO = {
  uid: "u9", id: 9, name: "Rodízio", price: 99, qty: 1,
  cancelado: true, motivoCancelamento: "erro do garçom", canceladoPor: "Ana",
};

let updatePending, addPending, addLancada;

beforeEach(() => {
  vi.clearAllMocks();
  // O caminho de erro loga com console.error de propósito; só não polui a saída.
  vi.spyOn(console, "error").mockImplementation(() => {});
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  addPending    = vi.fn(() => Promise.resolve({ error: null }));
  addLancada    = vi.fn();
  buscarAberta.mockResolvedValue({ data: null, error: null });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const comandaSete = (items) => ({
  id: "ORDEM7", comanda: "7", mesa: "", apelido: null, status: "open",
  items, total: 0, garcom: "Bruno", created_at: new Date().toISOString(),
});

async function montar(pending) {
  setAppMock({
    caixaAberto: true, loading: false, pending, products: [CERVEJA], sales: [],
    updatePending, addPending, addLancada,
  });
  render(<MemoryRouter><MobilePage /></MemoryRouter>);
  // Rodada 195: o cardápio só libera o toque depois que as opções de escolha
  // carregaram (senão o produto que pede sabor sairia sem perguntar).
  await waitFor(() => expect(screen.getByRole("button", { name: /Cerveja/ })).toBeEnabled());
}

/** Toca no cartão do produto `vezes` vezes (uma linha só, qty acumulada). */
function adicionarAoCarrinho(vezes) {
  const cartao = screen.getByRole("button", { name: /Cerveja/ });
  for (let i = 0; i < vezes; i++) fireEvent.click(cartao);
}

/** Abre o carrinho e vai para a folha de lançamento. */
function abrirLancamento() {
  fireEvent.click(screen.getByRole("button", { name: "Abrir carrinho do pedido" }));
  fireEvent.click(screen.getByRole("button", { name: "Lançar pedido" }));
}

/** Digita o número no teclado da comanda. */
function digitarComanda(numero) {
  const teclado = screen.getByRole("group", { name: "Teclado numérico da comanda" });
  for (const d of String(numero)) {
    fireEvent.click(within(teclado).getByRole("button", { name: d }));
  }
}

const clicar = async (nome) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: nome }));
  });
};

describe("MobilePage, lançamento pelo Palm", () => {
  it("lançamento que falha avisa o erro e não diz que foi enviado", async () => {
    updatePending.mockResolvedValue({ error: { message: "rede caiu" } });
    await montar([comandaSete([])]);

    adicionarAoCarrinho(1);
    abrirLancamento();
    digitarComanda("7");
    await clicar("Adicionar à Comanda");

    expect(screen.getByRole("alert")).toHaveTextContent("Erro ao lançar. Tente de novo.");
    expect(screen.queryByText(/Pedido enviado com sucesso/)).not.toBeInTheDocument();
    // O carrinho continua cheio: o garçom pode tentar de novo sem redigitar.
    expect(screen.getByRole("button", { name: "Abrir carrinho do pedido" }))
      .toHaveTextContent("1 item");
    // E a comanda não entra na lista de "já lançadas" da grade.
    expect(addLancada).not.toHaveBeenCalled();
  });

  // Rodada 348: a recusa vem do provedor com a frase dela. "Tente de novo" faria a pessoa repetir à toa (ajuste 1 da rodada 347).
  it("a recusa pela mensalidade em atraso sai com a frase dela, ao lançar e ao enviar a espera", async () => {
    const message = "O sistema está bloqueado pela mensalidade, e o pedido não foi lançado. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";
    updatePending.mockResolvedValue({ error: { code: "mensalidade_atrasada", message } });
    await montar([comandaSete([])]);

    adicionarAoCarrinho(1);
    abrirLancamento();
    digitarComanda("7");
    await clicar("Adicionar à Comanda");
    expect(screen.getByRole("alert").textContent).toBe(message);

    await clicar(/Deixar em espera/);
    await clicar(/1 pedido em espera/);
    await clicar(/Enviar todos/);
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it("espera que falha continua na fila com o erro, em vez de sair como enviada", async () => {
    updatePending.mockResolvedValue({ error: { message: "rede caiu" } });
    await montar([comandaSete([])]);

    adicionarAoCarrinho(1);
    abrirLancamento();
    digitarComanda("7");
    fireEvent.click(screen.getByRole("button", { name: /Deixar em espera/ }));

    fireEvent.click(screen.getByRole("button", { name: /1 pedido em espera/ }));
    await clicar(/Enviar todos/);

    expect(screen.getByText("Erro ao enviar. Tente de novo.")).toBeInTheDocument();
    expect(screen.queryByText(/comanda\(s\) enviada\(s\)/)).not.toBeInTheDocument();
  });

  it("o total gravado ignora item cancelado e vem arredondado", async () => {
    await montar([comandaSete([RODIZIO_CANCELADO])]);

    adicionarAoCarrinho(3);
    abrirLancamento();
    digitarComanda("7");
    await clicar("Adicionar à Comanda");

    const [id, mudancas] = updatePending.mock.calls[0];
    expect(id).toBe("ORDEM7");
    expect(mudancas.items).toHaveLength(2);
    // 16.1 × 3 = 48.300000000000004 sem arredondar; o Rodízio cancelado de
    // R$ 99 não entra; e `qty` sempre vale ao menos 1.
    expect(mudancas.total).toBe(48.3);
  });

  it("número já aberto em outro aparelho recebe os itens, sem nascer uma segunda comanda (D-09)", async () => {
    const PAO = { uid: "u-pao", id: 2, name: "Pão", price: 8, qty: 1 };
    buscarAberta.mockResolvedValue({ data: comandaSete([PAO]), error: null });
    await montar([]); // este celular ainda não viu a comanda 7

    adicionarAoCarrinho(1);
    abrirLancamento();
    digitarComanda("7");
    await clicar("Criar e Lançar");

    expect(addPending).not.toHaveBeenCalled();
    expect(updatePending).toHaveBeenCalledTimes(1);
    const [id, patch, opcoes] = updatePending.mock.calls[0];
    expect(id).toBe("ORDEM7");
    expect(patch.items.map((i) => i.name)).toEqual(["Pão", "Cerveja"]);
    expect(opcoes).toEqual({ baseItems: [PAO] });
  });

  it("sem resposta do banco, a comanda nova nasce como antes", async () => {
    buscarAberta.mockRejectedValue(new Error("sem rede"));
    await montar([]);

    adicionarAoCarrinho(1);
    abrirLancamento();
    digitarComanda("7");
    await clicar("Criar e Lançar");

    expect(addPending).toHaveBeenCalledTimes(1);
  });
});
