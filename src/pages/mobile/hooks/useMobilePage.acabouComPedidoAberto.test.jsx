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

  // Ajuste da revisão (segurança A-2).
  it("com mais de um, o aviso de tirar diz quantos saíram, no pedido de agora e no que voltou guardado", async () => {
    guardarCarrinho([{ id: 1, name: "Suco", price: 10, qty: 2, category: "Bebidas" }]);
    app();
    const { result, mudar } = await abrirCelular();
    emEspera(result, "9", PAO, PAO, PAO);
    por(result, PAO, PAO);
    mudar(cardapioCom({ id: 1, active: false }, { id: 2, acabou: ACABOU }));
    act(() => result.current.tirarForaDaVenda());
    expect(result.current.toast).toBe("2× Pão saiu do pedido, e não sobrou nada nele.");
    act(() => result.current.tirarForaDaEspera("9"));
    expect(result.current.toast).toBe("2× Suco e 3× Pão saíram do pedido da Comanda 9, e não sobrou nada nele.");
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

  // Rodada 340: o mais da linha do pedido põe na linha da pessoa, e não na que ela já precisa tirar.
  it("o mais da linha do pedido não soma na linha da pessoa que não pode mais ir", async () => {
    app();
    const { result, mudar } = await abrirCelular();
    act(() => result.current.setCartItems([daMesa({ ...PIZZA, combo: { escolhas: sabor(CALABRESA) } }, 1)]));
    porPizza(result, CALABRESA);
    // Pausada no cadastro: a que ela montou pela grade é conferida com as escolhas, e a do pedido, não.
    mudar(cardapioCom({ id: 31, active: false }));
    expect(result.current.mudancasDoCarrinho.map((m) => [m.indice, m.trava])).toEqual([[1, true]]);
    act(() => result.current.handleChangeQty(0, 2));
    expect(result.current.cartItems.map((i) => [i.qty, i.pedidoDaMesa])).toEqual([[1, "ped1"], [1, undefined], [1, undefined]]);
    expect(result.current.mudancasDoCarrinho).toHaveLength(1);
  });

  // Ele lê as escolhas dele e entra mesmo com a grade ainda travada, à espera das da tela. Ajuste 1 da
  // revisão: é conferido só pelos produtos, que já vieram, e não espera por elas.
  it("com as escolhas da tela ainda a caminho, é conferido e lançado: o que acabou trava, e o resto vai sem esperar", async () => {
    carregarTodosGrupos.mockReturnValueOnce(new Promise(() => {}));
    app();
    const { result, mudar } = await abrirCelular("carregando");
    act(() => result.current.setCartItems([daMesa(PAO, 1), daMesa(SUCO, 2)]));
    mudar(cardapioCom({ id: 2, acabou: ACABOU }, { id: 1, price: 12 }));
    expect(result.current.conferindoCarrinho).toBe(false);
    expect(result.current.carrinhoTravado).toBe(true);
    await lancarNa(result, "7");
    expect(addPending).not.toHaveBeenCalled();
    act(() => result.current.tirarForaDaVenda());
    await act(async () => { await result.current.handleLancar(); });
    expect(lancados().map((i) => [i.name, i.price, i.pedidoDaMesa])).toEqual([["Suco", 12, "ped1"]]);
  });

  it("com um item da pessoa junto, as escolhas a caminho ainda seguram o lançamento", async () => {
    let chegou;
    carregarTodosGrupos.mockReturnValueOnce(new Promise((r) => { chegou = () => r({ porProduto: {}, porCombo: {}, error: null }); }));
    app();
    const { result } = await abrirCelular("carregando");
    act(() => result.current.setCartItems([daMesa(SUCO, 1), { ...PAO, qty: 1, _key: "k2" }]));
    expect(result.current.conferindoCarrinho).toBe(true);
    await lancarNa(result, "7");
    expect(addPending).not.toHaveBeenCalled();
    await act(async () => { chegou(); });
    expect(result.current.conferindoCarrinho).toBe(false);
    await act(async () => { await result.current.handleLancar(); });
    expect(lancados().map((i) => i.name)).toEqual(["Suco", "Pão"]);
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
    // O item da pessoa barra o Ver pedido: o passo dela vem antes (ajuste 1 da revisão).
    const NA_ABA = "Suco saiu do pedido. O pedido da mesa continua na aba Comandas. Lance ou limpe o carrinho primeiro, e depois toque em Ver pedido para lançar de novo ou avisar a mesa.";
    expect(result.current.toast).toBe(NA_ABA);
    // As folhas ficam por cima do aviso.
    expect([result.current.cartAberto, result.current.showLancar]).toEqual([false, false]);
    // Quem fechou foi a tela, com o dedo da pessoa ainda no botão (ajuste 2 da revisão da rodada 340).
    expect(result.current.cartFechouSozinho).toBe(true);
    expect(linhas(result)).toEqual(["1x Pizza 40"]);
    act(() => { vi.advanceTimersByTime(8_000); });
    expect(result.current.toast).toBe(NA_ABA);
  });

  // Ajuste da revisão: quem segue a faixa e lança o resto tira o pedido da lista, e perde o que
  // saiu. O caminho para trocar vem antes, e fica tempo de ler.
  it.each([
    ["o carrinho vazio", [], "toque em Ver pedido na aba Comandas antes de lançar."],
    ["um item da pessoa no carrinho", [SUCO], "limpe o carrinho, toque em Ver pedido na aba Comandas e ponha de novo o que você tiver acrescentado."],
  ])("tirada a única escolha pronta, com outra por fazer e %s, o aviso diz por onde trocar e fica tempo de ler", async (_qual, daPessoa, caminho) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    app();
    const { result, mudar } = await abrirCelular();
    act(() => result.current.setCartItems([daMesa({ ...PIZZA, combo: { comboId: null, escolhas: sabor(CALABRESA) } }, 1)]));
    por(result, ...daPessoa);
    act(() => result.current.setCartAberto(true));
    mudar(cardapioCom({ id: 31, acabou: ACABOU }));
    act(() => result.current.tirarForaDaVenda("k1", { faltaEscolher: true }));
    const DITO = `Pizza (Calabresa) saiu do pedido. Avise a mesa. Para trocar, ${caminho}`;
    expect(result.current.toast).toBe(DITO);
    expect(result.current.cartAberto).toBe(false);
    act(() => { vi.advanceTimersByTime(8_000); });
    expect(result.current.toast).toBe(DITO);
  });
});

