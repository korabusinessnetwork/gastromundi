// @vitest-environment jsdom
//
// Rodada 314: o pedido que o garçom está montando no celular, antes de escolher
// a comanda (o carrinho), vivia só na memória da tela e sumia ao recarregar a
// página, fechar o navegador, tocar em "Verificar de novo" ou no botão de sem
// internet. Agora ele fica guardado no aparelho como o pedido em espera da
// rodada 281: por estabelecimento e por pessoa, por até 2 horas da última
// mudança, e volta com aviso.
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
const buscarAberta = vi.hoisted(() => vi.fn());
vi.mock("@/features/comandas/dados/comandas", async (original) => ({
  ...(await original()),
  buscarComandaAbertaPorNumero: (...a) => buscarAberta(...a),
}));

import { setAppMock } from "@/test/mockApp";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";
import { chaveDoCarrinho } from "@/features/comandas/dados/carrinhoGuardado";
import { chaveDasEsperas, guardarEsperas } from "@/features/comandas/dados/esperasGuardadas";
import { VALIDADE_DA_ESPERA_MS } from "@/features/comandas/regras/esperasGuardadas";
import { useMobilePage } from "./useMobilePage";

const LOJA_A = "aaaaaaaa-0000-0000-0000-000000000001";
const LOJA_B = "bbbbbbbb-0000-0000-0000-000000000002";
const ANA = { id: 1, name: "Ana", username: "ana", role: "garcom", auth_id: "auth-ana", permissions: {} };
const BIA = { id: 2, name: "Bia", username: "bia", role: "garcom", auth_id: "auth-bia", permissions: {} };
const SUCO = { id: 1, name: "Suco", price: 9, category: "Bebidas", active: true, codigo_barras: "789" };
const PAO = { id: 2, name: "Pão", price: 8, category: "Padaria", active: true };

const MINUTO = 60 * 1000;
// Decisão do dono de 2026-12-26: o aviso da volta convida a conferir e lançar, ou limpar.
const VOLTOU = "O pedido que você estava montando voltou. Confira e lance, ou limpe o carrinho.";
const CONFIRA_NA_COMANDA = "Confira se ele já está na comanda: se não estiver, lance; se estiver, limpe o carrinho.";
const NAO_GUARDOU = "Não deu para guardar neste celular o pedido que você está montando. Lance antes de sair ou recarregar.";
const chaveDe = (tenant, usuario) => chaveDoCarrinho({ tenant, conta: usuario.auth_id });
const carrinhoDe = (tenant, usuario) => JSON.parse(window.localStorage.getItem(chaveDe(tenant, usuario)) ?? "null")?.carrinho ?? null;
const esperasDe = (tenant, usuario) =>
  JSON.parse(window.localStorage.getItem(chaveDasEsperas({ tenant, conta: usuario.auth_id })) ?? "null")?.esperas.map((e) => e.comanda) ?? null;

/** Guarda direto no aparelho, como um carrinho montado antes. */
function carrinhoGuardado(tenant, usuario, itens, guardadoEm = Date.now()) {
  window.localStorage.setItem(chaveDe(tenant, usuario), JSON.stringify({
    __tenant: tenant, __conta: usuario.auth_id, salvoEm: guardadoEm, carrinho: { guardadoEm, itens },
  }));
}

let logout;
let addPending;
let updatePending;

/** A pessoa entra no estabelecimento: o token do navegador e a tela são dela. */
function entrar(tenant, usuario, extra = {}) {
  guardarTokenDeTeste(tokenDe({ tenantId: tenant, authId: usuario.auth_id }));
  setAppMock({
    caixaAberto: true, products: [SUCO, PAO], currentUser: usuario, redeOnline: true,
    logout, addPending, updatePending, ...extra,
  });
}

const wrapper = ({ children }) => <MemoryRouter>{children}</MemoryRouter>;
async function abrirCelular() {
  const r = renderHook(() => useMobilePage(), { wrapper });
  await waitFor(() => expect(r.result.current.cargaOpcoes).toBe("ok"));
  return r;
}

const pegar = (result, ...produtos) => { for (const p of produtos) act(() => result.current.handleAddProduct(p)); };

