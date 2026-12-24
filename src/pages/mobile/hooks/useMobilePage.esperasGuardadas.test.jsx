// @vitest-environment jsdom
//
// Rodada 281 (TD069): o pedido em espera do celular vivia só na memória da tela
// (useState) e sumia ao recarregar a página, ao sair, ao fechar o navegador, no
// "Verificar de novo" do aviso de caixa fechado e no botão de sem internet. O
// garçom perdia o pedido do cliente sem aviso. Agora ele fica guardado no
// aparelho, separado por estabelecimento e por pessoa.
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
const chaveDe = (tenant, usuario) => chaveDasEsperas({ tenant, conta: usuario.auth_id });
const guardadoDe = (tenant, usuario) => JSON.parse(window.localStorage.getItem(chaveDe(tenant, usuario)) ?? "null");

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

/** Monta o carrinho e põe em espera na comanda. */
function porEmEspera(result, comanda, produtos = [SUCO]) {
  for (const p of produtos) act(() => result.current.handleAddProduct(p));
  act(() => result.current.setLancComanda(comanda));
  act(() => result.current.porEmEspera());
}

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

describe("o pedido em espera fica guardado no celular", () => {
  it("é guardado no aparelho a cada mudança, sem esperar a página fechar", async () => {
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    porEmEspera(result, "7", [SUCO, SUCO]);
    const guardado = guardadoDe(LOJA_A, ANA);
    expect(guardado.esperas).toEqual([
      expect.objectContaining({ comanda: "7", items: [expect.objectContaining({ id: SUCO.id, qty: 2 })] }),
    ]);
    porEmEspera(result, "9", [PAO]);
    expect(guardadoDe(LOJA_A, ANA).esperas.map((e) => e.comanda)).toEqual(["7", "9"]);
  });

  it("recarregar a página (ou fechar e abrir) traz as esperas de volta, e a tela diz", async () => {
    entrar(LOJA_A, ANA);
    const primeira = await abrirCelular();
    porEmEspera(primeira.result, "7", [SUCO, SUCO]);
    porEmEspera(primeira.result, "9", [PAO]);
    primeira.unmount();

    const { result } = await abrirCelular();
    expect(result.current.esperas.map((e) => e.comanda)).toEqual(["7", "9"]);
    expect(result.current.esperas[0].items[0]).toMatchObject({ id: SUCO.id, name: "Suco", price: 9, qty: 2 });
    expect(result.current.toast).toBe("2 pedidos em espera voltaram. Revise e envie.");
  });

  it("tirar uma espera da lista também tira do aparelho", async () => {
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    porEmEspera(result, "7");
    porEmEspera(result, "9", [PAO]);
    act(() => result.current.setEsperas((lista) => lista.filter((e) => e.comanda !== "7")));
    expect(guardadoDe(LOJA_A, ANA).esperas.map((e) => e.comanda)).toEqual(["9"]);
    act(() => result.current.setEsperas([]));
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
  });

  it("outra pessoa no mesmo aparelho não vê as esperas de quem saiu, e elas voltam para quem as guardou", async () => {
    entrar(LOJA_A, ANA);
    const daAna = await abrirCelular();
    porEmEspera(daAna.result, "7");
    daAna.unmount();

    entrar(LOJA_A, BIA);
    const daBia = await abrirCelular();
    expect(daBia.result.current.esperas).toEqual([]);
    porEmEspera(daBia.result, "12", [PAO]);
    daBia.unmount();

    entrar(LOJA_A, ANA);
    const deVolta = await abrirCelular();
    expect(deVolta.result.current.esperas.map((e) => e.comanda)).toEqual(["7"]);
  });

  it("outro estabelecimento no mesmo aparelho não vê as esperas", async () => {
    entrar(LOJA_A, ANA);
    const primeira = await abrirCelular();
    porEmEspera(primeira.result, "7");
    primeira.unmount();

    entrar(LOJA_B, ANA);
    const { result } = await abrirCelular();
    expect(result.current.esperas).toEqual([]);
    expect(result.current.toast).toBe("");
  });

  it("com o token de outra conta no navegador (outra aba entrou), não lê nem grava as esperas de ninguém", async () => {
    guardarEsperas({ tenant: LOJA_A, conta: BIA.auth_id }, [{ comanda: "12", mesa: "", apelido: "", items: [{ ...PAO, qty: 1 }], guardadaEm: Date.now() }]);
    entrar(LOJA_A, ANA);
    guardarTokenDeTeste(tokenDe({ tenantId: LOJA_A, authId: BIA.auth_id }));
    const { result } = await abrirCelular();
    expect(result.current.esperas).toEqual([]);
    porEmEspera(result, "7");
    expect(guardadoDe(LOJA_A, BIA).esperas.map((e) => e.comanda)).toEqual(["12"]);
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
    expect(result.current.esperasGuardadas).toBe(false);
  });

  it("dado corrompido no aparelho não derruba a tela: as esperas começam vazias e voltam a ser guardadas", async () => {
    entrar(LOJA_A, ANA);
    window.localStorage.setItem(chaveDe(LOJA_A, ANA), "{isto não é json");
    const { result } = await abrirCelular();
    expect(result.current.esperas).toEqual([]);
    porEmEspera(result, "7");
    expect(guardadoDe(LOJA_A, ANA).esperas.map((e) => e.comanda)).toEqual(["7"]);
  });

  it("a espera guardada há mais de duas horas não volta, e a tela diz que foi descartada", async () => {
    entrar(LOJA_A, ANA);
    guardarEsperas({ tenant: LOJA_A, conta: ANA.auth_id }, [
      { comanda: "7", mesa: "", apelido: "", items: [{ ...SUCO, qty: 1 }], guardadaEm: Date.now() - VALIDADE_DA_ESPERA_MS - MINUTO },
      { comanda: "9", mesa: "", apelido: "", items: [{ ...PAO, qty: 1 }], guardadaEm: Date.now() - 10 * MINUTO },
    ]);
    const { result } = await abrirCelular();
    expect(result.current.esperas.map((e) => e.comanda)).toEqual(["9"]);
    expect(result.current.toast).toBe("1 pedido em espera voltou. Revise e envie. 1 pedido em espera tinha mais de 2 horas e foi descartado.");
  });

  it("juntar mais itens numa espera renova a hora dela", async () => {
    entrar(LOJA_A, ANA);
    guardarEsperas({ tenant: LOJA_A, conta: ANA.auth_id }, [
      { comanda: "7", mesa: "", apelido: "", items: [{ ...SUCO, qty: 1 }], guardadaEm: Date.now() - 90 * MINUTO },
    ]);
    const { result } = await abrirCelular();
    const antes = Date.now();
    porEmEspera(result, "7", [PAO]);
    const [renovada] = guardadoDe(LOJA_A, ANA).esperas;
    expect(renovada.items.map((i) => i.name)).toEqual(["Suco", "Pão"]);
    expect(renovada.guardadaEm).toBeGreaterThanOrEqual(antes);
  });

  it("enviar tira do aparelho cada espera que chegou ao banco: recarregar no meio do envio não manda de novo a que já foi", async () => {
    entrar(LOJA_A, ANA);
    let primeira = true;
    // A segunda comanda fica no caminho (internet lenta) e a pessoa recarrega.
    addPending.mockImplementation(() => {
      if (primeira) { primeira = false; return Promise.resolve({ error: null }); }
      return new Promise(() => {});
    });
    const celular = await abrirCelular();
    porEmEspera(celular.result, "7");
    porEmEspera(celular.result, "9", [PAO]);
    act(() => { void celular.result.current.enviarEsperas(); });
    await waitFor(() => expect(guardadoDe(LOJA_A, ANA).esperas.map((e) => e.comanda)).toEqual(["9"]));
    celular.unmount();

    const { result } = await abrirCelular();
    expect(result.current.esperas.map((e) => e.comanda)).toEqual(["9"]);
  });

  it("a espera que falha ao enviar continua guardada", async () => {
    entrar(LOJA_A, ANA);
    addPending.mockResolvedValue({ error: { message: "rede caiu" } });
    const { result } = await abrirCelular();
    porEmEspera(result, "7");
    await act(async () => { await result.current.enviarEsperas(); });
    expect(result.current.esperas).toEqual([expect.objectContaining({ comanda: "7", erro: "Erro ao enviar. Tente de novo." })]);
    expect(guardadoDe(LOJA_A, ANA).esperas.map((e) => e.comanda)).toEqual(["7"]);
  });

  // Ajuste 1 da revisão: a gravação que falhava deixava a lista anterior no
  // aparelho, e a espera que já tinha chegado ao banco voltava ao recarregar,
  // com o aviso de revisar e enviar: o garçom mandaria de novo para a cozinha.
  it("aparelho sem espaço no meio do trabalho: a espera que chegou ao banco não volta depois de recarregar", async () => {
    entrar(LOJA_A, ANA);
    const celular = await abrirCelular();
    porEmEspera(celular.result, "7");
    expect(guardadoDe(LOJA_A, ANA).esperas.map((e) => e.comanda)).toEqual(["7"]);
    const setItemOriginal = Storage.prototype.setItem;
    const cheio = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (chave, valor) {
      if (String(chave).startsWith("kora.esperas")) throw new DOMException("cheio", "QuotaExceededError");
      return setItemOriginal.call(this, chave, valor);
    });
    porEmEspera(celular.result, "9", [PAO]);
    let primeira = true;
    addPending.mockImplementation(() => {
      if (primeira) { primeira = false; return Promise.resolve({ error: null }); }
      return Promise.resolve({ error: { message: "rede caiu" } });
    });
    await act(async () => { await celular.result.current.enviarEsperas(); });
    expect(celular.result.current.esperas.map((e) => e.comanda)).toEqual(["9"]);
    celular.unmount();
    cheio.mockRestore();

    const { result } = await abrirCelular();
    expect(result.current.esperas).toEqual([]);
    expect(result.current.toast).toBe("");
  });

  it("quando o login do navegador volta a ser da pessoa, a lista da tela é gravada de novo", async () => {
    entrar(LOJA_A, ANA);
    const { result, rerender } = await abrirCelular();
    porEmEspera(result, "7");
    guardarTokenDeTeste(tokenDe({ tenantId: LOJA_A, authId: BIA.auth_id }));
    porEmEspera(result, "9", [PAO]);
    expect(result.current.esperasGuardadas).toBe(false);

    guardarTokenDeTeste(tokenDe({ tenantId: LOJA_A, authId: ANA.auth_id }));
    rerender();
    expect(result.current.esperasGuardadas).toBe(true);
    expect(guardadoDe(LOJA_A, ANA).esperas.map((e) => e.comanda)).toEqual(["7", "9"]);
  });

  it("com o login do navegador de outra conta, a lista que muda sai do aparelho: a espera enviada não volta", async () => {
    entrar(LOJA_A, ANA);
    const celular = await abrirCelular();
    porEmEspera(celular.result, "7");
    guardarTokenDeTeste(tokenDe({ tenantId: LOJA_A, authId: BIA.auth_id }));
    celular.rerender();
    // Sem mudança na lista, a cópia do aparelho continua certa e fica.
    expect(guardadoDe(LOJA_A, ANA).esperas.map((e) => e.comanda)).toEqual(["7"]);
    expect(celular.result.current.esperasGuardadas).toBe(true);

    await act(async () => { await celular.result.current.enviarEsperas(); });
    expect(addPending).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
    celular.unmount();

    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    expect(result.current.esperas).toEqual([]);
  });

  it("com o caixa fechado ao abrir, o aviso das esperas que voltaram espera o caixa abrir", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    entrar(LOJA_A, ANA, { caixaAberto: false });
    guardarEsperas({ tenant: LOJA_A, conta: ANA.auth_id }, [
      { comanda: "7", mesa: "", apelido: "", items: [{ ...SUCO, qty: 1 }], guardadaEm: Date.now() },
    ]);
    const { result, rerender } = await abrirCelular();
    expect(result.current.esperas.map((e) => e.comanda)).toEqual(["7"]);
    // A Guarda de caixa fechado ocupa a tela e não desenha o aviso.
    act(() => { vi.advanceTimersByTime(6000); });
    expect(result.current.toast).toBe("");

    entrar(LOJA_A, ANA);
    rerender();
    expect(result.current.toast).toBe("1 pedido em espera voltou. Revise e envie.");
  });

  // Ajuste 2 da revisão: na falha por cota, apagar a chave perdia também as
  // esperas antigas que nunca foram enviadas. Cota como a do navegador: trocar
  // por um texto maior falha, por um menor ou igual passa.
  it("aparelho com a cota cheia: a espera guardada que não mudou continua no aparelho, e a enviada não volta", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    entrar(LOJA_A, ANA);
    const celular = await abrirCelular();
    porEmEspera(celular.result, "7");
    porEmEspera(celular.result, "9", [PAO]);
    expect(guardadoDe(LOJA_A, ANA).esperas.map((e) => e.comanda)).toEqual(["7", "9"]);

    const setItemOriginal = Storage.prototype.setItem;
    const getItemOriginal = Storage.prototype.getItem;
    const cheio = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (chave, valor) {
      const antes = getItemOriginal.call(this, chave) ?? "";
      if (String(chave).startsWith("kora.esperas") && String(valor).length > antes.length) {
        throw new DOMException("cheio", "QuotaExceededError");
      }
      return setItemOriginal.call(this, chave, valor);
    });
    // Mais um item na 9: a lista cresce e não cabe. A 7 não mudou e fica.
    act(() => { vi.advanceTimersByTime(1000); });
    porEmEspera(celular.result, "9", [SUCO]);
    expect(celular.result.current.esperasGuardadas).toBe(false);
    expect(guardadoDe(LOJA_A, ANA).esperas.map((e) => e.comanda)).toEqual(["7"]);

    // A 9 chega ao banco, a 7 falha.
    addPending.mockImplementation((order) => Promise.resolve(order.comanda === "7" ? { error: { message: "rede caiu" } } : { error: null }));
    await act(async () => { await celular.result.current.enviarEsperas(); });
    expect(celular.result.current.esperas.map((e) => e.comanda)).toEqual(["7"]);
    celular.unmount();
    cheio.mockRestore();

    const { result } = await abrirCelular();
    expect(result.current.esperas.map((e) => e.comanda)).toEqual(["7"]);
    expect(result.current.toast).toBe("1 pedido em espera voltou. Revise e envie.");
  });

  // Ajuste 2 da revisão: com o login do navegador de outra conta, qualquer
  // mudança na lista apagava do aparelho a cópia da pessoa, inclusive as não
  // enviadas.
  it("com o login do navegador de outra conta, a espera que sai da lista sai do aparelho e a que continua igual fica", async () => {
    entrar(LOJA_A, ANA);
    const celular = await abrirCelular();
    porEmEspera(celular.result, "7");
    porEmEspera(celular.result, "9", [PAO]);
    guardarTokenDeTeste(tokenDe({ tenantId: LOJA_A, authId: BIA.auth_id }));
    act(() => celular.result.current.setEsperas((lista) => lista.filter((e) => e.comanda !== "7")));
    expect(guardadoDe(LOJA_A, ANA).esperas.map((e) => e.comanda)).toEqual(["9"]);
    // A lista da tela inteira está no aparelho: a tela pode prometer.
    expect(celular.result.current.esperasGuardadas).toBe(true);
    // A nova não dá para guardar com o login de outra conta, e a tela avisa.
    porEmEspera(celular.result, "12");
    expect(guardadoDe(LOJA_A, ANA).esperas.map((e) => e.comanda)).toEqual(["9"]);
    expect(celular.result.current.esperasGuardadas).toBe(false);
    celular.unmount();

    // A outra pessoa não vê nada; a dona encontra a 9.
    entrar(LOJA_A, BIA);
    const daBia = await abrirCelular();
    expect(daBia.result.current.esperas).toEqual([]);
    daBia.unmount();
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    expect(result.current.esperas.map((e) => e.comanda)).toEqual(["9"]);
  });

  // Ajuste 2 da revisão (A-1): só o botão desabilitado impedia pôr em espera
  // durante o envio; um chamador futuro abriria o pedido em dobro.
  it("com um envio em andamento, pôr em espera não faz nada", async () => {
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    act(() => result.current.handleAddProduct(SUCO));
    act(() => result.current.setLancComanda("7"));
    act(() => result.current.setSalvando(true));
    act(() => result.current.porEmEspera());
    expect(result.current.esperas).toEqual([]);
    expect(result.current.cartItems).toHaveLength(1);
    expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull();
  });

  it("aparelho sem espaço: a tela avisa que não deu para guardar", async () => {
    entrar(LOJA_A, ANA);
    const setItemOriginal = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (chave, valor) {
      if (String(chave).startsWith("kora.esperas")) throw new DOMException("cheio", "QuotaExceededError");
      return setItemOriginal.call(this, chave, valor);
    });
    const { result } = await abrirCelular();
    porEmEspera(result, "7");
    expect(result.current.esperas).toHaveLength(1);
    expect(result.current.esperasGuardadas).toBe(false);
    expect(result.current.toast).toBe("Não deu para guardar os pedidos em espera neste celular. Envie antes de sair ou recarregar.");
  });
});

