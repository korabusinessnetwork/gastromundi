// @vitest-environment jsdom
//
// Rodada 315 (TD102): o carrinho e as esperas que voltam do aparelho (até 2 horas
// depois) são conferidos com o cardápio de agora. Antes eles voltavam como estavam: o
// produto pausado, excluído ou que a cozinha avisou que acabou ia para a cozinha, e o
// preço velho entrava na comanda.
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
vi.mock("@/features/comandas/dados/comandas", async (original) => ({
  ...(await original()),
  buscarComandaAbertaPorNumero: () => Promise.resolve({ data: null, error: null }),
}));

import { setAppMock } from "@/test/mockApp";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";
import { guardarCopiaDosGruposDeEscolha } from "@/features/cardapio/dados/copiaDosGruposDeEscolha";
import { chaveDoCarrinho } from "@/features/comandas/dados/carrinhoGuardado";
import { chaveDasEsperas } from "@/features/comandas/dados/esperasGuardadas";
import { useMobilePage } from "./useMobilePage";

const LOJA = "aaaaaaaa-0000-0000-0000-000000000001";
const ANA = { id: 1, name: "Ana", username: "ana", role: "garcom", auth_id: "auth-ana", permissions: {} };
const DONO = { tenant: LOJA, conta: ANA.auth_id };
const SUCO = { id: 1, name: "Suco", price: 10, category: "Bebidas", active: true, codigo_barras: "789" };
const PAO = { id: 2, name: "Pão", price: 8, category: "Padaria", active: true };
const PIZZA = { id: 3, name: "Pizza", price: 40, category: "Pizzas", active: true };
const CALABRESA = { id: 31, name: "Calabresa", price: 0, category: "Sabor", active: true };
const PORTUGUESA = { id: 32, name: "Portuguesa", price: 0, category: "Sabor", active: true };
const SABOR = { id: "g-1", nome: "Sabor", minimo: 1, maximo: 1, origem: "categoria", categoria: "Sabor", regraPreco: "soma", itens: [] };
const CARDAPIO = [SUCO, PAO, PIZZA, CALABRESA, PORTUGUESA];
/** O cardápio lido de novo do banco: objetos novos, com a mudança. */
const cardapioCom = (...mudancas) => CARDAPIO.map((p) => ({ ...p, ...mudancas.find((m) => m.id === p.id) }));

const VOLTOU = "O pedido que você estava montando voltou. Confira e lance, ou limpe o carrinho.";
const itemSuco = { id: 1, name: "Suco", price: 10, qty: 2, category: "Bebidas" };
const itemPao = { id: 2, name: "Pão", price: 8, qty: 1, category: "Padaria" };
const itemPizza = {
  id: 3, name: "Pizza", price: 40, qty: 1, category: "Pizzas",
  combo: { escolhas: [{ produtoId: 31, nome: "Calabresa", qtd: 1, preco: 0, grupoId: "g-1", regra: "soma" }] },
};

const guardar = (chave, conteudo) => window.localStorage.setItem(chave, JSON.stringify({ __tenant: LOJA, __conta: ANA.auth_id, salvoEm: Date.now(), ...conteudo }));
const ler = (chave) => JSON.parse(window.localStorage.getItem(chave) ?? "null");
const carrinhoNoAparelho = () => ler(chaveDoCarrinho(DONO))?.carrinho ?? null;
const esperasNoAparelho = () => ler(chaveDasEsperas(DONO))?.esperas ?? null;
const guardarCarrinho = (itens, marcas = {}) => guardar(chaveDoCarrinho(DONO), { carrinho: { guardadoEm: Date.now() - 60_000, itens, ...marcas } });
const guardarEsperas = (...esperas) => guardar(chaveDasEsperas(DONO), {
  esperas: esperas.map(([comanda, items, extra]) => ({ comanda, mesa: "", apelido: "", guardadaEm: Date.now() - 60_000, items, ...extra })),
});

