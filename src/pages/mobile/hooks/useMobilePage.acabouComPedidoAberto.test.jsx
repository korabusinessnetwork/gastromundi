// @vitest-environment jsdom
//
// Rodada 316, decisão do dono (2026-12-29, "Travar no celular"): o produto que acaba com o
// pedido aberto no celular do garçom trava o lançamento até a pessoa tirar, como a rodada 315
// já fazia com o pedido que voltou do aparelho. Antes o item posto agora seguia a decisão da
// rodada 231: continuava no carrinho e ia para a cozinha. No caixa do computador ela continua.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
const carregarTodosGrupos = vi.hoisted(() => vi.fn());
vi.mock("@/features/cardapio/dados/combos", async (original) => ({
  ...(await original()),
  listarCombosParaVenda: () => Promise.resolve({ data: [], error: null }),
}));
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
import { guardarCopiaDosGruposDeEscolha } from "@/features/cardapio/dados/copiaDosGruposDeEscolha";
import { chaveDoCarrinho } from "@/features/comandas/dados/carrinhoGuardado";
import { chaveDasEsperas } from "@/features/comandas/dados/esperasGuardadas";
import { useSelecaoDeEscolhas } from "@/features/pdv/hooks/useSelecaoDeEscolhas";
import { useMobilePage } from "./useMobilePage";

const LOJA = "aaaaaaaa-0000-0000-0000-000000000001";
const ANA = { id: 1, name: "Ana", username: "ana", role: "garcom", auth_id: "auth-ana", permissions: {} };
const DONO = { tenant: LOJA, conta: ANA.auth_id };
const SUCO = { id: 1, name: "Suco", price: 10, category: "Bebidas", active: true };
const PAO = { id: 2, name: "Pão", price: 8, category: "Padaria", active: true };
const PIZZA = { id: 3, name: "Pizza", price: 40, category: "Pizzas", active: true };
const CALABRESA = { id: 31, name: "Calabresa", price: 0, category: "Sabor", active: true };
const PORTUGUESA = { id: 32, name: "Portuguesa", price: 0, category: "Sabor", active: true };
const SABOR = { id: "g-1", nome: "Sabor", minimo: 1, maximo: 1, origem: "categoria", categoria: "Sabor", regraPreco: "soma", itens: [] };
const CARDAPIO = [SUCO, PAO, PIZZA, CALABRESA, PORTUGUESA];
const cardapioCom = (...mudancas) => CARDAPIO.map((p) => ({ ...p, ...mudancas.find((m) => m.id === p.id) }));
const ACABOU = { acabou_por: "Bea", acabou_em: new Date().toISOString() };
const sabor = (produto) => [{ produtoId: produto.id, nome: produto.name, qtd: 1, preco: 0, grupoId: "g-1", regra: "soma" }];

const TIRE_PARA_LANCAR = "Tire do pedido o que não pode ir para lançar o resto.";
const TIRE_PARA_ENVIAR = "Tire do pedido o que não pode ir e envie de novo.";

const ler = (chave) => JSON.parse(window.localStorage.getItem(chave) ?? "null");
const carrinhoNoAparelho = () => ler(chaveDoCarrinho(DONO))?.carrinho ?? null;
const esperasNoAparelho = () => ler(chaveDasEsperas(DONO))?.esperas ?? null;
const guardarCarrinho = (itens, marcas = {}) => window.localStorage.setItem(chaveDoCarrinho(DONO), JSON.stringify({
  __tenant: LOJA, __conta: ANA.auth_id, salvoEm: Date.now(), carrinho: { guardadoEm: Date.now() - 60_000, itens, ...marcas },
}));

