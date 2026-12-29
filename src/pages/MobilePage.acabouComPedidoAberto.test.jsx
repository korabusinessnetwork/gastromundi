// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/**
 * Rodada 316 (decisão do dono, "Travar no celular"), a tela do garçom com o pedido aberto: a
 * cozinha avisa que o produto acabou, e a pessoa lê o motivo no item, com o Tirar do pedido ao
 * lado, sem ter recarregado nada. As contas estão em useMobilePage.acabouComPedidoAberto.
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
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));
vi.mock("@/features/cardapio/dados/gruposEscolha", async (original) => ({
  ...(await original()),
  carregarTodosGrupos: () => Promise.resolve({ porProduto: {}, porCombo: {}, error: null }),
}));
vi.mock("@/features/comandas/dados/comandas", async (original) => ({
  ...(await original()),
  buscarComandaAbertaPorNumero: () => Promise.resolve({ data: null, error: null }),
}));

import { setAppMock } from "@/test/mockApp";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";
import MobilePage from "./MobilePage";

const LOJA = "aaaaaaaa-0000-0000-0000-000000000001";
const ANA = { id: 1, name: "Ana Souza", username: "ana", role: "garcom", auth_id: "auth-ana", permissions: {} };
const CERVEJA = { id: 1, name: "Cerveja", price: 16, category: "Bebidas", active: true };
const PAO = { id: 2, name: "Pão", price: 8, category: "Padaria", active: true };
const PAO_ACABOU = { ...PAO, acabou: { acabou_por: "Bea", acabou_em: new Date().toISOString() } };

let addPending, updatePending, tela;
const app = (products) => setAppMock({
  caixaAberto: true, loading: false, pending: [], products, sales: [], currentUser: ANA, addPending, updatePending,
});
async function abrir() {
  guardarTokenDeTeste(tokenDe({ tenantId: LOJA, authId: ANA.auth_id }));
  app([CERVEJA, PAO]);
  tela = render(<MemoryRouter><MobilePage /></MemoryRouter>);
  await act(async () => {});
}
/** O cardápio muda com a tela aberta: o aviso da cozinha chega na hora, o resto quando o app relê. */
const mudar = async (...products) => {
  app(products);
  tela.rerender(<MemoryRouter><MobilePage /></MemoryRouter>);
  await act(async () => {});
};
const clicar = (nome, dentro = screen) => act(async () => { fireEvent.click(dentro.getByRole("button", { name: nome })); });
const folha = (nome) => within(screen.getByRole("dialog", { name: nome }));
const digitar = (numero, lancar) => clicar(numero, within(lancar.getByRole("group", { name: "Teclado numérico da comanda" })));
const lancados = () => updatePending.mock.calls.flatMap(([, p]) => p.items ?? []).map((i) => `${i.qty}x ${i.name} ${i.price}`);
const LINHA = "O cardápio mudou: confira o carrinho antes de lançar.";

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  addPending = vi.fn(() => Promise.resolve({ error: null }));
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
});
afterEach(() => { vi.restoreAllMocks(); });