// Ajuste 1 da revisão: o aviso da cozinha que chega entre abrir a comanda e gravar os itens para o
// lançamento, e a comanda fica aberta no salão, sem item nenhum.
describe("a comanda que o lançamento parado deixou aberta", () => {
  const ABERTA = "A Comanda 12 ficou aberta, sem itens: use no próximo pedido, ou peça ao caixa para cancelar.";
  const comanda12 = (items = []) => ({ pending: [{ id: "o-12", comanda: "12", status: "open", items, total: 0 }] });
  /** Lança, ou envia, e o Pão acaba com a comanda 12 sendo aberta. */
  async function pararNoCaminho({ result, mudar }, enviar) {
    let liberar;
    addPending.mockImplementationOnce(() => new Promise((r) => { liberar = () => r({ error: null }); }));
    act(() => { void enviar(result); });
    await waitFor(() => expect(addPending).toHaveBeenCalledTimes(1));
    mudar(cardapioCom({ id: 2, acabou: ACABOU }), comanda12());
    await act(async () => { liberar(); });
    await waitFor(() => expect(result.current.salvando).toBe(false));
    expect(lancados()).toEqual([]);
  }
  const lancarA12 = async (celular, ...produtos) => {
    por(celular.result, ...produtos);
    act(() => celular.result.current.setLancComanda("12"));
    await pararNoCaminho(celular, (r) => r.current.handleLancar());
  };

  it("tirado o único item, o aviso diz qual é e o que fazer, e fica tempo de ler, mesmo com o lançamento reaberto", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    app();
    const celular = await abrirCelular();
    const { result } = celular;
    await lancarA12(celular, PAO);
    act(() => result.current.abrirModalLancar());
    act(() => result.current.tirarForaDaVenda());
    const DITO = `Pão saiu do pedido, e não sobrou nada nele. ${ABERTA}`;
    expect(result.current.toast).toBe(DITO);
    act(() => { vi.advanceTimersByTime(8_000); });
    expect(result.current.toast).toBe(DITO);
  });

  it("na espera também", async () => {
    app();
    const celular = await abrirCelular();
    emEspera(celular.result, "12", PAO);
    await pararNoCaminho(celular, (r) => r.current.enviarEsperas());
    act(() => celular.result.current.tirarForaDaEspera("12"));
    expect(celular.result.current.toast).toBe(`Pão saiu do pedido da Comanda 12, e não sobrou nada nele. ${ABERTA}`);
  });

  // Ajuste da revisão (segurança A-3): com outra espera na lista, a folha dela tapava o aviso.
  it("na espera, com outra na lista, a folha fecha para o aviso ser lido; sem comanda aberta a dizer, continua aberta", async () => {
    app();
    const celular = await abrirCelular();
    const { result } = celular;
    emEspera(result, "12", PAO);
    emEspera(result, "9", PAO);
    emEspera(result, "7", PAO, SUCO);
    act(() => result.current.setShowEsperas(true));
    // A 12 para depois de aberta; as outras já travam quando o envio chega nelas.
    await pararNoCaminho(celular, (r) => r.current.enviarEsperas());
    act(() => result.current.tirarForaDaEspera("9"));
    expect(result.current.toast).toBe("Pão saiu do pedido da Comanda 9, e não sobrou nada nele.");
    expect(result.current.showEsperas).toBe(true);
    act(() => result.current.tirarForaDaEspera("12"));
    expect(result.current.toast).toBe(`Pão saiu do pedido da Comanda 12, e não sobrou nada nele. ${ABERTA}`);
    expect(result.current.esperas.map((e) => e.comanda)).toEqual(["7"]);
    expect(result.current.showEsperas).toBe(false);
  });

  // Ajuste da revisão: ela fica igualmente aberta e vazia quando os itens não gravam por erro.
  it.each([
    ["no lançamento", (result) => { por(result, PAO); act(() => result.current.setLancComanda("12")); }, (r) => r.current.handleLancar(), (r) => r.current.tirarForaDaVenda(), "do pedido"],
    ["na espera", (result) => emEspera(result, "12", PAO), (r) => r.current.enviarEsperas(), (r) => r.current.tirarForaDaEspera("12"), "do pedido da Comanda 12"],
  ])("%s, também quando a gravação dos itens falha por erro", async (_qual, montar, enviar, tirar, deOnde) => {
    updatePending.mockResolvedValueOnce({ error: { message: "caiu" } });
    app();
    const { result, mudar } = await abrirCelular();
    montar(result);
    await act(async () => { await enviar(result); });
    expect(addPending).toHaveBeenCalledTimes(1);
    mudar(cardapioCom({ id: 2, acabou: ACABOU }), comanda12());
    act(() => tirar(result));
    expect(result.current.toast).toBe(`Pão saiu ${deOnde}, e não sobrou nada nele. ${ABERTA}`);
  });

  it("não fala da comanda que não abriu, nem da que a pessoa abriu vazia porque quis", async () => {
    addPending.mockResolvedValueOnce({ error: { message: "caiu" } });
    app();
    const { result, mudar } = await abrirCelular();
    const tirarOPao = () => {
      mudar(cardapioCom({ id: 2, acabou: ACABOU }), comanda12());
      act(() => result.current.tirarForaDaVenda());
      expect(result.current.toast).toBe("Pão saiu do pedido, e não sobrou nada nele.");
      mudar(CARDAPIO);
    };
    por(result, PAO);
    await lancarNa(result, "12");
    tirarOPao();
    await lancarNa(result, "12");
    expect(addPending).toHaveBeenCalledTimes(2);
    por(result, PAO);
    tirarOPao();
  });

  it.each([
    ["ganhou itens de outro celular", { pending: [{ id: "o-12", comanda: "12", status: "open", items: [{ uid: "u", id: 1, name: "Suco", price: 10, qty: 1 }], total: 10 }] }],
    ["já foi cancelada no caixa", { pending: [] }],
  ])("não fala da comanda que %s", async (_qual, extra) => {
    app();
    const celular = await abrirCelular();
    await lancarA12(celular, PAO);
    celular.mudar(cardapioCom({ id: 2, acabou: ACABOU }), extra);
    act(() => celular.result.current.tirarForaDaVenda());
    expect(celular.result.current.toast).toBe("Pão saiu do pedido, e não sobrou nada nele.");
  });

  it("não fala da comanda que alguém já tinha aberto vazia: não foi este lançamento que a deixou assim", async () => {
    let liberar;
    updatePending.mockImplementationOnce(() => new Promise((r) => { liberar = () => r({ error: null }); }));
    app(CARDAPIO, comanda12());
    const { result, mudar } = await abrirCelular();
    por(result, PAO);
    act(() => { result.current.setLancComanda("12"); result.current.setLancMesa("5"); });
    act(() => { void result.current.handleLancar(); });
    // Parado na gravação da mesa, a única que vem antes dos itens numa comanda que já existe.
    await waitFor(() => expect(updatePending).toHaveBeenCalledWith("o-12", { mesa: "5" }));
    mudar(cardapioCom({ id: 2, acabou: ACABOU }), comanda12());
    await act(async () => { liberar(); });
    await waitFor(() => expect(result.current.salvando).toBe(false));
    expect(result.current.lancErro).toBe(TIRE_PARA_LANCAR);
    act(() => result.current.tirarForaDaVenda());
    expect(result.current.toast).toBe("Pão saiu do pedido, e não sobrou nada nele.");
  });

  it("com outro item no pedido, nada é dito: o resto vai para ela, e ela deixa de ser assunto", async () => {
    app();
    const celular = await abrirCelular();
    const { result, mudar } = celular;
    await lancarA12(celular, PAO, SUCO);
    act(() => result.current.tirarForaDaVenda());
    expect(result.current.toast).toBe("Pão saiu do pedido.");
    await act(async () => { await result.current.handleLancar(); });
    expect(addPending).toHaveBeenCalledTimes(1);
    expect(lancados().map((i) => i.name)).toEqual(["Suco"]);
    // Os itens dela saíram depois, por outro caminho: não foi este lançamento que a deixou vazia.
    mudar(CARDAPIO, comanda12());
    por(result, SUCO);
    mudar(cardapioCom({ id: 1, acabou: ACABOU }), comanda12());
    act(() => result.current.tirarForaDaVenda());
    expect(result.current.toast).toBe("Suco saiu do pedido, e não sobrou nada nele.");
  });

  it("a do pedido em espera não entra no aviso do carrinho: a espera ainda vai para ela", async () => {
    app();
    const celular = await abrirCelular();
    const { result } = celular;
    emEspera(result, "12", PAO, SUCO);
    await pararNoCaminho(celular, (r) => r.current.enviarEsperas());
    act(() => result.current.setCartItems([{ ...PAO, qty: 1, _key: "k9" }]));
    act(() => result.current.tirarForaDaVenda());
    expect(result.current.toast).toBe("Pão saiu do pedido, e não sobrou nada nele.");
  });
});