/** Quanto o que é do Kora ocupa no aparelho. */
const ocupado = () => {
  let n = 0;
  for (let i = 0; i < window.localStorage.length; i++) {
    const c = window.localStorage.key(i);
    if (c.startsWith("kora.")) n += c.length + window.localStorage.getItem(c).length;
  }
  return n;
};
/** O aparelho com espaço só para mais `folga` caracteres do que já está guardado. */
function aparelhoNoLimite(folga = 60) {
  const limite = ocupado() + folga;
  const setItemOriginal = Storage.prototype.setItem;
  const getItemOriginal = Storage.prototype.getItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (chave, valor) {
    if (String(chave).startsWith("kora.")) {
      const antes = getItemOriginal.call(this, chave);
      const depois = ocupado() - (antes === null ? 0 : chave.length + antes.length) + chave.length + String(valor).length;
      if (depois > limite) throw new DOMException("cheio", "QuotaExceededError");
    }
    return setItemOriginal.call(this, chave, valor);
  });
}
const nomesNoCarrinho = (result) => result.current.cartItems.map((i) => `${i.qty}x ${i.name}`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  logout = vi.fn();
  addPending = vi.fn(() => Promise.resolve({ error: null }));
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  buscarAberta.mockResolvedValue({ data: null, error: null });
  listarCombosParaVenda.mockResolvedValue({ data: [], error: null });
  carregarTodosGrupos.mockResolvedValue({ porProduto: {}, porCombo: {}, error: null });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("o pedido que está sendo montado fica guardado no celular", () => {
  it("é guardado no aparelho a cada mudança, sem esperar a página fechar", async () => {
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    pegar(result, SUCO, SUCO);
    expect(carrinhoDe(LOJA_A, ANA).itens).toEqual([{ id: SUCO.id, name: "Suco", price: 9, qty: 2, category: "Bebidas" }]);
    pegar(result, PAO);
    expect(carrinhoDe(LOJA_A, ANA).itens.map((i) => i.name)).toEqual(["Suco", "Pão"]);
    act(() => result.current.handleChangeQty(0, 0));
    expect(carrinhoDe(LOJA_A, ANA).itens.map((i) => i.name)).toEqual(["Pão"]);
    // Limpar o carrinho também limpa o aparelho.
    act(() => result.current.setCartItems([]));
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
  });

  it("recarregar a página (ou fechar e abrir) traz o carrinho de volta, e a tela diz", async () => {
    entrar(LOJA_A, ANA);
    const primeira = await abrirCelular();
    pegar(primeira.result, SUCO, SUCO, PAO);
    primeira.unmount();

    const { result } = await abrirCelular();
    expect(nomesNoCarrinho(result)).toEqual(["2x Suco", "1x Pão"]);
    expect(result.current.toast).toBe(VOLTOU);
    // O que volta continua sendo o mesmo item: o próximo toque soma, não abre outra linha.
    pegar(result, SUCO);
    expect(nomesNoCarrinho(result)).toEqual(["3x Suco", "1x Pão"]);
  });

  // Rodada 343: a observação é escrita pela chave da linha. Sorteada com a hora, a de duas linhas que voltavam juntas
  // podia ser a mesma, e o "sem glúten" de uma entrava nas duas.
  it("cada item que volta tem a sua chave: a observação escrita em um não entra no outro", async () => {
    entrar(LOJA_A, ANA);
    carrinhoGuardado(LOJA_A, ANA, [{ id: SUCO.id, name: "Suco", price: 9, qty: 1, obs: ["sem gelo"] }, { id: SUCO.id, name: "Suco", price: 9, qty: 1 }]);
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    vi.spyOn(Date, "now").mockReturnValue(Date.now());
    const { result } = await abrirCelular();
    const { _key } = result.current.cartItems[1];
    act(() => result.current.observacao.abrir(_key));
    act(() => result.current.observacao.escrever(_key, "sem açúcar"));
    act(() => result.current.observacao.confirmar(_key));
    expect(result.current.cartItems.map((i) => i.obs)).toEqual([["sem gelo"], ["sem açúcar"]]);
    expect(carrinhoDe(LOJA_A, ANA).itens.map((i) => i.obs)).toEqual([["sem gelo"], ["sem açúcar"]]);
  });

  it("volta junto com as esperas, num aviso só", async () => {
    entrar(LOJA_A, ANA);
    const primeira = await abrirCelular();
    pegar(primeira.result, SUCO);
    act(() => primeira.result.current.setLancComanda("7"));
    act(() => primeira.result.current.porEmEspera());
    pegar(primeira.result, PAO);
    primeira.unmount();

    const { result } = await abrirCelular();
    expect(result.current.esperas.map((e) => e.comanda)).toEqual(["7"]);
    expect(nomesNoCarrinho(result)).toEqual(["1x Pão"]);
    expect(result.current.toast).toBe(`1 pedido em espera voltou. Revise e envie. ${VOLTOU}`);
  });

  it("outra pessoa no mesmo aparelho não vê o carrinho de quem saiu, e ele volta para quem o montou", async () => {
    entrar(LOJA_A, ANA);
    const daAna = await abrirCelular();
    pegar(daAna.result, SUCO);
    daAna.unmount();

    entrar(LOJA_A, BIA);
    const daBia = await abrirCelular();
    expect(daBia.result.current.cartItems).toEqual([]);
    expect(daBia.result.current.toast).toBe("");
    pegar(daBia.result, PAO);
    daBia.unmount();

    entrar(LOJA_A, ANA);
    const deVolta = await abrirCelular();
    expect(nomesNoCarrinho(deVolta.result)).toEqual(["1x Suco"]);
  });

  it("outro estabelecimento no mesmo aparelho não vê o carrinho", async () => {
    entrar(LOJA_A, ANA);
    const primeira = await abrirCelular();
    pegar(primeira.result, SUCO);
    expect(carrinhoDe(LOJA_A, ANA).itens.map((i) => i.name)).toEqual(["Suco"]);
    primeira.unmount();

    entrar(LOJA_B, ANA);
    const { result } = await abrirCelular();
    expect(result.current.cartItems).toEqual([]);
    expect(result.current.toast).toBe("");
  });

  it("com o token de outra conta no navegador (outra aba entrou), não lê nem grava o carrinho de ninguém", async () => {
    carrinhoGuardado(LOJA_A, BIA, [{ id: PAO.id, name: "Pão", price: 8, qty: 1 }]);
    entrar(LOJA_A, ANA);
    guardarTokenDeTeste(tokenDe({ tenantId: LOJA_A, authId: BIA.auth_id }));
    const { result } = await abrirCelular();
    expect(result.current.cartItems).toEqual([]);
    pegar(result, SUCO);
    expect(carrinhoDe(LOJA_A, BIA).itens.map((i) => i.name)).toEqual(["Pão"]);
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
    expect(result.current.carrinhoGuardado).toBe(false);
  });

  it("dado corrompido no aparelho não derruba a tela: o carrinho começa vazio e volta a ser guardado", async () => {
    entrar(LOJA_A, ANA);
    window.localStorage.setItem(chaveDe(LOJA_A, ANA), "{isto não é json");
    const { result } = await abrirCelular();
    expect(result.current.cartItems).toEqual([]);
    expect(result.current.toast).toBe("");
    pegar(result, SUCO);
    expect(carrinhoDe(LOJA_A, ANA).itens.map((i) => i.name)).toEqual(["Suco"]);
  });

  it("o item estragado no aparelho fica de fora, e o resto volta", async () => {
    entrar(LOJA_A, ANA);
    carrinhoGuardado(LOJA_A, ANA, [{ id: SUCO.id, name: "Suco", price: 9, qty: 2 }, { id: 9, name: "Sem preço", qty: 1 }, null]);
    const { result } = await abrirCelular();
    expect(nomesNoCarrinho(result)).toEqual(["2x Suco"]);
  });

  it("o carrinho guardado há mais de duas horas não volta, e a tela diz que foi descartado", async () => {
    entrar(LOJA_A, ANA);
    carrinhoGuardado(LOJA_A, ANA, [{ id: SUCO.id, name: "Suco", price: 9, qty: 1 }], Date.now() - VALIDADE_DA_ESPERA_MS - MINUTO);
    const { result } = await abrirCelular();
    expect(result.current.cartItems).toEqual([]);
    expect(result.current.toast).toBe("O pedido que você estava montando tinha mais de 2 horas e foi descartado.");
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
  });

  it("cada mudança renova a hora: o carrinho mexido agora não vence pela hora em que começou", async () => {
    entrar(LOJA_A, ANA);
    carrinhoGuardado(LOJA_A, ANA, [{ id: SUCO.id, name: "Suco", price: 9, qty: 1 }], Date.now() - 90 * MINUTO);
    const { result } = await abrirCelular();
    // Só voltar não renova: a hora continua a da última mudança.
    expect(carrinhoDe(LOJA_A, ANA).guardadoEm).toBeLessThan(Date.now() - 60 * MINUTO);
    const antes = Date.now();
    pegar(result, PAO);
    expect(carrinhoDe(LOJA_A, ANA).guardadoEm).toBeGreaterThanOrEqual(antes);
  });

  // Achado na suíte inteira: dois toques no mesmo milissegundo tinham a mesma
  // versão, e a gravação que falhava (ou o login de outra conta) deixava o
  // carrinho velho no aparelho como se fosse o da tela.
  it("dois toques no mesmo milissegundo ainda são duas versões: o carrinho velho não passa pelo novo", async () => {
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    vi.spyOn(Date, "now").mockReturnValue(Date.now());
    pegar(result, SUCO);
    const primeira = carrinhoDe(LOJA_A, ANA).guardadoEm;
    guardarTokenDeTeste(tokenDe({ tenantId: LOJA_A, authId: BIA.auth_id }));
    pegar(result, PAO);
    expect(result.current.carrinhoGuardado).toBe(false);
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
    guardarTokenDeTeste(tokenDe({ tenantId: LOJA_A, authId: ANA.auth_id }));
    pegar(result, SUCO);
    expect(carrinhoDe(LOJA_A, ANA).guardadoEm).toBeGreaterThan(primeira);
  });

  it("com o caixa fechado ao abrir, o aviso do carrinho que voltou espera o caixa abrir", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    entrar(LOJA_A, ANA, { caixaAberto: false });
    carrinhoGuardado(LOJA_A, ANA, [{ id: SUCO.id, name: "Suco", price: 9, qty: 1 }]);
    const { result, rerender } = await abrirCelular();
    expect(nomesNoCarrinho(result)).toEqual(["1x Suco"]);
    act(() => { vi.advanceTimersByTime(6000); });
    expect(result.current.toast).toBe("");

    entrar(LOJA_A, ANA);
    rerender();
    expect(result.current.toast).toBe(VOLTOU);
  });

  it("aparelho sem espaço: a espera já guardada não se perde, o carrinho que não cabe sai do aparelho, e a tela avisa", async () => {
    entrar(LOJA_A, ANA);
    guardarEsperas({ tenant: LOJA_A, conta: ANA.auth_id }, [
      { comanda: "7", mesa: "", apelido: "", items: [{ ...SUCO, qty: 1 }], guardadaEm: Date.now() },
    ]);
    const { result } = await abrirCelular();
    pegar(result, SUCO);
    expect(carrinhoDe(LOJA_A, ANA)).not.toBeNull();
    const setItemOriginal = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (chave, valor) {
      if (String(chave).startsWith("kora.carrinho")) throw new DOMException("cheio", "QuotaExceededError");
      return setItemOriginal.call(this, chave, valor);
    });
    pegar(result, PAO);
    expect(result.current.carrinhoGuardado).toBe(false);
    expect(result.current.toast).toBe(NAO_GUARDOU);
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
    expect(esperasDe(LOJA_A, ANA)).toEqual(["7"]);
    expect(nomesNoCarrinho(result)).toEqual(["1x Suco", "1x Pão"]);
  });

  it("quando o login do navegador volta a ser da pessoa, o carrinho da tela é gravado de novo", async () => {
    entrar(LOJA_A, ANA);
    const { result, rerender } = await abrirCelular();
    pegar(result, SUCO);
    guardarTokenDeTeste(tokenDe({ tenantId: LOJA_A, authId: BIA.auth_id }));
    pegar(result, PAO);
    expect(result.current.carrinhoGuardado).toBe(false);
    // O carrinho mudou com o login de outra conta: o velho sai do aparelho.
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();

    guardarTokenDeTeste(tokenDe({ tenantId: LOJA_A, authId: ANA.auth_id }));
    rerender();
    expect(result.current.carrinhoGuardado).toBe(true);
    expect(carrinhoDe(LOJA_A, ANA).itens.map((i) => i.name)).toEqual(["Suco", "Pão"]);
  });
});