let logout, addPending, updatePending;
/** Como o app está: o cardápio, a rede e a carga. */
function app(products = CARDAPIO, extra = {}) {
  guardarTokenDeTeste(tokenDe({ tenantId: LOJA, authId: ANA.auth_id }));
  setAppMock({ caixaAberto: true, products, currentUser: ANA, redeOnline: true, logout, addPending, updatePending, ...extra });
}
const wrapper = ({ children }) => <MemoryRouter>{children}</MemoryRouter>;
async function abrirCelular(carga = "ok") {
  const r = renderHook(() => useMobilePage(), { wrapper });
  await waitFor(() => expect(r.result.current.cargaOpcoes).toBe(carga));
  return r;
}
const lancarNa = async (result, comanda) => {
  act(() => result.current.setLancComanda(comanda));
  await act(async () => { await result.current.handleLancar(); });
};
/** Os itens que chegaram ao banco, em todas as gravações. */
const lancados = () => updatePending.mock.calls.flatMap(([, patch]) => patch.items ?? []);
const linhas = (result) => result.current.cartItems.map((i) => `${i.qty}x ${i.name} ${i.price}`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  logout = vi.fn();
  addPending = vi.fn(() => Promise.resolve({ error: null }));
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  listarCombosParaVenda.mockResolvedValue({ data: [], error: null });
  carregarTodosGrupos.mockResolvedValue({ porProduto: { 3: [SABOR] }, porCombo: {}, error: null });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("o carrinho que volta com o preço mudado", () => {
  it("passa a valer o preço de agora, no total e na comanda, com o aviso de quanto era", async () => {
    guardarCarrinho([itemSuco, itemPao]);
    app(cardapioCom({ id: 1, price: 12 }));
    const { result } = await abrirCelular();
    expect(linhas(result)).toEqual(["2x Suco 12", "1x Pão 8"]);
    expect(result.current.total).toBe(32);
    expect(result.current.mudancasDoCarrinho).toEqual([expect.objectContaining({ indice: 0, situacao: "mudou", nome: "Suco", de: 10, para: 12 })]);
    expect(result.current.carrinhoTravado).toBe(false);

    await lancarNa(result, "7");
    expect(lancados()).toEqual([
      { id: 1, name: "Suco", price: 12, qty: 2, category: "Bebidas", launched_at: expect.any(String) },
      { id: 2, name: "Pão", price: 8, qty: 1, category: "Padaria", launched_at: expect.any(String) },
    ]);
  });

  it("a escolha que mudou de preço também conta, e a comanda guarda o preço novo dela", async () => {
    guardarCarrinho([itemPizza]);
    app(CARDAPIO);
    carregarTodosGrupos.mockResolvedValue({ porProduto: { 3: [{ ...SABOR, id: "g-2", origem: "lista", itens: [{ produtoId: 31, preco: 5, ativo: true }] }] }, porCombo: {}, error: null });
    const { result } = await abrirCelular();
    expect(linhas(result)).toEqual(["1x Pizza 45"]);
    await lancarNa(result, "7");
    expect(lancados()[0].combo.escolhas).toEqual([{ produtoId: 31, nome: "Calabresa", qtd: 1, preco: 5, grupoId: "g-2", regra: "soma" }]);
  });

  it("o aviso continua depois de outro recarregar, e somar mais um não perde o preço de antes", async () => {
    guardarCarrinho([itemSuco]);
    app(cardapioCom({ id: 1, price: 12 }));
    (await abrirCelular()).unmount();
    const { result } = await abrirCelular();
    act(() => result.current.handleAddProduct(result.current.products[0]));
    expect(linhas(result)).toEqual(["3x Suco 12"]);
    expect(result.current.mudancasDoCarrinho).toEqual([expect.objectContaining({ de: 10, para: 12 })]);
  });

  it("sem mudança no cardápio, nada é dito", async () => {
    guardarCarrinho([itemSuco, itemPizza]);
    app();
    const { result } = await abrirCelular();
    expect(result.current.mudancasDoCarrinho).toEqual([]);
    expect(result.current.toast).toBe(VOLTOU);
  });
});

describe("o carrinho que volta com algo fora da venda", () => {
  const FORA = [
    ["pausado", cardapioCom({ id: 2, active: false }), "Pão não está mais à venda."],
    ["excluído", CARDAPIO.filter((p) => p.id !== 2), "Pão não está mais à venda."],
    ["que a cozinha avisou que acabou", cardapioCom({ id: 2, acabou: { acabou_por: "Bea", acabou_em: new Date().toISOString() } }), /^Pão acabou\. Bea avisou às /],
  ];
  it.each(FORA)("o produto %s fica no carrinho, marcado, e não vai para a cozinha até a pessoa tirar", async (_qual, products, porque) => {
    guardarCarrinho([itemSuco, itemPao]);
    app(products);
    const { result } = await abrirCelular();
    // Nada some calado: ele continua lá, com o porquê.
    expect(linhas(result)).toEqual(["2x Suco 10", "1x Pão 8"]);
    expect(result.current.mudancasDoCarrinho).toEqual([expect.objectContaining({ indice: 1, situacao: "fora", nome: "Pão", trava: true, porque: porque instanceof RegExp ? expect.stringMatching(porque) : porque })]);
    expect(result.current.carrinhoTravado).toBe(true);

    await lancarNa(result, "7");
    expect(addPending).not.toHaveBeenCalled();
    expect(result.current.lancErro).toBe("Tire do pedido o que não pode ir para lançar o resto.");

    act(() => result.current.tirarForaDaVenda());
    expect(linhas(result)).toEqual(["2x Suco 10"]);
    expect(result.current.toast).toBe("Pão saiu do pedido.");
    expect(result.current.lancErro).toBe("");
    await act(async () => { await result.current.handleLancar(); });
    expect(lancados().map((i) => i.name)).toEqual(["Suco"]);
  });

  it("também não vai para a espera, nem se junta às esperas pelo Revisar e lançar todos", async () => {
    guardarCarrinho([itemPao]);
    guardarEsperas(["9", [itemSuco]]);
    app(cardapioCom({ id: 2, active: false }));
    const { result } = await abrirCelular();
    act(() => result.current.setLancComanda("7"));
    act(() => result.current.porEmEspera());
    await act(async () => { await result.current.handleLancar(); });
    expect(result.current.esperas.map((e) => e.comanda)).toEqual(["9"]);
    expect(linhas(result)).toEqual(["1x Pão 8"]);
    expect(result.current.lancErro).toBe("Tire do pedido o que não pode ir para lançar o resto.");
  });

  it("quando só havia o que saiu da venda, o carrinho fica vazio e o lançamento fecha: a tela não abre comanda vazia", async () => {
    guardarCarrinho([itemPao]);
    app(cardapioCom({ id: 2, active: false }));
    const { result } = await abrirCelular();
    act(() => result.current.lancarESair());
    act(() => result.current.setCartAberto(true));
    act(() => result.current.tirarForaDaVenda());
    expect(result.current.cartItems).toEqual([]);
    expect(result.current.showLancar).toBe(false);
    expect(result.current.cartAberto).toBe(false);
    expect(result.current.toast).toBe("Pão saiu do pedido, e não sobrou nada nele.");
    expect(carrinhoNoAparelho()).toBeNull();
  });

  it("a escolha que saiu da venda pede para montar de novo; com a chave da linha, tira só ela", async () => {
    guardarCarrinho([itemPizza, itemPao, itemSuco]);
    app(cardapioCom({ id: 31, active: false }, { id: 2, active: false }));
    const { result } = await abrirCelular();
    expect(result.current.mudancasDoCarrinho).toEqual([
      expect.objectContaining({ situacao: "remontar", nome: "Pizza (Calabresa)", trava: true, porque: "Calabresa não está mais à venda." }),
      expect.objectContaining({ situacao: "fora", nome: "Pão" }),
    ]);
    act(() => result.current.tirarForaDaVenda(result.current.cartItems[1]._key));
    expect(linhas(result)).toEqual(["1x Pizza 40", "2x Suco 10"]);
    expect(result.current.toast).toBe("Pão saiu do pedido.");
    expect(result.current.carrinhoTravado).toBe(true);
    // O item que pode ir não sai por aqui.
    act(() => result.current.tirarForaDaVenda(result.current.cartItems[1]._key));
    expect(linhas(result)).toHaveLength(2);
  });

  it("montar de novo o mesmo item com o travado ainda no carrinho faz outra linha, e tirar o travado deixa a nova", async () => {
    guardarCarrinho([itemPizza]);
    // O sabor passou a ser escolhido em dobro: o item guardado não cabe mais, o novo sim.
    carregarTodosGrupos.mockResolvedValue({ porProduto: { 3: [{ ...SABOR, minimo: 2, maximo: 2 }] }, porCombo: {}, error: null });
    app();
    const { result } = await abrirCelular();
    expect(result.current.carrinhoTravado).toBe(true);
    act(() => result.current.handleAddProduct(PIZZA));
    // A mesma assinatura de escolhas do item travado.
    act(() => result.current.confirmarEscolhas(itemPizza.combo.escolhas));
    expect(result.current.cartItems.map((i) => i.qty)).toEqual([1, 1]);
    act(() => result.current.tirarForaDaVenda());
    expect(result.current.cartItems.map((i) => i.qty)).toEqual([1]);
    expect(result.current.carrinhoTravado).toBe(false);
  });

  it("a cozinha avisou que voltou: o item volta a poder ir, sem ninguém tirar nada", async () => {
    guardarCarrinho([itemPao]);
    app(cardapioCom({ id: 2, acabou: { acabou_por: "Bea", acabou_em: new Date().toISOString() } }));
    const { result, rerender } = await abrirCelular();
    expect(result.current.carrinhoTravado).toBe(true);
    app();
    rerender();
    expect(result.current.carrinhoTravado).toBe(false);
    await lancarNa(result, "7");
    expect(lancados().map((i) => i.name)).toEqual(["Pão"]);
  });

  // A decisão da rodada 231 (specs/acabou-na-cozinha.md, Edge cases) continua.
  it("o item posto agora no carrinho segue como sempre: acaba com o carrinho aberto e pode ser lançado", async () => {
    app();
    const { result, rerender } = await abrirCelular();
    act(() => result.current.handleAddProduct(PAO));
    app(cardapioCom({ id: 2, active: false }));
    rerender();
    expect(result.current.carrinhoTravado).toBe(false);
    await lancarNa(result, "7");
    expect(lancados().map((i) => i.name)).toEqual(["Pão"]);
  });
});

describe("as marcas do carrinho depois da conferência", () => {
  const NA_12 = "Este pedido pode já estar na Comanda 12. Confira antes de lançar.";
  const NO_CAIXA = "Este pedido pode já ter sido lançado pela página do Wi-Fi do caixa. Confira na comanda antes de lançar.";

  it.each([["lançamento interrompido", { lancandoNa: "12" }, NA_12], ["levado ao caixa", { levadoAoCaixa: true }, NO_CAIXA]])(
    "trocar o preço não é a pessoa mexer no carrinho: a marca de %s continua, na tela e no aparelho",
    async (_qual, marca, linha) => {
      guardarCarrinho([itemSuco], marca);
      const { guardadoEm } = carrinhoNoAparelho();
      app(cardapioCom({ id: 1, price: 12 }));
      const celular = await abrirCelular();
      expect(linhas(celular.result)).toEqual(["2x Suco 12"]);
      expect(celular.result.current.avisoDoCarrinho).toBe(linha);
      expect(carrinhoNoAparelho()).toMatchObject({ ...marca, guardadoEm });
      celular.unmount();
      const { result } = await abrirCelular();
      expect(result.current.avisoDoCarrinho).toBe(linha);
    },
  );

  it("tirar o que saiu da venda não apaga a marca: o resto do pedido ainda pode já estar na comanda", async () => {
    guardarCarrinho([itemSuco, itemPao], { lancandoNa: "12", levadoAoCaixa: true });
    app(cardapioCom({ id: 2, active: false }));
    const celular = await abrirCelular();
    act(() => celular.result.current.tirarForaDaVenda());
    expect(celular.result.current.avisoDoCarrinho).toMatch(/^Este pedido pode já estar na Comanda 12, ou ter sido lançado/);
    expect(carrinhoNoAparelho()).toMatchObject({ lancandoNa: "12", levadoAoCaixa: true, itens: [expect.objectContaining({ name: "Suco" })] });
    celular.unmount();
    // A pessoa mexer no carrinho continua tirando a marca, como antes.
    const { result } = await abrirCelular();
    act(() => result.current.handleChangeQty(0, 1));
    expect(result.current.avisoDoCarrinho).toBeNull();
  });
});

describe("sem catálogo confiável não se confere nada", () => {
  it("o pedido espera o cardápio chegar: enquanto carrega ele está inteiro e o lançamento espera, e depois é conferido", async () => {
    let chegou;
    carregarTodosGrupos.mockReturnValueOnce(new Promise((r) => { chegou = () => r({ porProduto: {}, porCombo: {}, error: null }); }));
    guardarCarrinho([itemSuco, itemPao]);
    app(cardapioCom({ id: 1, price: 12 }, { id: 2, active: false }));
    const { result } = await abrirCelular("carregando");
    expect(linhas(result)).toEqual(["2x Suco 10", "1x Pão 8"]);
    expect(result.current.mudancasDoCarrinho).toEqual([]);
    expect(result.current.conferindoCarrinho).toBe(true);
    await lancarNa(result, "7");
    expect(addPending).not.toHaveBeenCalled();

    await act(async () => { chegou(); });
    expect(result.current.conferindoCarrinho).toBe(false);
    expect(linhas(result)).toEqual(["2x Suco 12", "1x Pão 8"]);
    expect(result.current.carrinhoTravado).toBe(true);
  });

  it.each([
    ["a carga das escolhas falhou", CARDAPIO, "erro"],
    ["a lista de produtos veio vazia", [], "ok"],
  ])("%s: nada muda, nada trava, e o pedido pode ser lançado como estava", async (_qual, products, carga) => {
    if (carga === "erro") carregarTodosGrupos.mockResolvedValue({ porProduto: {}, porCombo: {}, error: { message: "caiu" } });
    guardarCarrinho([itemSuco, { ...itemPao, price: 5 }]);
    app(products);
    const { result } = await abrirCelular(carga);
    expect(linhas(result)).toEqual(["2x Suco 10", "1x Pão 5"]);
    expect(result.current.mudancasDoCarrinho).toEqual([]);
    expect(result.current.conferindoCarrinho).toBe(false);
    await lancarNa(result, "7");
    expect(lancados().map((i) => i.price)).toEqual([10, 5]);
  });

  // A cópia offline é da última carga com internet, e pode ser mais velha que o pedido.
  it("aberto sem internet, com o cardápio da cópia do aparelho, não confere; com o cardápio do banco, confere", async () => {
    guardarCarrinho([{ ...itemSuco, price: 12 }]);
    app();
    guardarCopiaDosGruposDeEscolha({});
    carregarTodosGrupos.mockResolvedValueOnce({ porProduto: {}, porCombo: {}, error: { message: "Failed to fetch" } });
    app(CARDAPIO, { redeOnline: false, abriuSemInternet: true });
    const { result, rerender } = await abrirCelular("copia");
    expect(linhas(result)).toEqual(["2x Suco 12"]);
    expect(result.current.conferindoCarrinho).toBe(false);

    // A rede voltou e as escolhas vieram do banco, mas o cardápio da tela ainda é o da cópia.
    app(CARDAPIO, { redeOnline: true, abriuSemInternet: false });
    rerender();
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("ok"));
    expect(linhas(result)).toEqual(["2x Suco 12"]);
    expect(result.current.mudancasDoCarrinho).toEqual([]);

    // O cardápio foi lido de novo.
    app(cardapioCom({ id: 1, price: 13 }));
    rerender();
    expect(linhas(result)).toEqual(["2x Suco 13"]);
  });

  it("a rede que volta no meio da abertura não faz a cópia passar pelo cardápio do banco", async () => {
    guardarCarrinho([{ ...itemSuco, price: 12 }]);
    app([], { loading: true });
    const { result, rerender } = await abrirCelular();
    app(CARDAPIO, { loading: true, abriuSemInternet: true });
    rerender();
    app(CARDAPIO, { loading: false, abriuSemInternet: false });
    rerender();
    expect(linhas(result)).toEqual(["2x Suco 12"]);
    expect(result.current.mudancasDoCarrinho).toEqual([]);
  });
});