// Ajuste 1 da revisão: as escolhas podem voltar a carregar com o envio no caminho (o garçom voltou ao
// app depois de uma falha). Os produtos continuam sendo os do banco, de agora.
it.each([
  ["e nada acaba: o item vai com o preço que a pessoa viu", [{ id: 1, price: 12 }], ["Suco 12"]],
  ["e o Suco acaba nesse meio: nada vai", [{ id: 1, price: 12, acabou: ACABOU }], []],
])("as escolhas voltam a carregar com o lançamento no caminho %s", async (_qual, mudancas, vai) => {
  let liberar;
  addPending.mockImplementationOnce(() => new Promise((r) => { liberar = () => r({ error: null }); }));
  carregarTodosGrupos.mockResolvedValueOnce({ porProduto: {}, porCombo: {}, error: { message: "caiu" } });
  guardarCarrinho([{ id: 1, name: "Suco", price: 10, qty: 1 }]);
  app(cardapioCom({ id: 1, price: 12 }));
  const { result, mudar } = await abrirCelular("erro");
  act(() => result.current.setLancComanda("7"));
  act(() => { void result.current.handleLancar(); });
  await waitFor(() => expect(addPending).toHaveBeenCalledTimes(1));
  carregarTodosGrupos.mockReturnValueOnce(new Promise(() => {}));
  act(() => result.current.tentarCarregarOpcoes());
  mudar(cardapioCom(...mudancas));
  expect(result.current.cargaOpcoes).toBe("carregando");
  await act(async () => { liberar(); });
  await waitFor(() => expect(result.current.salvando).toBe(false));
  expect(lancados().map((i) => `${i.name} ${i.price}`)).toEqual(vai);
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