describe("o carrinho sai do aparelho quando vira lançamento", () => {
  it("lançado na comanda, ele sai do aparelho, e recarregar não traz de novo", async () => {
    entrar(LOJA_A, ANA);
    const celular = await abrirCelular();
    pegar(celular.result, SUCO);
    expect(carrinhoDe(LOJA_A, ANA)).not.toBeNull();
    act(() => celular.result.current.setLancComanda("12"));
    await act(async () => { await celular.result.current.handleLancar(); });
    expect(addPending).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
    celular.unmount();

    const { result } = await abrirCelular();
    expect(result.current.cartItems).toEqual([]);
    expect(result.current.toast).toBe("");
  });

  // A lição do ajuste B-1 da rodada 281: o estado da tela morre quando ela sai, e
  // o lançamento continua. O que ele manda tem de sair do aparelho sem depender
  // da tela, senão volta com "voltou" e vai duas vezes para a cozinha.
  it("a tela que sai no meio do lançamento não deixa no aparelho o carrinho que o lançamento mandou", async () => {
    entrar(LOJA_A, ANA);
    let liberar;
    addPending.mockImplementationOnce(() => new Promise((r) => { liberar = () => r({ error: null }); }));
    const celular = await abrirCelular();
    pegar(celular.result, SUCO, SUCO);
    act(() => celular.result.current.setLancComanda("12"));
    act(() => { void celular.result.current.handleLancar(); });
    await waitFor(() => expect(addPending).toHaveBeenCalledTimes(1));
    celular.unmount();
    // A tela saiu com o lançamento no caminho: o carrinho ainda está no aparelho.
    expect(carrinhoDe(LOJA_A, ANA).itens.map((i) => i.name)).toEqual(["Suco"]);

    await act(async () => { liberar(); });
    await waitFor(() => expect(updatePending).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull());

    const { result } = await abrirCelular();
    expect(result.current.cartItems).toEqual([]);
    expect(result.current.toast).toBe("");
    expect(addPending).toHaveBeenCalledTimes(1);
  });

  it("sem internet, o lançamento que vai para a fila do aparelho também tira o carrinho", async () => {
    entrar(LOJA_A, ANA, { redeOnline: false });
    addPending.mockResolvedValue({ error: null, offline: true });
    updatePending.mockResolvedValue({ error: null, offline: true });
    const { result } = await abrirCelular();
    pegar(result, SUCO);
    expect(carrinhoDe(LOJA_A, ANA)).not.toBeNull();
    act(() => result.current.setLancComanda("12"));
    await act(async () => { await result.current.handleLancar(); });
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
  });

  it("o lançamento que falha deixa o carrinho guardado", async () => {
    entrar(LOJA_A, ANA);
    addPending.mockResolvedValue({ error: { message: "rede caiu" } });
    const { result } = await abrirCelular();
    pegar(result, SUCO);
    act(() => result.current.setLancComanda("12"));
    await act(async () => { await result.current.handleLancar(); });
    expect(result.current.lancErro).toBe("Erro ao lançar. Tente de novo.");
    expect(carrinhoDe(LOJA_A, ANA).itens.map((i) => i.name)).toEqual(["Suco"]);
  });

  it("posto em espera, ele sai do aparelho na hora e a espera fica no lugar dele", async () => {
    entrar(LOJA_A, ANA);
    const celular = await abrirCelular();
    pegar(celular.result, SUCO);
    expect(carrinhoDe(LOJA_A, ANA)).not.toBeNull();
    act(() => celular.result.current.setLancComanda("7"));
    act(() => celular.result.current.porEmEspera());
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
    expect(esperasDe(LOJA_A, ANA)).toEqual(["7"]);
    celular.unmount();

    const { result } = await abrirCelular();
    expect(result.current.cartItems).toEqual([]);
    expect(result.current.esperas.map((e) => e.comanda)).toEqual(["7"]);
  });

  it("juntado às esperas pelo lançamento (Revisar e lançar todos), ele também sai do aparelho", async () => {
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    pegar(result, SUCO);
    act(() => result.current.setLancComanda("7"));
    act(() => result.current.porEmEspera());
    pegar(result, PAO);
    expect(carrinhoDe(LOJA_A, ANA).itens.map((i) => i.name)).toEqual(["Pão"]);
    act(() => result.current.setLancComanda("9"));
    await act(async () => { await result.current.handleLancar(); });
    expect(addPending).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
    expect(esperasDe(LOJA_A, ANA)).toEqual(["7", "9"]);
  });

  // O carrinho e as esperas dividem o espaço do aparelho. A espera vem antes: o
  // carrinho sai antes de virar espera, e a espera nova ocupa o lugar dele.
  it("com o aparelho no limite, o pedido posto em espera ocupa o lugar do carrinho", async () => {
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    pegar(result, SUCO, PAO);
    aparelhoNoLimite();
    act(() => result.current.setLancComanda("7"));
    act(() => result.current.porEmEspera());
    expect(result.current.esperasGuardadas).toBe(true);
    expect(esperasDe(LOJA_A, ANA)).toEqual(["7"]);
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
  });

  // Ajuste 1 da revisão: a retirada explícita do carrinho é a garantia de que a
  // espera vem antes na cota, e não a ordem em que os ganchos gravam.
  it("com o aparelho no limite, o pedido juntado às esperas pelo Revisar e lançar todos ocupa o lugar do carrinho", async () => {
    entrar(LOJA_A, ANA);
    guardarEsperas({ tenant: LOJA_A, conta: ANA.auth_id }, [
      { comanda: "7", mesa: "", apelido: "", items: [{ ...SUCO, qty: 1 }], guardadaEm: Date.now() },
    ]);
    const { result } = await abrirCelular();
    pegar(result, SUCO, PAO);
    aparelhoNoLimite();
    act(() => result.current.setLancComanda("9"));
    await act(async () => { await result.current.handleLancar(); });
    expect(addPending).not.toHaveBeenCalled();
    expect(result.current.esperasGuardadas).toBe(true);
    expect(esperasDe(LOJA_A, ANA)).toEqual(["7", "9"]);
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
  });
});