let addPending, updatePending;
/** Como o app está: o cardápio, a rede e a carga. */
function app(products = CARDAPIO, extra = {}) {
  guardarTokenDeTeste(tokenDe({ tenantId: LOJA, authId: ANA.auth_id }));
  setAppMock({ caixaAberto: true, products, currentUser: ANA, redeOnline: true, addPending, updatePending, ...extra });
}
const wrapper = ({ children }) => <MemoryRouter>{children}</MemoryRouter>;
async function abrirCelular(carga = "ok") {
  const r = renderHook(() => useMobilePage(), { wrapper });
  await waitFor(() => expect(r.result.current.cargaOpcoes).toBe(carga));
  return {
    ...r,
    /** O cardápio muda com a tela aberta, sem recarregar. */
    mudar: (products, extra) => { app(products, extra); r.rerender(); },
  };
}
const por = (result, ...produtos) => produtos.forEach((p) => act(() => result.current.handleAddProduct(p)));
const porPizza = (result, produto) => {
  por(result, PIZZA);
  act(() => result.current.confirmarEscolhas(sabor(produto)));
};
const emEspera = (result, comanda, ...produtos) => {
  por(result, ...produtos);
  act(() => result.current.setLancComanda(comanda));
  act(() => result.current.porEmEspera());
};
const lancarNa = async (result, comanda) => {
  act(() => result.current.setLancComanda(comanda));
  await act(async () => { await result.current.handleLancar(); });
};
const lancados = () => updatePending.mock.calls.flatMap(([, patch]) => patch.items ?? []);
const linhas = (result) => result.current.cartItems.map((i) => `${i.qty}x ${i.name} ${i.price}`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  addPending = vi.fn(() => Promise.resolve({ error: null }));
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  carregarTodosGrupos.mockResolvedValue({ porProduto: { 3: [SABOR] }, porCombo: {}, error: null });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("o que sai da venda com o carrinho aberto no celular", () => {
  it.each([
    ["que a cozinha avisou que acabou", cardapioCom({ id: 2, acabou: ACABOU }), expect.stringMatching(/^Pão acabou\. Bea avisou às /)],
    ["pausado", cardapioCom({ id: 2, active: false }), "Pão não está mais à venda."],
    ["excluído", CARDAPIO.filter((p) => p.id !== 2), "Pão não está mais à venda."],
  ])("o produto %s fica marcado com o motivo, e o pedido só segue depois de tirar", async (_qual, products, porque) => {
    app();
    const { result, mudar } = await abrirCelular();
    por(result, SUCO, PAO);
    expect(result.current.mudancasDoCarrinho).toEqual([]);

    mudar(products);
    // Nada some calado: ele continua lá, com o porquê.
    expect(linhas(result)).toEqual(["1x Suco 10", "1x Pão 8"]);
    expect(result.current.mudancasDoCarrinho).toEqual([expect.objectContaining({ indice: 1, situacao: "fora", nome: "Pão", trava: true, porque })]);
    expect(result.current.carrinhoTravado).toBe(true);
    await lancarNa(result, "7");
    act(() => result.current.porEmEspera());
    expect(addPending).not.toHaveBeenCalled();
    expect(result.current.esperas).toEqual([]);
    expect(result.current.lancErro).toBe(TIRE_PARA_LANCAR);

    act(() => result.current.tirarForaDaVenda());
    expect(result.current.toast).toBe("Pão saiu do pedido.");
    await act(async () => { await result.current.handleLancar(); });
    expect(lancados().map((i) => i.name)).toEqual(["Suco"]);
  });

  it("a escolha que acabou pede para montar de novo, e tirar a travada deixa a que a pessoa montou agora", async () => {
    app();
    const { result, mudar } = await abrirCelular();
    porPizza(result, CALABRESA);
    mudar(cardapioCom({ id: 31, acabou: ACABOU }));
    expect(result.current.mudancasDoCarrinho).toEqual([
      expect.objectContaining({ situacao: "remontar", nome: "Pizza (Calabresa)", trava: true, porque: expect.stringMatching(/^Calabresa acabou\. Bea avisou /) }),
    ]);
    porPizza(result, PORTUGUESA);
    act(() => result.current.tirarForaDaVenda());
    await lancarNa(result, "7");
    expect(lancados().map((i) => i.combo.escolhas[0].nome)).toEqual(["Portuguesa"]);
  });

  it("a cozinha avisou que voltou: o pedido segue, sem ninguém tirar nada", async () => {
    app();
    const { result, mudar } = await abrirCelular();
    por(result, PAO);
    mudar(cardapioCom({ id: 2, acabou: ACABOU }));
    expect(result.current.carrinhoTravado).toBe(true);
    mudar(CARDAPIO);
    expect(result.current.carrinhoTravado).toBe(false);
    await lancarNa(result, "7");
    expect(lancados().map((i) => i.name)).toEqual(["Pão"]);
  });

  it("o que acaba com o lançamento já no caminho não vai, e o carrinho fica com o motivo", async () => {
    let liberar;
    addPending.mockImplementationOnce(() => new Promise((r) => { liberar = () => r({ error: null }); }));
    app();
    const { result, mudar } = await abrirCelular();
    por(result, SUCO, PAO);
    act(() => result.current.setLancComanda("7"));
    act(() => { void result.current.handleLancar(); });
    await waitFor(() => expect(addPending).toHaveBeenCalledTimes(1));
    mudar(cardapioCom({ id: 2, acabou: ACABOU }));
    await act(async () => { liberar(); });
    await waitFor(() => expect(result.current.salvando).toBe(false));
    expect(lancados()).toEqual([]);
    expect(linhas(result)).toEqual(["1x Suco 10", "1x Pão 8"]);
    expect(result.current.lancErro).toBe(TIRE_PARA_LANCAR);
  });

  // A trava é só do que ainda não foi para a cozinha.
  it("o item já lançado na comanda não muda nem trava: o produto acabou, e a comanda continua recebendo o resto", async () => {
    const naComanda = [{ uid: "u1", id: 2, name: "Pão", price: 7, qty: 3, launched_at: "2026-12-29T12:00:00Z" }];
    const pending = [{ id: "o-7", comanda: "7", status: "open", items: naComanda, total: 21 }];
    app(CARDAPIO, { pending });
    const { result, mudar } = await abrirCelular();
    por(result, SUCO);
    mudar(cardapioCom({ id: 2, acabou: ACABOU, price: 9 }), { pending });
    expect(result.current.carrinhoTravado).toBe(false);
    await lancarNa(result, "7");
    const [, { items, total }] = updatePending.mock.calls[0];
    expect(items[0]).toEqual(naComanda[0]);
    expect(items.slice(1).map((i) => i.name)).toEqual(["Suco"]);
    expect(total).toBe(31);
  });
});

describe("o preço que muda com o carrinho aberto no celular", () => {
  it("vale o de agora, no total e na comanda, e o de antes fica escrito, como no pedido que voltou", async () => {
    app();
    const { result, mudar } = await abrirCelular();
    por(result, SUCO, SUCO, PAO);
    mudar(cardapioCom({ id: 1, price: 12 }));
    expect(linhas(result)).toEqual(["2x Suco 12", "1x Pão 8"]);
    expect(result.current.total).toBe(32);
    expect(result.current.mudancasDoCarrinho).toEqual([expect.objectContaining({ indice: 0, situacao: "mudou", nome: "Suco", de: 10, para: 12, trava: false })]);
    expect(result.current.carrinhoTravado).toBe(false);
    await lancarNa(result, "7");
    expect(lancados().map((i) => `${i.name} ${i.price}`)).toEqual(["Suco 12", "Pão 8"]);
  });
});

describe("a espera feita agora, sem recarregar", () => {
  it("a que tem algo que acabou fica na lista com o motivo, as outras vão, e depois de tirar ela vai", async () => {
    app();
    const { result, mudar } = await abrirCelular();
    emEspera(result, "7", SUCO);
    emEspera(result, "9", SUCO, PAO);
    mudar(cardapioCom({ id: 2, acabou: ACABOU }));
    expect(result.current.esperas.map((e) => [e.comanda, e.mudancas.map((m) => `${m.nome} ${m.situacao}`)])).toEqual([["7", []], ["9", ["Pão fora"]]]);

    await act(async () => { await result.current.enviarEsperas(); });
    expect(addPending.mock.calls.map(([o]) => o.comanda)).toEqual(["7"]);
    expect(result.current.esperas).toEqual([expect.objectContaining({ comanda: "9", erro: TIRE_PARA_ENVIAR })]);

    act(() => result.current.tirarForaDaEspera("9"));
    expect(result.current.toast).toBe("Pão saiu do pedido da Comanda 9.");
    await act(async () => { await result.current.enviarEsperas(); });
    expect(lancados().map((i) => i.name)).toEqual(["Suco", "Suco"]);
    expect(result.current.esperas).toEqual([]);
    expect(esperasNoAparelho()).toBeNull();
  });

  it("Revisar e lançar todos: o carrinho com algo que acabou não entra na lista enquanto a pessoa não tirar", async () => {
    app();
    const { result, mudar } = await abrirCelular();
    emEspera(result, "9", SUCO);
    por(result, PAO, SUCO);
    mudar(cardapioCom({ id: 2, acabou: ACABOU }));
    await lancarNa(result, "7");
    expect(result.current.esperas.map((e) => e.comanda)).toEqual(["9"]);
    expect(result.current.lancErro).toBe(TIRE_PARA_LANCAR);
    act(() => result.current.tirarForaDaVenda());
    await act(async () => { await result.current.handleLancar(); });
    expect(result.current.esperas.map((e) => [e.comanda, e.items.map((i) => i.name)])).toEqual([["9", ["Suco"]], ["7", ["Suco"]]]);
  });
});

// As marcas `lancandoNa` e `levadoAoCaixa` dizem que o pedido pode já estar numa comanda, e são
// dos itens que voltaram do aparelho. Conferir o item posto agora não o faz passar por um deles.
describe("conferir o item posto agora não mexe nas marcas do pedido que voltou", () => {
  const NA_12 = "Este pedido pode já estar na Comanda 12. Confira antes de lançar.";
  const itemSuco = { id: 1, name: "Suco", price: 10, qty: 2, category: "Bebidas" };

  it("a marca continua enquanto há item que voltou, mesmo com o de agora travado, mudado ou tirado", async () => {
    guardarCarrinho([itemSuco], { lancandoNa: "12" });
    app();
    const { result, mudar } = await abrirCelular();
    por(result, PAO);
    mudar(cardapioCom({ id: 2, acabou: ACABOU }, { id: 1, price: 12 }));
    expect(result.current.carrinhoTravado).toBe(true);
    expect(result.current.avisoDoCarrinho).toBe(NA_12);
    act(() => result.current.tirarForaDaVenda());
    expect(linhas(result)).toEqual(["2x Suco 12"]);
    expect(result.current.avisoDoCarrinho).toBe(NA_12);
    expect(carrinhoNoAparelho()).toMatchObject({ lancandoNa: "12" });
  });

  it("sai com o último item que voltou, com o de agora ainda no carrinho e conferido", async () => {
    guardarCarrinho([itemSuco], { lancandoNa: "12", levadoAoCaixa: true });
    app();
    const { result, mudar } = await abrirCelular();
    por(result, PAO);
    mudar(cardapioCom({ id: 1, acabou: ACABOU }, { id: 2, price: 9 }));
    act(() => result.current.tirarForaDaVenda());
    expect(linhas(result)).toEqual(["1x Pão 9"]);
    expect(result.current.mudancasDoCarrinho).toHaveLength(1);
    expect(result.current.avisoDoCarrinho).toBeNull();
    expect(carrinhoNoAparelho()).not.toHaveProperty("lancandoNa");
    expect(carrinhoNoAparelho()).not.toHaveProperty("levadoAoCaixa");
  });

  it("não aparece num pedido que nunca saiu da tela, e trocar o preço não conta como mexer no carrinho", async () => {
    app();
    const { result, mudar } = await abrirCelular();
    por(result, SUCO);
    const antes = carrinhoNoAparelho();
    mudar(cardapioCom({ id: 1, price: 12 }));
    expect(result.current.avisoDoCarrinho).toBeNull();
    // O aparelho guarda o pedido como foi montado, na mesma versão: o preço de antes volta com ele.
    expect(carrinhoNoAparelho()).toEqual(antes);
    expect(antes.itens).toEqual([expect.objectContaining({ price: 10 })]);
    await lancarNa(result, "7");
    expect(lancados()[0]).not.toHaveProperty("doAparelho");
  });
});

describe("sem catálogo confiável, nada trava com o pedido aberto", () => {
  it("a lista de produtos que volta vazia não tira nada da venda, e o pedido vai como foi montado", async () => {
    app();
    const { result, mudar } = await abrirCelular();
    por(result, SUCO, PAO);
    mudar([]);
    expect(result.current.mudancasDoCarrinho).toEqual([]);
    expect(result.current.carrinhoTravado).toBe(false);
    await lancarNa(result, "7");
    expect(lancados().map((i) => `${i.name} ${i.price}`)).toEqual(["Suco 10", "Pão 8"]);
  });

  /** O app aberto sem internet: o cardápio e as escolhas são os da cópia do aparelho. */
  async function abrirSemInternet() {
    app();
    guardarCopiaDosGruposDeEscolha({ 3: [SABOR] });
    carregarTodosGrupos.mockResolvedValueOnce({ porProduto: {}, porCombo: {}, error: { message: "Failed to fetch" } });
    app(CARDAPIO, { redeOnline: false, abriuSemInternet: true, produtosDaCopia: true });
    return abrirCelular("copia");
  }

  it("o item tocado na grade da cópia não é conferido com ela: o aviso que chega com o cardápio ainda da cópia não trava", async () => {
    const { result, mudar } = await abrirSemInternet();
    por(result, PAO);
    // A rede voltou e os avisos da cozinha também, mas os produtos da tela ainda são os da cópia.
    mudar(cardapioCom({ id: 2, acabou: ACABOU }), { redeOnline: true, abriuSemInternet: false, produtosDaCopia: true });
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("ok"));
    expect(result.current.mudancasDoCarrinho).toEqual([]);
    await lancarNa(result, "7");
    expect(lancados().map((i) => i.name)).toEqual(["Pão"]);
  });

  it("quando o cardápio do banco chega, o item da cópia é conferido: o preço de agora com o de antes, e o que saiu da venda trava", async () => {
    const { result, mudar } = await abrirSemInternet();
    por(result, SUCO, PAO);
    porPizza(result, CALABRESA);
    // O cadastro regravou os grupos nesse meio tempo: outro id, as mesmas opções.
    carregarTodosGrupos.mockResolvedValue({ porProduto: { 3: [{ ...SABOR, id: "g-2" }] }, porCombo: {}, error: null });
    mudar(cardapioCom({ id: 1, price: 12 }, { id: 2, active: false }), { redeOnline: true, produtosDaCopia: false });
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("ok"));
    expect(linhas(result)).toEqual(["1x Suco 12", "1x Pão 8", "1x Pizza 40"]);
    expect(result.current.mudancasDoCarrinho.map((m) => `${m.nome} ${m.situacao}`)).toEqual(["Suco mudou", "Pão fora"]);
    expect(result.current.mudancasDoCarrinho[0]).toMatchObject({ de: 10, para: 12 });
  });

  // Os produtos e os avisos da cozinha vieram do banco; só as escolhas valem pela cópia.
  it("com as escolhas em falha, o sabor que acabou trava mesmo assim: o aviso da cozinha mora no produto", async () => {
    app();
    (await abrirCelular()).unmount(); // a carga boa fica guardada no aparelho
    carregarTodosGrupos.mockResolvedValue({ porProduto: {}, porCombo: {}, error: { message: "caiu" } });
    const { result, mudar } = await abrirCelular("copia");
    porPizza(result, CALABRESA);
    mudar(cardapioCom({ id: 3, price: 50 }));
    expect(result.current.mudancasDoCarrinho).toEqual([]);
    mudar(cardapioCom({ id: 31, acabou: ACABOU }));
    expect(result.current.mudancasDoCarrinho).toEqual([expect.objectContaining({ situacao: "remontar", porque: expect.stringMatching(/^Calabresa acabou/) })]);
  });
});

