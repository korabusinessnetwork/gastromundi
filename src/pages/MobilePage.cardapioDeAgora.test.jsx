// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/**
 * Rodada 315 (TD102), a tela do celular com o pedido que voltou do aparelho e o cardápio
 * que mudou nesse meio tempo: o que a pessoa lê, onde, e o que ela pode fazer.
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
const carregarTodosGrupos = vi.hoisted(() => vi.fn());
vi.mock("@/features/cardapio/dados/gruposEscolha", async (original) => ({
  ...(await original()),
  carregarTodosGrupos: (...a) => carregarTodosGrupos(...a),
}));
vi.mock("@/features/comandas/dados/comandas", async (original) => ({
  ...(await original()),
  buscarComandaAbertaPorNumero: () => Promise.resolve({ data: null, error: null }),
}));

import { setAppMock } from "@/test/mockApp";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";
import { chaveDoCarrinho } from "@/features/comandas/dados/carrinhoGuardado";
import { chaveDasEsperas } from "@/features/comandas/dados/esperasGuardadas";
import MobilePage from "./MobilePage";

const LOJA = "aaaaaaaa-0000-0000-0000-000000000001";
const ANA = { id: 1, name: "Ana Souza", username: "ana", role: "garcom", auth_id: "auth-ana", permissions: {} };
const DONO = { tenant: LOJA, conta: ANA.auth_id };
// O cardápio de agora: a cerveja subiu de 16 para 18, e o pão saiu da venda.
const CERVEJA = { id: 1, name: "Cerveja", price: 18, category: "Bebidas", active: true };
const PAO = { id: 2, name: "Pão", price: 8, category: "Padaria", active: false };
const cerveja = { id: 1, name: "Cerveja", price: 16, qty: 2 };
const pao = { id: 2, name: "Pão", price: 8, qty: 1 };

let logout, addPending, updatePending;
const guardar = (chave, conteudo) => window.localStorage.setItem(chave, JSON.stringify({ __tenant: LOJA, __conta: ANA.auth_id, salvoEm: Date.now(), ...conteudo }));
const guardarCarrinho = (itens, marcas = {}) => guardar(chaveDoCarrinho(DONO), { carrinho: { guardadoEm: Date.now(), itens, ...marcas } });
const guardarEsperas = (...esperas) => guardar(chaveDasEsperas(DONO), {
  esperas: esperas.map(([comanda, items, extra]) => ({ comanda, mesa: "", apelido: "", guardadaEm: Date.now(), items, ...extra })),
});

const app = (extra = {}) => setAppMock({
  caixaAberto: true, loading: false, pending: [], products: [CERVEJA, PAO], sales: [], currentUser: ANA,
  logout, addPending, updatePending, ...extra,
});
async function abrir(extra = {}) {
  guardarTokenDeTeste(tokenDe({ tenantId: LOJA, authId: ANA.auth_id }));
  app(extra);
  const tela = render(<MemoryRouter><MobilePage /></MemoryRouter>);
  await act(async () => {});
  return tela;
}
const clicar = (nome, dentro = screen) => act(async () => { fireEvent.click(dentro.getByRole("button", { name: nome })); });
const folha = (nome) => within(screen.getByRole("dialog", { name: nome }));
const abrirCarrinho = async () => { await clicar("Abrir carrinho do pedido"); return folha("Carrinho"); };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  logout = vi.fn();
  addPending = vi.fn(() => Promise.resolve({ error: null }));
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  carregarTodosGrupos.mockResolvedValue({ porProduto: {}, porCombo: {}, error: null });
});
afterEach(() => { vi.restoreAllMocks(); });