// Ajuste 1 da revisão. O carrinho fica no aparelho durante o lançamento. Se a página
// recarrega depois de a gravação chegar ao banco e antes de a resposta voltar, o
// carrinho volta, e um toque o mandaria de novo para a cozinha. A tela diz para qual
// comanda ele estava indo, para o garçom conferir antes.
describe("recarregar no meio do lançamento", () => {
  const LANCANDO_NA_12 = `O pedido que você estava montando voltou. Ele estava sendo lançado na Comanda 12 quando a página recarregou. ${CONFIRA_NA_COMANDA}`;

  /** Cerveja no carrinho, comanda 12, e a gravação dos itens sai sem resposta. */
  async function lancarSemResposta() {
    updatePending.mockImplementationOnce(() => new Promise(() => {}));
    const celular = await abrirCelular();
    pegar(celular.result, SUCO);
    act(() => celular.result.current.setLancComanda("12"));
    act(() => { void celular.result.current.handleLancar(); });
    await waitFor(() => expect(updatePending).toHaveBeenCalledTimes(1));
    expect(updatePending.mock.calls[0][1].items.map((i) => i.name)).toEqual(["Suco"]);
    return celular;
  }

  it("o carrinho volta dizendo em qual comanda ele estava sendo lançado", async () => {
    entrar(LOJA_A, ANA);
    const celular = await lancarSemResposta();
    celular.unmount();

    const { result } = await abrirCelular();
    expect(nomesNoCarrinho(result)).toEqual(["1x Suco"]);
    expect(result.current.toast).toBe(LANCANDO_NA_12);
  });

  // A rodada 315 mudou a regra: pôr outro item não tira a marca, porque o que voltou
  // continua podendo já estar na comanda (até ali ela saía a qualquer mudança).
  it("o aviso continua no próximo recarregar, também com outro item posto, até limpar o carrinho", async () => {
    entrar(LOJA_A, ANA);
    (await lancarSemResposta()).unmount();
    const segunda = await abrirCelular();
    pegar(segunda.result, PAO);
    expect(carrinhoDe(LOJA_A, ANA).lancandoNa).toBe("12");
    segunda.unmount();

    const { result } = await abrirCelular();
    expect(result.current.toast).toBe(LANCANDO_NA_12);
    act(() => result.current.setCartItems([]));
    pegar(result, PAO);
    expect(carrinhoDe(LOJA_A, ANA)).toEqual({ guardadoEm: expect.any(Number), itens: expect.any(Array) });
  });

  // Ajuste da revisão: o aviso passageiro some em 10 segundos, e o garçom pode lançar
  // depois. A marca que está no carrinho vira uma linha fixa no lançamento.
  it("a linha fixa diz que ele pode já estar na comanda, depois que o aviso passageiro some, até sair o que voltou", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    entrar(LOJA_A, ANA);
    (await lancarSemResposta()).unmount();

    const { result } = await abrirCelular();
    act(() => { vi.advanceTimersByTime(11_000); });
    expect(result.current.toast).toBe("");
    const NA_12 = "Este pedido pode já estar na Comanda 12. Confira antes de lançar.";
    expect(result.current.avisoDoCarrinho).toBe(NA_12);
    pegar(result, PAO);
    expect(result.current.avisoDoCarrinho).toBe(NA_12);
    act(() => result.current.handleChangeQty(0, 0));
    expect(nomesNoCarrinho(result)).toEqual(["1x Pão"]);
    expect(result.current.avisoDoCarrinho).toBeNull();
  });

  it("o lançamento que falha tira a marca: recarregar diz só que voltou", async () => {
    entrar(LOJA_A, ANA);
    updatePending.mockResolvedValue({ error: { message: "rede caiu" } });
    const celular = await abrirCelular();
    pegar(celular.result, SUCO);
    act(() => celular.result.current.setLancComanda("12"));
    await act(async () => { await celular.result.current.handleLancar(); });
    expect(celular.result.current.lancErro).toBe("Erro ao lançar. Tente de novo.");
    expect(carrinhoDe(LOJA_A, ANA)).toEqual({ guardadoEm: expect.any(Number), itens: [expect.objectContaining({ name: "Suco" })] });
    celular.unmount();

    const { result } = await abrirCelular();
    expect(result.current.toast).toBe(VOLTOU);
  });

  // Integração da rodada 314 (menor da revisão do ajuste): depois de voltar com a
  // marca da Comanda 12, uma nova tentativa que falha apagava a marca do aparelho,
  // e o próximo recarregar já não lembrava de conferir a comanda.
  it("a nova tentativa que falha devolve ao aparelho a marca da comanda de antes", async () => {
    entrar(LOJA_A, ANA);
    (await lancarSemResposta()).unmount();

    const celular = await abrirCelular();
    expect(celular.result.current.avisoDoCarrinho).toBe("Este pedido pode já estar na Comanda 12. Confira antes de lançar.");
    updatePending.mockResolvedValueOnce({ error: { message: "rede caiu" } });
    act(() => celular.result.current.setLancComanda("15"));
    await act(async () => { await celular.result.current.handleLancar(); });
    expect(celular.result.current.lancErro).toBe("Erro ao lançar. Tente de novo.");
    expect(carrinhoDe(LOJA_A, ANA).lancandoNa).toBe("12");
    celular.unmount();

    const { result } = await abrirCelular();
    expect(result.current.toast).toBe(LANCANDO_NA_12);
  });
});