describe("as esperas que voltam", () => {
  it("cada espera diz o que mudou nela; o preço de agora vai para a comanda, e a travada fica na lista enquanto as outras vão", async () => {
    guardarEsperas(["7", [itemSuco]], ["9", [itemPao, itemSuco]]);
    app(cardapioCom({ id: 1, price: 12 }, { id: 2, active: false }));
    const { result } = await abrirCelular();
    expect(result.current.esperas.map((e) => [e.comanda, e.mudancas.map((m) => `${m.nome} ${m.situacao}`)])).toEqual([
      ["7", ["Suco mudou"]], ["9", ["Pão fora", "Suco mudou"]],
    ]);
    expect(result.current.esperas[0].items[0].price).toBe(12);

    act(() => result.current.setShowEsperas(true));
    await act(async () => { await result.current.enviarEsperas(); });
    expect(lancados().map((i) => `${i.name} ${i.price}`)).toEqual(["Suco 12"]);
    expect(lancados()[0]).not.toHaveProperty("doAparelho");
    expect(result.current.esperas).toEqual([expect.objectContaining({ comanda: "9", erro: "Tire do pedido o que não pode ir e envie de novo." })]);
    expect(result.current.showEsperas).toBe(true);
    expect(esperasNoAparelho().map((e) => e.comanda)).toEqual(["9"]);

    act(() => result.current.tirarForaDaEspera("9"));
    expect(result.current.toast).toBe("Pão saiu do pedido da Comanda 9.");
    expect(result.current.esperas).toEqual([expect.objectContaining({ comanda: "9", items: [expect.objectContaining({ name: "Suco", price: 12 })] })]);
    expect(result.current.esperas[0].erro).toBeUndefined();
    await act(async () => { await result.current.enviarEsperas(); });
    expect(lancados().map((i) => i.name)).toEqual(["Suco", "Suco"]);
    expect(result.current.esperas).toEqual([]);
  });

  it("vindo da pergunta de sair, a espera travada não deixa o celular sair", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    guardarEsperas(["9", [itemPao]]);
    app(cardapioCom({ id: 2, active: false }));
    const { result } = await abrirCelular();
    act(() => result.current.revisarAntesDeSair());
    await act(async () => { await result.current.enviarEsperas(); });
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(logout).not.toHaveBeenCalled();
    expect(addPending).not.toHaveBeenCalled();
  });

  it("a espera em que nada sobrou sai da lista, e a folha vazia fecha, com o aviso", async () => {
    guardarEsperas(["9", [itemPao]]);
    app(cardapioCom({ id: 2, active: false }));
    const { result } = await abrirCelular();
    act(() => result.current.setShowEsperas(true));
    act(() => result.current.tirarForaDaEspera("9"));
    expect(result.current.esperas).toEqual([]);
    expect(result.current.showEsperas).toBe(false);
    expect(result.current.toast).toBe("Pão saiu do pedido da Comanda 9, e não sobrou nada nele.");
    expect(esperasNoAparelho()).toBeNull();
  });

  it("o item montado agora não se junta ao travado da mesma comanda, e tirar o travado deixa o novo, noutra versão da espera", async () => {
    guardarEsperas(["7", [itemPizza]]);
    // O item guardado não cabe mais nas escolhas de agora; o que a pessoa montou tem a mesma assinatura.
    carregarTodosGrupos.mockResolvedValue({ porProduto: { 3: [{ ...SABOR, minimo: 2, maximo: 2 }] }, porCombo: {}, error: null });
    app();
    const { result } = await abrirCelular();
    act(() => result.current.handleAddProduct(PIZZA));
    act(() => result.current.confirmarEscolhas(itemPizza.combo.escolhas));
    act(() => result.current.setLancComanda("7"));
    act(() => result.current.porEmEspera());
    expect(result.current.esperas[0].items.map((i) => i.qty)).toEqual([1, 1]);
    const [antes] = esperasNoAparelho();
    act(() => result.current.tirarForaDaEspera("7"));
    expect(result.current.esperas[0].items.map((i) => i.qty)).toEqual([1]);
    expect(result.current.esperas[0].mudancas).toEqual([]);
    expect(esperasNoAparelho()[0].guardadaEm).toBeGreaterThan(antes.guardadaEm);
  });

  it("o carrinho que voltou e foi para a espera continua conferido lá", async () => {
    guardarCarrinho([itemSuco]);
    app(cardapioCom({ id: 1, price: 12 }));
    const { result, rerender } = await abrirCelular();
    act(() => result.current.setLancComanda("7"));
    act(() => result.current.porEmEspera());
    expect(result.current.esperas[0].mudancas).toEqual([expect.objectContaining({ de: 10, para: 12 })]);
    app(cardapioCom({ id: 1, active: false }));
    rerender();
    expect(result.current.esperas[0].mudancas).toEqual([expect.objectContaining({ situacao: "fora" })]);
  });

  it("enquanto o cardápio carrega, o envio das esperas que voltaram espera", async () => {
    let chegou;
    carregarTodosGrupos.mockReturnValueOnce(new Promise((r) => { chegou = () => r({ porProduto: {}, porCombo: {}, error: null }); }));
    guardarEsperas(["7", [itemSuco]]);
    app();
    const { result } = await abrirCelular("carregando");
    expect(result.current.conferindoEsperas).toBe(true);
    await act(async () => { await result.current.enviarEsperas(); });
    expect(addPending).not.toHaveBeenCalled();
    await act(async () => { chegou(); });
    expect(result.current.conferindoEsperas).toBe(false);
  });
});