// O pedido da mesa inteiro, com a folha e a faixa dele, está em MobilePage.pedidoDaMesa.test.jsx.
describe("o item do pedido da mesa no carrinho", () => {
  const daMesa = (produto, n) => ({ ...produto, qty: 1, _key: `k${n}`, pedidoDaMesa: "ped1" });

  // Ele lê as escolhas dele e entra mesmo com a grade ainda travada, à espera das da tela.
  it("espera a conferência quando as escolhas da tela ainda estão a caminho, e o que acabou não passa na frente dela", async () => {
    let chegou;
    carregarTodosGrupos.mockReturnValueOnce(new Promise((r) => { chegou = () => r({ porProduto: {}, porCombo: {}, error: null }); }));
    app();
    const { result, mudar } = await abrirCelular("carregando");
    act(() => result.current.setCartItems([daMesa(PAO, 1)]));
    mudar(cardapioCom({ id: 2, acabou: ACABOU }));
    expect(result.current.conferindoCarrinho).toBe(true);
    await lancarNa(result, "7");
    expect(addPending).not.toHaveBeenCalled();
    await act(async () => { chegou(); });
    expect(result.current.conferindoCarrinho).toBe(false);
    expect(result.current.carrinhoTravado).toBe(true);
  });

  it("tirado o último item do pedido, com um da pessoa ficando, o aviso diz onde o pedido está e fica tempo de ler", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    app();
    const { result, mudar } = await abrirCelular();
    act(() => result.current.setCartItems([daMesa(PAO, 1), daMesa(SUCO, 2)]));
    por(result, PIZZA);
    act(() => result.current.confirmarEscolhas(sabor(CALABRESA)));
    mudar(cardapioCom({ id: 2, acabou: ACABOU }, { id: 1, active: false }));
    // Um de cada vez: com o outro ainda no carrinho, o pedido não voltou.
    act(() => result.current.setCartAberto(true));
    act(() => result.current.tirarForaDaVenda("k1"));
    expect(result.current.toast).toBe("Pão saiu do pedido. Avise a mesa.");
    expect(result.current.cartAberto).toBe(true);
    act(() => result.current.tirarForaDaVenda("k2"));
    const NA_ABA = "Suco saiu do pedido. O pedido da mesa continua na aba Comandas: toque em Ver pedido para lançar de novo ou avisar a mesa.";
    expect(result.current.toast).toBe(NA_ABA);
    // As folhas ficam por cima do aviso.
    expect([result.current.cartAberto, result.current.showLancar]).toEqual([false, false]);
    expect(linhas(result)).toEqual(["1x Pizza 40"]);
    act(() => { vi.advanceTimersByTime(8_000); });
    expect(result.current.toast).toBe(NA_ABA);
  });
});