// Ajuste da revisão (segurança A-1). O botão "Sem internet, lançar pelo Wi-Fi do caixa"
// sai para a página do computador do caixa, em outra origem, onde o garçom monta e lança
// o pedido de novo. O carrinho guardado voltava depois só com "voltou", e o manual
// mandava lançar: o pedido podia ir duas vezes para a cozinha.
describe("o carrinho levado para a página do Wi-Fi do caixa", () => {
  const LEVADO = `O pedido que você estava montando voltou. Ele foi levado para a página do Wi-Fi do caixa e pode já ter sido lançado por lá. ${CONFIRA_NA_COMANDA}`;
  const LINHA = "Este pedido pode já ter sido lançado pela página do Wi-Fi do caixa. Confira na comanda antes de lançar.";

  it("ao tocar no botão, o carrinho guardado fica marcado, e a volta diz que ele foi levado ao caixa", async () => {
    entrar(LOJA_A, ANA, { redeOnline: false, ponteEndereco: "http://192.168.0.10:8787/palm.html" });
    const celular = await abrirCelular();
    pegar(celular.result, SUCO, SUCO);
    act(() => celular.result.current.marcarLevadoAoCaixa());
    expect(carrinhoDe(LOJA_A, ANA).levadoAoCaixa).toBe(true);
    celular.unmount();

    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    expect(nomesNoCarrinho(result)).toEqual(["2x Suco"]);
    expect(result.current.toast).toBe(LEVADO);
    expect(result.current.avisoDoCarrinho).toBe(LINHA);
  });

  it("a marca continua no próximo recarregar e com outro item posto, e sai com o último item que foi levado", async () => {
    entrar(LOJA_A, ANA);
    const celular = await abrirCelular();
    pegar(celular.result, SUCO);
    act(() => celular.result.current.marcarLevadoAoCaixa());
    celular.unmount();
    (await abrirCelular()).unmount();

    const { result } = await abrirCelular();
    expect(result.current.toast).toBe(LEVADO);
    pegar(result, PAO);
    expect(result.current.avisoDoCarrinho).toBe(LINHA);
    act(() => result.current.handleChangeQty(0, 0));
    expect(result.current.avisoDoCarrinho).toBeNull();
    expect(carrinhoDe(LOJA_A, ANA).levadoAoCaixa).toBeUndefined();
  });

  // Integração da rodada 314 (menor da revisão do ajuste): se o navegador volta da
  // página do caixa pela memória, sem recarregar, a tela é a mesma de antes do
  // toque. A marca tem de estar também no carrinho da tela, para a linha fixa
  // aparecer no carrinho e no lançamento.
  it("a tela que volta da memória do navegador, sem recarregar, já mostra a linha fixa", async () => {
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    pegar(result, SUCO);
    expect(result.current.avisoDoCarrinho).toBeNull();
    act(() => result.current.marcarLevadoAoCaixa());
    expect(result.current.avisoDoCarrinho).toBe(LINHA);
    expect(carrinhoDe(LOJA_A, ANA).levadoAoCaixa).toBe(true);
    // Pôr outro item depois não tira a linha; tirar o que foi levado tira.
    pegar(result, PAO);
    expect(result.current.avisoDoCarrinho).toBe(LINHA);
    expect(carrinhoDe(LOJA_A, ANA).levadoAoCaixa).toBe(true);
    act(() => result.current.handleChangeQty(0, 0));
    expect(result.current.avisoDoCarrinho).toBeNull();
  });

  // Quem volta do caixa pela memória, põe outro item e toca de novo no botão levou os dois.
  it("tocar no botão de novo conta também o item posto depois, e a marca não vai para a comanda", async () => {
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    pegar(result, SUCO);
    act(() => result.current.marcarLevadoAoCaixa());
    pegar(result, PAO);
    act(() => result.current.marcarLevadoAoCaixa());
    act(() => result.current.handleChangeQty(0, 0));
    expect(nomesNoCarrinho(result)).toEqual(["1x Pão"]);
    expect(result.current.avisoDoCarrinho).toBe(LINHA);
    act(() => result.current.setLancComanda("7"));
    await act(async () => { await result.current.handleLancar(); });
    const [item] = updatePending.mock.calls.flatMap(([, patch]) => patch.items ?? []);
    expect(item).toMatchObject({ name: "Pão" });
    expect(item).not.toHaveProperty("levadoAoCaixa");
  });

  it("com o carrinho vazio, tocar no botão não grava nada", async () => {
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    act(() => result.current.marcarLevadoAoCaixa());
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
  });
});

