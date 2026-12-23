// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  PREFIXO_DAS_ESPERAS, donoDasEsperas, chaveDasEsperas, lerEsperasGuardadas, guardarEsperas,
  esquecerEsperasGuardadas,
} from "./esperasGuardadas";
import { VALIDADE_DA_ESPERA_MS } from "@/features/comandas/regras/esperasGuardadas";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";

/**
 * Rodada 281 (TD069): onde o pedido em espera do celular mora no aparelho. A
 * chave é a da cópia offline (o estabelecimento do token da sessão) mais a
 * pessoa (a conta do token, a mesma do usuário na tela).
 */

const LOJA_A = "aaaaaaaa-0000-0000-0000-000000000001";
const LOJA_B = "bbbbbbbb-0000-0000-0000-000000000002";
const ANA = { id: 1, name: "Ana", username: "ana", role: "garcom", auth_id: "auth-ana" };
const BIA = { id: 2, name: "Bia", username: "bia", role: "garcom", auth_id: "auth-bia" };

const AGORA = Date.parse("2026-12-23T20:00:00Z");
const MINUTO = 60 * 1000;
const SUCO = { id: 1, name: "Suco", price: 9, qty: 2 };
const espera = (comanda = "7", extra = {}) => ({ comanda, mesa: "", apelido: "", items: [SUCO], guardadaEm: AGORA, ...extra });

const entrar = (tenantId, usuario) => guardarTokenDeTeste(tokenDe({ tenantId, authId: usuario.auth_id }));

beforeEach(() => {
  window.localStorage.clear();
});

describe("donoDasEsperas, de quem são as esperas deste aparelho", () => {
  it("é o estabelecimento e a conta do token, quando a conta é a de quem está na tela", () => {
    entrar(LOJA_A, ANA);
    expect(donoDasEsperas(ANA)).toEqual({ tenant: LOJA_A, conta: "auth-ana" });
  });

  it("sem ninguém na tela, sem token, ou com o token de outra conta, não há dono", () => {
    expect(donoDasEsperas(ANA)).toBeNull();
    entrar(LOJA_A, BIA);
    expect(donoDasEsperas(ANA)).toBeNull();
    expect(donoDasEsperas(null)).toBeNull();
    expect(donoDasEsperas({ ...ANA, auth_id: undefined })).toBeNull();
  });

  it("token sem estabelecimento (Console) não tem dono", () => {
    guardarTokenDeTeste(tokenDe({ tenantId: undefined, authId: ANA.auth_id }));
    expect(donoDasEsperas(ANA)).toBeNull();
  });
});