describe("sair do sistema com pedido em espera", () => {
  it("sem espera, sai direto", async () => {
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    act(() => result.current.pedirSair());
    expect(logout).toHaveBeenCalledTimes(1);
    expect(result.current.pedindoSair).toBe(false);
  });

  it("com espera, pergunta antes; desistir não sai, confirmar sai e as esperas ficam guardadas", async () => {
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    porEmEspera(result, "7");
    act(() => result.current.pedirSair());
    expect(logout).not.toHaveBeenCalled();
    expect(result.current.pedindoSair).toBe(true);
    expect(result.current.esperasGuardadas).toBe(true);

    act(() => result.current.cancelarSair());
    expect(result.current.pedindoSair).toBe(false);
    expect(logout).not.toHaveBeenCalled();

    act(() => result.current.pedirSair());
    act(() => result.current.confirmarSair());
    expect(logout).toHaveBeenCalledTimes(1);
    expect(guardadoDe(LOJA_A, ANA).esperas.map((e) => e.comanda)).toEqual(["7"]);
  });

  // Ajuste 2 da revisão (B-1): sair durante o Enviar todos deixava no aparelho
  // as esperas que o envio continuava mandando, e elas voltavam com "Revise e
  // envie": pedido em dobro na cozinha e na conta.
  it("durante o envio, sair não pergunta nem sai: a tela pede para esperar o envio terminar", async () => {
    entrar(LOJA_A, ANA);
    let liberar;
    addPending.mockImplementationOnce(() => new Promise((r) => { liberar = () => r({ error: null }); }));
    const { result } = await abrirCelular();
    porEmEspera(result, "7");
    act(() => { void result.current.enviarEsperas(); });
    await waitFor(() => expect(addPending).toHaveBeenCalledTimes(1));
    act(() => result.current.setShowEsperas(false));
    act(() => result.current.pedirSair());
    expect(result.current.pedindoSair).toBe(false);
    expect(logout).not.toHaveBeenCalled();
    expect(result.current.toast).toBe("Os pedidos estão sendo enviados. Espere terminar para sair.");

    await act(async () => { liberar(); });
    await waitFor(() => expect(result.current.salvando).toBe(false));
    act(() => result.current.pedirSair());
    expect(logout).toHaveBeenCalledTimes(1);
  });

  // A sonda da revisão de segurança: Ana põe 7 e 9 em espera, Enviar todos com
  // a 7 segurada, fecha a folha, tenta sair, e a tela sai assim mesmo (a saída
  // automática, por exemplo). O envio continua: o que ele manda tem de sair do
  // aparelho sem depender da tela, e nada pode voltar para ser enviado de novo.
  it("a tela que sai no meio do envio não deixa no aparelho o que o envio continua mandando", async () => {
    entrar(LOJA_A, ANA);
    let liberar7;
    addPending.mockImplementationOnce(() => new Promise((r) => { liberar7 = () => r({ error: null }); }));
    const celular = await abrirCelular();
    porEmEspera(celular.result, "7");
    porEmEspera(celular.result, "9", [PAO]);
    act(() => { void celular.result.current.enviarEsperas(); });
    await waitFor(() => expect(addPending).toHaveBeenCalledTimes(1));
    act(() => celular.result.current.setShowEsperas(false));
    act(() => celular.result.current.pedirSair());
    expect(logout).not.toHaveBeenCalled();
    celular.unmount();

    await act(async () => { liberar7(); });
    await waitFor(() => expect(addPending).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(window.localStorage.getItem(chaveDe(LOJA_A, ANA))).toBeNull());

    const { result } = await abrirCelular();
    expect(result.current.esperas).toEqual([]);
    expect(result.current.toast).toBe("");
    expect(addPending.mock.calls.map(([order]) => order.comanda)).toEqual(["7", "9"]);
  });

  // Ajuste 2 da revisão (A-2): "Revisar e enviar" terminava na aba Comandas,
  // longe do botão de sair, e a pessoa que pediu para sair não achava como.
  it("revisar e enviar, vindo da pergunta de sair, termina a saída quando tudo foi enviado", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    porEmEspera(result, "7");
    porEmEspera(result, "9", [PAO]);
    act(() => result.current.pedirSair());
    act(() => result.current.revisarAntesDeSair());
    await act(async () => { await result.current.enviarEsperas(); });
    expect(result.current.toast).toBe("2 pedidos enviados. Saindo do sistema.");
    expect(result.current.showEsperas).toBe(false);
    expect(result.current.aba).toBe("pedido");
    act(() => { vi.advanceTimersByTime(2000); });
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("revisar e enviar, vindo da pergunta de sair: se algum falha, fica na lista com o erro e não sai", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    entrar(LOJA_A, ANA);
    addPending.mockImplementation((order) => Promise.resolve(order.comanda === "9" ? { error: { message: "rede caiu" } } : { error: null }));
    const { result } = await abrirCelular();
    porEmEspera(result, "7");
    porEmEspera(result, "9", [PAO]);
    act(() => result.current.pedirSair());
    act(() => result.current.revisarAntesDeSair());
    await act(async () => { await result.current.enviarEsperas(); });
    expect(result.current.showEsperas).toBe(true);
    expect(result.current.esperas).toEqual([expect.objectContaining({ comanda: "9", erro: "Erro ao enviar. Tente de novo." })]);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(logout).not.toHaveBeenCalled();

    // Tentar de novo, já sem o pedido de sair, não tira a pessoa do sistema.
    addPending.mockResolvedValue({ error: null });
    await act(async () => { await result.current.enviarEsperas(); });
    act(() => { vi.advanceTimersByTime(5000); });
    expect(logout).not.toHaveBeenCalled();
  });

  // Segundo ajuste da revisão (a sonda S2): sem internet, o aviso dizia "1 pedido
  // enviado. Saindo do sistema." e o celular saía, mas o pedido só tinha entrado
  // na fila do aparelho, que só sobe com alguém no sistema. A cozinha ficava sem
  // o pedido até alguém entrar de novo neste celular.
  it("sem internet, revisar e enviar, vindo da pergunta de sair, não sai: a tela diz que os pedidos ficaram para enviar", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    entrar(LOJA_A, ANA, { redeOnline: false });
    addPending.mockResolvedValue({ error: null, offline: true });
    updatePending.mockResolvedValue({ error: null, offline: true });
    const { result } = await abrirCelular();
    porEmEspera(result, "7");
    act(() => result.current.pedirSair());
    act(() => result.current.revisarAntesDeSair());
    await act(async () => { await result.current.enviarEsperas(); });
    expect(result.current.toast).toBe(
      "Sem internet, 1 pedido ficou guardado para enviar e vai para a cozinha quando ela voltar. Continue no sistema até lá.",
    );
    expect(result.current.showEsperas).toBe(false);
    expect(result.current.esperas).toEqual([]);
    act(() => { vi.advanceTimersByTime(10000); });
    expect(logout).not.toHaveBeenCalled();
  });

  it("a internet cai no meio: com algum pedido na fila do aparelho, revisar e enviar também não sai", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    entrar(LOJA_A, ANA);
    // A 7 chega ao banco; a 9 cai na fila (a gravação dos itens dá erro de rede).
    updatePending.mockImplementation((id, mudanca) => Promise.resolve(
      mudanca.items?.some((i) => i.name === "Pão") ? { error: null, offline: true } : { error: null },
    ));
    const { result } = await abrirCelular();
    porEmEspera(result, "7");
    porEmEspera(result, "9", [PAO]);
    act(() => result.current.pedirSair());
    act(() => result.current.revisarAntesDeSair());
    await act(async () => { await result.current.enviarEsperas(); });
    expect(result.current.toast).toBe(
      "Sem internet, 1 pedido ficou guardado para enviar e vai para a cozinha quando ela voltar. Continue no sistema até lá.",
    );
    act(() => { vi.advanceTimersByTime(10000); });
    expect(logout).not.toHaveBeenCalled();
  });

  it("fechar a lista depois de vir da pergunta de sair desiste da saída", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    porEmEspera(result, "7");
    act(() => result.current.pedirSair());
    act(() => result.current.revisarAntesDeSair());
    act(() => result.current.setShowEsperas(false));
    act(() => result.current.setShowEsperas(true));
    await act(async () => { await result.current.enviarEsperas(); });
    act(() => { vi.advanceTimersByTime(5000); });
    expect(logout).not.toHaveBeenCalled();
    expect(result.current.aba).toBe("comandas");
  });

  it("revisar antes de sair fecha a pergunta e abre a lista de esperas", async () => {
    entrar(LOJA_A, ANA);
    const { result } = await abrirCelular();
    porEmEspera(result, "7");
    act(() => result.current.pedirSair());
    act(() => result.current.revisarAntesDeSair());
    expect(result.current.pedindoSair).toBe(false);
    expect(result.current.showEsperas).toBe(true);
    expect(logout).not.toHaveBeenCalled();
  });
});