describe("MobilePage, o produto acaba com o pedido aberto", () => {
  it("no carrinho aberto, o item ganha o motivo e o Tirar do pedido, o Lançar pedido espera, e o resto vai", async () => {
    await abrir();
    await clicar(/^Cerveja/);
    await clicar(/^Pão/);
    expect(screen.queryByText(LINHA)).toBeNull();
    await clicar("Abrir carrinho do pedido");
    const carrinho = folha("Carrinho");
    expect(carrinho.getByRole("button", { name: "Lançar pedido" })).toBeEnabled();

    await mudar(CERVEJA, PAO_ACABOU);
    expect(screen.getByText(LINHA)).toBeInTheDocument();
    expect(carrinho.getByText(/^Pão acabou\. Bea avisou às \d\d:\d\d\.$/)).toBeInTheDocument();
    expect(carrinho.getByText("Para lançar, tire do pedido o item que não pode ir.")).toBeInTheDocument();
    expect(carrinho.queryByRole("button", { name: "Aumentar quantidade de Pão" })).toBeNull();
    expect(carrinho.getByRole("button", { name: "Lançar pedido" })).toBeDisabled();

    await clicar("Tirar do pedido: Pão", carrinho);
    expect(screen.queryByText(LINHA)).toBeNull();
    await clicar("Lançar pedido", carrinho);
    await digitar("7", folha("Lançar Pedido"));
    await clicar("Criar e Lançar", folha("Lançar Pedido"));
    expect(lancados()).toEqual(["1x Cerveja 16"]);
  });

  it("com o lançamento já aberto e a comanda digitada, os dois botões esperam e o motivo vem antes do teclado", async () => {
    await abrir();
    await clicar(/^Cerveja/);
    await clicar(/^Pão/);
    await clicar("Abrir carrinho do pedido");
    await clicar("Lançar pedido", folha("Carrinho"));
    const lancar = folha("Lançar Pedido");
    await digitar("7", lancar);
    expect(lancar.getByRole("button", { name: "Criar e Lançar" })).toBeEnabled();

    await mudar(CERVEJA, PAO_ACABOU);
    const porque = lancar.getByText(/^Pão acabou\. Bea avisou /);
    expect(porque.compareDocumentPosition(lancar.getByRole("button", { name: "Editar número da comanda" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(lancar.getByRole("button", { name: "Criar e Lançar" })).toBeDisabled();
    expect(lancar.getByRole("button", { name: /Deixar em espera/ })).toBeDisabled();

    // Tirado ali mesmo, a comanda digitada continua: o resto do pedido é dela.
    await clicar("Tirar do pedido", lancar);
    await clicar("Criar e Lançar", lancar);
    expect(addPending.mock.calls.map(([o]) => o.comanda)).toEqual(["7"]);
    expect(lancados()).toEqual(["1x Cerveja 16"]);
  });

  // Ajuste da revisão (segurança A-2): tirado o item, a quantidade sumia, e o garçom monta de novo de cabeça.
  it("no lançamento, o item que trava diz quantos eram, e o aviso de tirar repete", async () => {
    await abrir();
    await clicar(/^Cerveja/);
    for (let n = 0; n < 3; n += 1) await clicar(/^\d*\s?Pão/);
    await clicar("Abrir carrinho do pedido");
    await clicar("Lançar pedido", folha("Carrinho"));
    await mudar(CERVEJA, PAO_ACABOU);
    const lancar = folha("Lançar Pedido");
    expect(lancar.getByText(/^3× Pão: Pão acabou\. Bea avisou às \d\d:\d\d\.$/)).toBeInTheDocument();
    await clicar("Tirar do pedido", lancar);
    expect(screen.getByRole("status")).toHaveTextContent("3× Pão saiu do pedido.");
  });

  it("na espera feita agora, a tela aponta a comanda, a lista diz o motivo, e ela fica enquanto a outra vai", async () => {
    await abrir();
    for (const [produto, comanda] of [[/^Cerveja/, "7"], [/^Pão/, "9"]]) {
      await clicar(produto);
      await clicar("Abrir carrinho do pedido");
      await clicar("Lançar pedido", folha("Carrinho"));
      await digitar(comanda, folha("Lançar Pedido"));
      await clicar(/Deixar em espera/, folha("Lançar Pedido"));
    }
    await mudar(CERVEJA, PAO_ACABOU);
    expect(screen.getByText("O cardápio mudou: confira a Comanda 9 antes de enviar.")).toBeInTheDocument();
    await clicar(/Revisar e enviar/);
    const lista = folha("Pedidos em espera");
    expect(lista.getByText(/^Pão acabou\. Bea avisou /)).toBeInTheDocument();
    await clicar("Enviar todos (2)", lista);
    expect(lancados()).toEqual(["1x Cerveja 16"]);
    expect(lista.getByText("Tire do pedido o que não pode ir e envie de novo.")).toBeInTheDocument();
    await clicar("Tirar do pedido da Comanda 9", lista);
    expect(screen.getByRole("status")).toHaveTextContent("Pão saiu do pedido da Comanda 9, e não sobrou nada nele.");
    expect(screen.queryByRole("button", { name: /Revisar e enviar/ })).toBeNull();
    expect(updatePending).toHaveBeenCalledTimes(1);
  });

  it("o preço que muda com o carrinho aberto já vale, com o de antes escrito no item, e não trava", async () => {
    await abrir();
    await clicar(/^Cerveja/);
    await clicar("Abrir carrinho do pedido");
    await mudar({ ...CERVEJA, price: 18 }, PAO);
    const carrinho = folha("Carrinho");
    expect(carrinho.getByText("R$ 18,00 cada")).toBeInTheDocument();
    expect(carrinho.getByText("Mudou de preço, era R$ 16,00.")).toBeInTheDocument();
    await clicar("Lançar pedido", carrinho);
    await digitar("7", folha("Lançar Pedido"));
    await clicar("Criar e Lançar", folha("Lançar Pedido"));
    expect(lancados()).toEqual(["1x Cerveja 18"]);
  });

  it("sem nada mudado, montar e lançar são os toques de sempre, sem linha nenhuma", async () => {
    await abrir();
    await clicar(/^Cerveja/);
    await mudar({ ...CERVEJA }, { ...PAO });
    expect(screen.queryByText(/O cardápio mudou/)).toBeNull();
    await clicar("Abrir carrinho do pedido");
    expect(folha("Carrinho").queryByText(/preço|venda|acabou/)).toBeNull();
    expect(folha("Carrinho").getByRole("button", { name: "Lançar pedido" })).toBeEnabled();
  });
});