// Todo item da tela passa pela conferência: o que ela recusasse sem motivo travaria a venda comum.
describe("o que a grade e a folha de escolhas vendem agora, a conferência aceita", () => {
  const COM_TUDO = [
    { id: "g-massa", nome: "Massa", minimo: 0, maximo: 1, origem: "lista", categoria: null, regraPreco: "soma", itens: [{ produtoId: 1, preco: 2, ativo: true }] },
    { id: "g-meia-1", nome: "Metade 1", minimo: 1, maximo: 1, origem: "categoria", categoria: "Sabor", regraPreco: "maior", itens: [] },
    { id: "g-meia-2", nome: "Metade 2", minimo: 1, maximo: 1, origem: "categoria", categoria: "Sabor", regraPreco: "maior", itens: [] },
    { id: "g-extra", nome: "Extras", minimo: 0, maximo: 0, origem: "lista", categoria: null, regraPreco: "media", itens: [{ produtoId: 2, preco: 3.33, ativo: true }, { produtoId: 1, preco: null, ativo: true }] },
  ];
  it.each([
    ["só o obrigatório", [[1, 31], [2, 32]]],
    ["duas metades iguais, extra repetido e o grupo opcional", [[0, 1], [1, 31], [2, 31], [3, 2], [3, 2], [3, 1]]],
  ])("%s: nada mudou e nada trava", async (_qual, toques) => {
    carregarTodosGrupos.mockResolvedValue({ porProduto: { 3: COM_TUDO }, porCombo: {}, error: null });
    const products = cardapioCom({ id: 31, price: 12.5 }, { id: 32, price: 9.99 });
    app(products);
    const { result } = await abrirCelular();
    por(result, SUCO, PIZZA);
    const folha = renderHook(() => useSelecaoDeEscolhas({ grupos: COM_TUDO, products, precoBase: PIZZA.price }));
    for (const [grupo, opcao] of toques) act(() => folha.result.current.alterar(grupo, opcao, 1));
    expect(folha.result.current.podeConfirmar).toBe(true);
    act(() => result.current.confirmarEscolhas(folha.result.current.escolhas));
    expect(result.current.cartItems.map((i) => i.price)).toEqual([10, folha.result.current.total]);
    expect(result.current.mudancasDoCarrinho).toEqual([]);
    expect(result.current.carrinhoTravado).toBe(false);
  });
});