describe("a espera levada para a página do Wi-Fi do caixa", () => {
  it("fica marcada no toque, e volta pedindo para conferir a comanda antes de enviar", async () => {
    guardarEsperas(["7", [itemSuco]]);
    app(CARDAPIO, { redeOnline: false, ponteEndereco: "http://192.168.0.10:8787" });
    const celular = await abrirCelular();
    act(() => celular.result.current.marcarLevadoAoCaixa());
    expect(esperasNoAparelho()).toEqual([expect.objectContaining({ comanda: "7", levadaAoCaixa: true })]);
    // A tela que volta pela memória do navegador, sem recarregar, já mostra.
    expect(celular.result.current.esperas[0].levadaAoCaixa).toBe(true);
    celular.unmount();

    app(cardapioCom({ id: 1, price: 12 }));
    const { result } = await abrirCelular();
    expect(result.current.toast).toBe(
      "1 pedido em espera voltou. Ele foi levado para a página do Wi-Fi do caixa e pode já ter sido lançado por lá. "
      + "Confira a comanda antes de enviar: se ele já estiver nela, tire da lista.",
    );
    // A conferência do cardápio não apaga a marca.
    expect(result.current.esperas[0]).toMatchObject({ levadaAoCaixa: true, mudancas: [expect.objectContaining({ situacao: "mudou" })] });
  });

  // A página sai antes de a tela gravar: quem marca o aparelho é a camada de dados. E, com um
  // envio em andamento, trocar os objetos da lista da tela faria a espera enviada ficar nela.
  it("no meio de um envio, o toque marca o aparelho sem mexer na lista da tela: a enviada sai dela", async () => {
    let liberar;
    addPending.mockImplementationOnce(() => new Promise((r) => { liberar = () => r({ error: null }); }));
    guardarEsperas(["7", [itemSuco]], ["9", [itemPao]]);
    app();
    const { result } = await abrirCelular();
    act(() => { void result.current.enviarEsperas(); });
    await waitFor(() => expect(addPending).toHaveBeenCalledTimes(1));
    act(() => result.current.marcarLevadoAoCaixa());
    expect(esperasNoAparelho().map((e) => [e.comanda, e.levadaAoCaixa])).toEqual([["7", true], ["9", true]]);
    await act(async () => { liberar(); });
    await waitFor(() => expect(result.current.salvando).toBe(false));
    expect(result.current.esperas).toEqual([]);
    expect(addPending).toHaveBeenCalledTimes(2);
  });

  it("juntar mais itens não tira a marca, tirar o que saiu da venda também não, e o carrinho levado passa a marca para a espera", async () => {
    guardarEsperas(["7", [itemSuco, itemPao], { levadaAoCaixa: true }]);
    app(cardapioCom({ id: 2, active: false }));
    const celular = await abrirCelular();
    act(() => celular.result.current.tirarForaDaEspera("7"));
    act(() => celular.result.current.handleAddProduct(PIZZA));
    act(() => celular.result.current.confirmarEscolhas(itemPizza.combo.escolhas));
    act(() => celular.result.current.setLancComanda("7"));
    act(() => celular.result.current.porEmEspera());
    expect(esperasNoAparelho()).toEqual([expect.objectContaining({ comanda: "7", levadaAoCaixa: true })]);
    celular.unmount();

    window.localStorage.clear();
    guardarCarrinho([itemSuco], { levadoAoCaixa: true });
    app();
    const { result } = await abrirCelular();
    act(() => result.current.setLancComanda("8"));
    act(() => result.current.porEmEspera());
    expect(result.current.esperas).toEqual([expect.objectContaining({ comanda: "8", levadaAoCaixa: true })]);
  });
});