describe("MobilePage, o carrinho que voltou com o cardápio mudado", () => {
  it("o preço de agora vale, e a linha do item diz quanto era, sem depender do aviso que some", async () => {
    guardarCarrinho([cerveja]);
    await abrir();
    // O aviso da volta continua, e a linha fixa aponta o carrinho.
    expect(screen.getByRole("status")).toHaveTextContent("O pedido que você estava montando voltou.");
    expect(screen.getByText("O cardápio mudou: confira o carrinho antes de lançar.")).toBeInTheDocument();
    const carrinho = await abrirCarrinho();
    expect(carrinho.getByText("Mudou de preço, era R$ 16,00.")).toBeInTheDocument();
    expect(carrinho.getByText("R$ 18,00 cada")).toBeInTheDocument();
    expect(carrinho.getByText("1 item mudou de preço, e o total já é o de agora.")).toBeInTheDocument();
    await clicar("Lançar pedido", carrinho);
    expect(folha("Lançar Pedido").getByText("Cerveja mudou de preço: era R$ 16,00, agora é R$ 18,00.")).toBeInTheDocument();
  });

  it("o que saiu da venda fica marcado, no lugar da quantidade vem Tirar do pedido, e o Lançar pedido espera", async () => {
    guardarCarrinho([cerveja, pao]);
    await abrir();
    const carrinho = await abrirCarrinho();
    expect(carrinho.getByText("Pão não está mais à venda.")).toBeInTheDocument();
    expect(carrinho.getByText(/^Para lançar, tire do pedido o item que não pode ir\./)).toBeInTheDocument();
    expect(carrinho.queryByRole("button", { name: "Aumentar quantidade de Pão" })).toBeNull();
    expect(carrinho.getByRole("button", { name: "Aumentar quantidade de Cerveja" })).toBeInTheDocument();
    expect(carrinho.getByRole("button", { name: "Lançar pedido" })).toBeDisabled();

    await clicar("Tirar do pedido: Pão", carrinho);
    expect(carrinho.queryByText("Pão")).toBeNull();
    expect(carrinho.getByText("Cerveja")).toBeInTheDocument();
    expect(carrinho.getByRole("button", { name: "Lançar pedido" })).toBeEnabled();
  });

  it("pelo Lançar e sair, que não passa pelo carrinho, o lançamento diz o item pelo nome e deixa tirar ali mesmo", async () => {
    guardarCarrinho([cerveja, pao]);
    await abrir();
    await clicar("Sair");
    await clicar("Lançar e sair");
    const lancar = folha("Lançar Pedido");
    // Antes do teclado: é a primeira coisa a resolver.
    const porque = lancar.getByText("Pão não está mais à venda.");
    expect(porque.compareDocumentPosition(lancar.getByRole("button", { name: "Editar número da comanda" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await clicar("7", within(lancar.getByRole("group", { name: "Teclado numérico da comanda" })));
    expect(lancar.getByRole("button", { name: "Criar e Lançar" })).toBeDisabled();
    expect(lancar.getByRole("button", { name: /Deixar em espera/ })).toBeDisabled();
    await clicar("Tirar do pedido", lancar);
    expect(lancar.queryByText("Pão não está mais à venda.")).toBeNull();
    await clicar("Criar e Lançar", lancar);
    expect(updatePending.mock.calls.flatMap(([, p]) => p.items ?? []).map((i) => `${i.name} ${i.price}`)).toEqual(["Cerveja 18"]);
  });

  it("a linha de que o pedido pode já estar na comanda e a do cardápio aparecem juntas, no carrinho e no lançamento", async () => {
    guardarCarrinho([cerveja], { lancandoNa: "12" });
    await abrir();
    expect(screen.getByRole("status")).toHaveTextContent("Ele estava sendo lançado na Comanda 12 quando a página recarregou.");
    const NA_12 = "Este pedido pode já estar na Comanda 12. Confira antes de lançar.";
    const carrinho = await abrirCarrinho();
    expect(carrinho.getByText(NA_12)).toBeInTheDocument();
    expect(carrinho.getByText("Mudou de preço, era R$ 16,00.")).toBeInTheDocument();
    await clicar("Lançar pedido", carrinho);
    const lancar = folha("Lançar Pedido");
    expect(lancar.getByText(NA_12)).toBeInTheDocument();
    expect(lancar.getByText(/Cerveja mudou de preço/)).toBeInTheDocument();
  });

  it("enquanto o cardápio carrega, o lançamento diz que está conferindo e espera", async () => {
    let chegou;
    carregarTodosGrupos.mockReturnValueOnce(new Promise((r) => { chegou = () => r({ porProduto: {}, porCombo: {}, error: null }); }));
    guardarCarrinho([cerveja]);
    await abrir();
    const carrinho = await abrirCarrinho();
    await clicar("Lançar pedido", carrinho);
    const lancar = folha("Lançar Pedido");
    await clicar("7", within(lancar.getByRole("group", { name: "Teclado numérico da comanda" })));
    expect(lancar.getByRole("button", { name: "Conferindo o cardápio…" })).toBeDisabled();
    await act(async () => { chegou(); });
    expect(lancar.getByRole("button", { name: "Criar e Lançar" })).toBeEnabled();
  });

  it("sem nada mudado, nenhuma linha nova aparece", async () => {
    guardarCarrinho([{ ...cerveja, price: 18 }]);
    guardarEsperas(["7", [{ ...cerveja, price: 18 }]]);
    await abrir();
    expect(screen.queryByText(/O cardápio mudou/)).toBeNull();
    const carrinho = await abrirCarrinho();
    expect(carrinho.queryByText(/preço/)).toBeNull();
    expect(carrinho.getByRole("button", { name: "Lançar pedido" })).toBeEnabled();
  });
});

describe("MobilePage, as esperas que voltaram com o cardápio mudado", () => {
  it("a tela principal diz de qual comanda é, nas abas Pedido e Comandas, e a lista diz os itens", async () => {
    guardarEsperas(["7", [cerveja, pao]], ["9", [{ ...cerveja, price: 18 }]]);
    await abrir();
    const LINHA = "O cardápio mudou: confira a Comanda 7 antes de enviar.";
    expect(screen.getByText(LINHA)).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Comandas/ })); });
    expect(screen.getByText(LINHA)).toBeInTheDocument();

    await clicar(/Revisar e enviar/);
    const [da7, da9] = folha("Pedidos em espera").getAllByRole("listitem").filter((li) => within(li).queryByRole("button", { name: /da fila de espera/ })).map((li) => within(li));
    expect(da7.getByText("Comanda 7")).toBeInTheDocument();
    expect(da7.getByText("Cerveja mudou de preço: era R$ 16,00, agora é R$ 18,00.")).toBeInTheDocument();
    expect(da7.getByText("Pão não está mais à venda.")).toBeInTheDocument();
    expect(da9.queryByRole("button", { name: /Tirar do pedido/ })).toBeNull();

    // A 9 vai; a 7 fica até a pessoa tirar o pão.
    await clicar("Enviar todos (2)", folha("Pedidos em espera"));
    expect(folha("Pedidos em espera").getByText("Tire do pedido o que não pode ir e envie de novo.")).toBeInTheDocument();
    await clicar("Tirar do pedido da Comanda 7", folha("Pedidos em espera"));
    expect(folha("Pedidos em espera").queryByText("Pão não está mais à venda.")).toBeNull();
    await clicar("Enviar todos (1)", folha("Pedidos em espera"));
    const itens = updatePending.mock.calls.flatMap(([, p]) => p.items ?? []).map((i) => `${i.name} ${i.price}`);
    expect(itens).toEqual(["Cerveja 18", "Cerveja 18"]);
  });

  // Ajuste da revisão (segurança A-1).
  it("depois que o que travava volta à venda, a linha não pede mais para tirar o que já pode ir", async () => {
    guardarEsperas(["7", [pao]]);
    const tela = await abrir();
    await clicar(/Revisar e enviar/);
    await clicar("Enviar todos (1)", folha("Pedidos em espera"));
    expect(folha("Pedidos em espera").getByText("Tire do pedido o que não pode ir e envie de novo.")).toBeInTheDocument();
    app({ products: [CERVEJA, { ...PAO, active: true }] });
    tela.rerender(<MemoryRouter><MobilePage /></MemoryRouter>);
    expect(folha("Pedidos em espera").queryByText(/Tire do pedido/)).toBeNull();
    await clicar("Enviar todos (1)", folha("Pedidos em espera"));
    expect(updatePending.mock.calls.flatMap(([, p]) => p.items ?? []).map((i) => i.name)).toEqual(["Pão"]);
  });

  // Integração da rodada 315 (menor da revisão do ajuste): o envio percorre a lista do
  // toque, então a espera apagada no meio sumia da tela e ia para a cozinha assim mesmo.
  it("durante o envio, a lixeira espera: a tela não deixa apagar um pedido que já está indo", async () => {
    let liberar;
    addPending.mockImplementationOnce(() => new Promise((r) => { liberar = () => r({ error: null }); }));
    guardarEsperas(["7", [cerveja]], ["9", [cerveja]]);
    await abrir();
    await clicar(/Revisar e enviar/);
    const lista = folha("Pedidos em espera");
    const lixeira = () => lista.getByRole("button", { name: "Remover Comanda 9 da fila de espera" });
    expect(lixeira()).toBeEnabled();
    await clicar("Enviar todos (2)", lista);
    expect(lista.getByRole("button", { name: "Enviando…" })).toBeInTheDocument();
    expect(lixeira()).toBeDisabled();
    await act(async () => { liberar(); });
    expect(addPending.mock.calls.map(([o]) => o.comanda)).toEqual(["7", "9"]);
  });

  it("a espera levada à página do Wi-Fi do caixa mostra a linha fixa, junto da do cardápio", async () => {
    guardarEsperas(["7", [cerveja]]);
    const primeira = await abrir({ products: [{ ...CERVEJA, price: 16 }], redeOnline: false, ponteEndereco: "http://192.168.0.10:8787/palm.html" });
    await clicar("Sem internet, lançar pelo Wi-Fi do caixa");
    primeira.unmount();

    await abrir();
    expect(screen.getByRole("status")).toHaveTextContent("Confira a comanda antes de enviar: se ele já estiver nela, tire da lista.");
    await clicar(/Revisar e enviar/);
    const lista = folha("Pedidos em espera");
    expect(lista.getByText("Este pedido pode já ter sido lançado pela página do Wi-Fi do caixa. Confira a Comanda 7 antes de enviar.")).toBeInTheDocument();
    expect(lista.getByText(/Cerveja mudou de preço/)).toBeInTheDocument();
  });
});