describe("guardar e ler as esperas no aparelho", () => {
  const ANA_A = { tenant: LOJA_A, conta: "auth-ana" };

  it("o que é guardado volta para o mesmo dono", () => {
    expect(guardarEsperas(ANA_A, [espera("7"), espera("9")], { agora: AGORA })).toBe(true);
    const lidas = lerEsperasGuardadas(ANA_A, { agora: AGORA + MINUTO });
    expect(lidas.esperas.map((e) => e.comanda)).toEqual(["7", "9"]);
    expect(lidas.esperas[0].items).toEqual([SUCO]);
    expect(lidas.vencidas).toBe(0);
  });

  it("outra pessoa, ou outro estabelecimento, não lê as esperas de quem guardou", () => {
    guardarEsperas(ANA_A, [espera()], { agora: AGORA });
    expect(lerEsperasGuardadas({ tenant: LOJA_A, conta: "auth-bia" }, { agora: AGORA }).esperas).toEqual([]);
    expect(lerEsperasGuardadas({ tenant: LOJA_B, conta: "auth-ana" }, { agora: AGORA }).esperas).toEqual([]);
    // E a de quem guardou continua lá.
    expect(lerEsperasGuardadas(ANA_A, { agora: AGORA }).esperas).toHaveLength(1);
  });

  it("cada pessoa tem a sua chave: guardar as de uma não apaga as da outra", () => {
    const BIA_A = { tenant: LOJA_A, conta: "auth-bia" };
    guardarEsperas(ANA_A, [espera("7")], { agora: AGORA });
    guardarEsperas(BIA_A, [espera("9")], { agora: AGORA });
    expect(lerEsperasGuardadas(ANA_A, { agora: AGORA }).esperas.map((e) => e.comanda)).toEqual(["7"]);
    expect(lerEsperasGuardadas(BIA_A, { agora: AGORA }).esperas.map((e) => e.comanda)).toEqual(["9"]);
  });

  it("o carimbo de dentro também é conferido: a cópia movida para a chave de outro não é lida", () => {
    guardarEsperas(ANA_A, [espera()], { agora: AGORA });
    const BIA_A = { tenant: LOJA_A, conta: "auth-bia" };
    window.localStorage.setItem(chaveDasEsperas(BIA_A), window.localStorage.getItem(chaveDasEsperas(ANA_A)));
    expect(lerEsperasGuardadas(BIA_A, { agora: AGORA }).esperas).toEqual([]);
  });

  it("guarda só o necessário: nada do produto que a comanda não usa, nada de erro da tela", () => {
    const produto = { ...SUCO, _key: 1, active: true, codigo_barras: "789", tenant_id: LOJA_A, acabou: { acabou_por: "Bea" } };
    guardarEsperas(ANA_A, [espera("7", { items: [produto], erro: "Em uso por Bia. Aguarde liberar e envie de novo." })], { agora: AGORA });
    const bruto = window.localStorage.getItem(chaveDasEsperas(ANA_A));
    for (const sobra of ["codigo_barras", "tenant_id", "acabou", "_key", "Em uso por", "active"]) expect(bruto).not.toContain(sobra);
    expect(JSON.parse(bruto)).toMatchObject({ __tenant: LOJA_A, __conta: "auth-ana" });
  });

  it("lista vazia apaga a chave, em vez de deixar sobra no aparelho", () => {
    guardarEsperas(ANA_A, [espera()], { agora: AGORA });
    expect(guardarEsperas(ANA_A, [], { agora: AGORA })).toBe(true);
    expect(window.localStorage.getItem(chaveDasEsperas(ANA_A))).toBeNull();
  });

  it("a espera vencida não volta, a conta diz quantas, e a chave sem nada válido sai do aparelho", () => {
    guardarEsperas(ANA_A, [espera("7", { guardadaEm: AGORA - VALIDADE_DA_ESPERA_MS - MINUTO })], { agora: AGORA });
    expect(lerEsperasGuardadas(ANA_A, { agora: AGORA })).toEqual({ esperas: [], vencidas: 1 });
    expect(window.localStorage.getItem(chaveDasEsperas(ANA_A))).toBeNull();
  });

  it("ler apaga do aparelho as esperas vencidas de outras pessoas, e deixa as válidas", () => {
    const BIA_A = { tenant: LOJA_A, conta: "auth-bia" };
    const CAIO_B = { tenant: LOJA_B, conta: "auth-caio" };
    guardarEsperas(BIA_A, [espera("7", { guardadaEm: AGORA - VALIDADE_DA_ESPERA_MS - MINUTO })], { agora: AGORA });
    guardarEsperas(CAIO_B, [espera("9")], { agora: AGORA });
    window.localStorage.setItem(`${PREFIXO_DAS_ESPERAS}lixo`, "{não é json");
    window.localStorage.setItem("outra.chave", "fica");
    lerEsperasGuardadas(ANA_A, { agora: AGORA });
    expect(window.localStorage.getItem(chaveDasEsperas(BIA_A))).toBeNull();
    expect(window.localStorage.getItem(`${PREFIXO_DAS_ESPERAS}lixo`)).toBeNull();
    expect(window.localStorage.getItem(chaveDasEsperas(CAIO_B))).not.toBeNull();
    expect(window.localStorage.getItem("outra.chave")).toBe("fica");
  });

  it("dado corrompido no aparelho não lança e volta vazio", () => {
    for (const bruto of ["{não é json", "null", "42", "[]", JSON.stringify({ __tenant: LOJA_A, __conta: "auth-ana", esperas: "x" })]) {
      window.localStorage.setItem(chaveDasEsperas(ANA_A), bruto);
      expect(lerEsperasGuardadas(ANA_A, { agora: AGORA }), bruto).toEqual({ esperas: [], vencidas: 0 });
    }
  });

  it("aparelho sem espaço (cota cheia) ou bloqueado: guardar diz que não guardou e não lança", () => {
    const cheio = {
      getItem: () => null, removeItem: () => {}, key: () => null, length: 0,
      setItem: () => { throw new DOMException("cheio", "QuotaExceededError"); },
    };
    expect(guardarEsperas(ANA_A, [espera()], { agora: AGORA, storage: cheio })).toBe(false);
    const bloqueado = { getItem: () => { throw new Error("bloqueado"); }, key: () => { throw new Error("bloqueado"); }, length: 1 };
    expect(lerEsperasGuardadas(ANA_A, { agora: AGORA, storage: bloqueado })).toEqual({ esperas: [], vencidas: 0 });
  });

  // Ajuste 1 da revisão: a gravação que falhava deixava a lista anterior no
  // aparelho, e a espera que já tinha chegado ao banco voltava ao recarregar.
  it("a gravação que falha tira do aparelho a lista velha, para ela não trazer de volta o que já foi enviado", () => {
    guardarEsperas(ANA_A, [espera("7")], { agora: AGORA });
    const cheio = {
      getItem: (c) => window.localStorage.getItem(c),
      removeItem: (c) => window.localStorage.removeItem(c),
      key: (i) => window.localStorage.key(i),
      get length() { return window.localStorage.length; },
      setItem: () => { throw new DOMException("cheio", "QuotaExceededError"); },
    };
    expect(guardarEsperas(ANA_A, [espera("9")], { agora: AGORA, storage: cheio })).toBe(false);
    expect(window.localStorage.getItem(chaveDasEsperas(ANA_A))).toBeNull();
    expect(lerEsperasGuardadas(ANA_A, { agora: AGORA }).esperas).toEqual([]);
  });

  it("esquecer as esperas de uma chave tira só ela do aparelho, e só chave de espera", () => {
    const BIA_A = { tenant: LOJA_A, conta: "auth-bia" };
    guardarEsperas(ANA_A, [espera("7")], { agora: AGORA });
    guardarEsperas(BIA_A, [espera("9")], { agora: AGORA });
    window.localStorage.setItem("outra.chave", "fica");
    esquecerEsperasGuardadas(chaveDasEsperas(ANA_A));
    esquecerEsperasGuardadas("outra.chave");
    esquecerEsperasGuardadas(null);
    expect(window.localStorage.getItem(chaveDasEsperas(ANA_A))).toBeNull();
    expect(window.localStorage.getItem(chaveDasEsperas(BIA_A))).not.toBeNull();
    expect(window.localStorage.getItem("outra.chave")).toBe("fica");
    const bloqueado = { removeItem: () => { throw new Error("bloqueado"); } };
    expect(() => esquecerEsperasGuardadas(chaveDasEsperas(BIA_A), { storage: bloqueado })).not.toThrow();
  });

  it("sem dono, nem guarda nem lê", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    expect(guardarEsperas(null, [espera()], { agora: AGORA })).toBe(false);
    expect(setItem).not.toHaveBeenCalled();
    expect(lerEsperasGuardadas(null, { agora: AGORA })).toEqual({ esperas: [], vencidas: 0 });
    setItem.mockRestore();
  });
});