// Ajuste 1 da revisão, a junção com a rodada 320 (o pedido pela mesa). O item que veio
// da mesa leva a marca `pedidoDaMesa`, e é ela, gravada na comanda, que tira o pedido
// da lista. O aparelho guardava o item sem a marca: depois de recarregar, o item ia para
// a comanda sem tirar o pedido da lista, e o pedido ia duas vezes para a cozinha.
describe("o pedido da mesa no carrinho e o recarregar", () => {
  // Como o Pôr na comanda da rodada 320 põe no carrinho: o item com a marca do pedido.
  const CHOPE_DA_MESA = { id: 5, name: "Chope", price: 13, qty: 2, category: "Bebidas", obs: ["sem gelo"], pedidoDaMesa: "ped1", _key: 1.5 };
  const MESA = "Os itens do pedido da mesa não ficam guardados no celular: se ele ainda não foi lançado, toque em Ver pedido na aba Comandas.";
  // Ajuste da revisão: com outros itens, o "Ver pedido" é barrado pela rodada 320 (há
  // um pedido no carrinho), então a tela diz o passo completo.
  const MESA_COM_OUTROS = "O pedido que você estava montando voltou, sem os itens do pedido da mesa, que não ficam guardados no celular. "
    + "Confira e lance, ou limpe o carrinho. Depois, se o pedido da mesa ainda não foi lançado, toque em Ver pedido na aba Comandas.";

  it("recarregar traz só o que a pessoa pôs, e lançar o que voltou não manda o pedido da mesa de novo", async () => {
    entrar(LOJA_A, ANA);
    const primeira = await abrirCelular();
    act(() => primeira.result.current.setCartItems([CHOPE_DA_MESA]));
    pegar(primeira.result, PAO);
    expect(carrinhoDe(LOJA_A, ANA)).not.toBeNull();
    primeira.unmount();

    const { result } = await abrirCelular();
    expect(nomesNoCarrinho(result)).toEqual(["1x Pão"]);
    expect(result.current.toast).toBe(MESA_COM_OUTROS);
    act(() => result.current.setLancComanda("7"));
    await act(async () => { await result.current.handleLancar(); });
    expect(updatePending.mock.calls.flatMap(([, patch]) => patch.items ?? []).map((i) => i.name)).toEqual(["Pão"]);
  });

  it("com só o pedido da mesa no carrinho, recarregar volta vazio, diz onde o pedido está e limpa o aparelho", async () => {
    entrar(LOJA_A, ANA);
    const primeira = await abrirCelular();
    act(() => primeira.result.current.setCartItems([CHOPE_DA_MESA]));
    primeira.unmount();

    const { result } = await abrirCelular();
    expect(result.current.cartItems).toEqual([]);
    expect(result.current.toast).toBe(MESA);
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
  });

  // Ajuste da revisão (segurança A-2): com o caixa fechado, o "Verificar de novo"
  // recarrega a página antes de a tela principal mostrar o aviso, e ele se perdia.
  it("só com o pedido da mesa e o caixa fechado, o aviso passa pelo Verificar de novo e aparece quando o caixa abre", async () => {
    entrar(LOJA_A, ANA);
    const primeira = await abrirCelular();
    act(() => primeira.result.current.setCartItems([CHOPE_DA_MESA]));
    primeira.unmount();

    entrar(LOJA_A, ANA, { caixaAberto: false });
    (await abrirCelular()).unmount();

    const { result, rerender } = await abrirCelular();
    expect(result.current.toast).toBe("");
    expect(carrinhoDe(LOJA_A, ANA)).toEqual({ guardadoEm: expect.any(Number), itens: [], pedidoDaMesa: true });
    entrar(LOJA_A, ANA);
    rerender();
    expect(result.current.toast).toBe(MESA);
    // Mostrado na tela principal, o aviso sai do aparelho.
    await waitFor(() => expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull());
  });

  it("com outros itens, o aviso do pedido da mesa continua no próximo recarregar, até o carrinho mudar", async () => {
    entrar(LOJA_A, ANA);
    const primeira = await abrirCelular();
    act(() => primeira.result.current.setCartItems([CHOPE_DA_MESA]));
    pegar(primeira.result, PAO);
    primeira.unmount();
    (await abrirCelular()).unmount();

    const { result } = await abrirCelular();
    expect(result.current.toast).toBe(MESA_COM_OUTROS);
    pegar(result, SUCO);
    expect(carrinhoDe(LOJA_A, ANA).pedidoDaMesa).toBeUndefined();
  });

  // Ajuste da revisão: as perguntas de sair prometiam que os itens do pedido da mesa
  // voltam. O gancho diz quantos itens do carrinho são do pedido da mesa.
  it("o gancho diz quantas unidades do carrinho são do pedido da mesa, para as perguntas de sair", async () => {
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    act(() => result.current.setCartItems([CHOPE_DA_MESA]));
    pegar(result, PAO);
    expect(result.current.qtdDaMesa).toBe(2);
    expect(result.current.qtdTotal).toBe(3);
  });
});

describe("sair do sistema com o pedido sendo montado", () => {
  it("pergunta antes; Sair sem lançar sai e deixa o carrinho guardado para a mesma pessoa", async () => {
    entrar(LOJA_A, ANA);
    const celular = await abrirCelular();
    pegar(celular.result, SUCO);
    act(() => celular.result.current.pedirSair());
    expect(logout).not.toHaveBeenCalled();
    expect(celular.result.current.pedindoSairComCarrinho).toBe(true);
    act(() => celular.result.current.sairSemLancar());
    expect(logout).toHaveBeenCalledTimes(1);
    expect(carrinhoDe(LOJA_A, ANA).itens.map((i) => i.name)).toEqual(["Suco"]);
    celular.unmount();

    const { result } = await abrirCelular();
    expect(nomesNoCarrinho(result)).toEqual(["1x Suco"]);
  });

  it("no aviso de caixa fechado, Sair com o pedido sendo montado também pergunta", async () => {
    entrar(LOJA_A, ANA, { caixaAberto: false });
    carrinhoGuardado(LOJA_A, ANA, [{ id: SUCO.id, name: "Suco", price: 9, qty: 1 }]);
    const { result } = await abrirCelular();
    act(() => result.current.pedirSair());
    expect(logout).not.toHaveBeenCalled();
    expect(result.current.pedindoSair).toBe(true);
    act(() => result.current.confirmarSair());
    expect(logout).toHaveBeenCalledTimes(1);
    expect(carrinhoDe(LOJA_A, ANA)).not.toBeNull();
  });

  it("durante o lançamento, sair não pergunta nem sai: a tela pede para esperar", async () => {
    entrar(LOJA_A, ANA);
    let liberar;
    addPending.mockImplementationOnce(() => new Promise((r) => { liberar = () => r({ error: null }); }));
    const { result } = await abrirCelular();
    pegar(result, SUCO);
    act(() => result.current.setLancComanda("12"));
    act(() => { void result.current.handleLancar(); });
    await waitFor(() => expect(addPending).toHaveBeenCalledTimes(1));
    act(() => result.current.pedirSair());
    expect(logout).not.toHaveBeenCalled();
    expect(result.current.pedindoSairComCarrinho).toBe(false);
    await act(async () => { liberar(); });
    await waitFor(() => expect(result.current.salvando).toBe(false));
  });
});
