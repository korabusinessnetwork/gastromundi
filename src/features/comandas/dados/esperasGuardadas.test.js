// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  PREFIXO_DAS_ESPERAS, donoDasEsperas, chaveDasEsperas, lerEsperasGuardadas, guardarEsperas,
  deixarSoAsIguais, tirarEsperaDoAparelho, marcarEsperasLevadasAoCaixa,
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

/**
 * O aparelho com a cota cheia, como no navegador: trocar o que está guardado
 * por um texto maior falha, por um menor ou igual passa (ajuste 2 da revisão).
 */
const comCotaCheia = () => ({
  getItem: (c) => window.localStorage.getItem(c),
  removeItem: (c) => window.localStorage.removeItem(c),
  key: (i) => window.localStorage.key(i),
  get length() { return window.localStorage.length; },
  setItem: (c, v) => {
    if (String(v).length > (window.localStorage.getItem(c) ?? "").length) throw new DOMException("cheio", "QuotaExceededError");
    window.localStorage.setItem(c, v);
  },
});
const bloqueadoParaGravar = () => ({ ...comCotaCheia(), setItem: () => { throw new DOMException("cheio", "QuotaExceededError"); } });
const comandasNoAparelho = (dono) => JSON.parse(window.localStorage.getItem(chaveDasEsperas(dono)) ?? "null")?.esperas.map((e) => e.comanda) ?? null;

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
  // Ajuste 2: apagar a chave inteira perdia também as esperas antigas que nunca
  // foram enviadas, justo sem internet, quando a fila offline enche o aparelho.
  it("a gravação que falha tira do aparelho a lista velha, para ela não trazer de volta o que já foi enviado", () => {
    guardarEsperas(ANA_A, [espera("7")], { agora: AGORA });
    expect(guardarEsperas(ANA_A, [espera("9")], { agora: AGORA, storage: bloqueadoParaGravar() })).toBe(false);
    expect(window.localStorage.getItem(chaveDasEsperas(ANA_A))).toBeNull();
    expect(lerEsperasGuardadas(ANA_A, { agora: AGORA }).esperas).toEqual([]);
  });

  it("com a cota cheia, a gravação que falha deixa no aparelho só as esperas que continuam iguais na tela: a 7 guardada volta, a enviada não", () => {
    guardarEsperas(ANA_A, [espera("7"), espera("9")], { agora: AGORA });
    // A 9 foi enviada e saiu da tela; a 12 entrou, maior, e não cabe.
    const doze = espera("12", { items: [SUCO, { ...SUCO, id: 2, name: "Suco de laranja com hortelã" }], guardadaEm: AGORA + MINUTO });
    expect(guardarEsperas(ANA_A, [espera("7"), doze], { agora: AGORA + MINUTO, storage: comCotaCheia() })).toBe(false);
    expect(comandasNoAparelho(ANA_A)).toEqual(["7"]);
    expect(lerEsperasGuardadas(ANA_A, { agora: AGORA + MINUTO }).esperas.map((e) => e.comanda)).toEqual(["7"]);
  });

  it("a espera que mudou na tela (mesma comanda, outra hora) não fica na versão velha", () => {
    guardarEsperas(ANA_A, [espera("7"), espera("9")], { agora: AGORA });
    const noveMaior = espera("9", { items: [SUCO, { ...SUCO, id: 2, name: "Pão de queijo" }], guardadaEm: AGORA + MINUTO });
    expect(guardarEsperas(ANA_A, [espera("7"), noveMaior], { agora: AGORA + MINUTO, storage: comCotaCheia() })).toBe(false);
    expect(comandasNoAparelho(ANA_A)).toEqual(["7"]);
  });

  it("se nem a lista menor cabe (armazenamento bloqueado), a chave sai do aparelho", () => {
    guardarEsperas(ANA_A, [espera("7"), espera("9")], { agora: AGORA });
    expect(guardarEsperas(ANA_A, [espera("7"), espera("12")], { agora: AGORA, storage: bloqueadoParaGravar() })).toBe(false);
    expect(window.localStorage.getItem(chaveDasEsperas(ANA_A))).toBeNull();
  });

  it("a cópia com o carimbo de outro dono não é regravada na falha: sai do aparelho", () => {
    window.localStorage.setItem(chaveDasEsperas(ANA_A), JSON.stringify({ __tenant: LOJA_B, __conta: "auth-ana", esperas: [espera("7")] }));
    expect(guardarEsperas(ANA_A, [espera("7"), espera("12")], { agora: AGORA, storage: bloqueadoParaGravar() })).toBe(false);
    expect(window.localStorage.getItem(chaveDasEsperas(ANA_A))).toBeNull();
  });

  // Ajuste 2 da revisão: com o login do navegador de outra conta, qualquer
  // mudança na lista apagava a cópia da pessoa, inclusive as não enviadas.
  it("deixar só as iguais: sai a que saiu da tela, fica a que continua igual, e diz se a tela inteira está no aparelho", () => {
    const BIA_A = { tenant: LOJA_A, conta: "auth-bia" };
    guardarEsperas(ANA_A, [espera("7"), espera("9")], { agora: AGORA });
    guardarEsperas(BIA_A, [espera("7")], { agora: AGORA });
    expect(deixarSoAsIguais(ANA_A, [espera("9")])).toBe(true);
    expect(comandasNoAparelho(ANA_A)).toEqual(["9"]);
    expect(deixarSoAsIguais(ANA_A, [espera("9"), espera("12")])).toBe(false);
    expect(comandasNoAparelho(ANA_A)).toEqual(["9"]);
    expect(deixarSoAsIguais(ANA_A, [])).toBe(true);
    expect(window.localStorage.getItem(chaveDasEsperas(ANA_A))).toBeNull();
    // A chave de outra pessoa não é tocada.
    expect(comandasNoAparelho(BIA_A)).toEqual(["7"]);
  });

  it("deixar só as iguais não lança, sem dono não mexe em nada, e com o aparelho bloqueado tira a chave", () => {
    guardarEsperas(ANA_A, [espera("7"), espera("9")], { agora: AGORA });
    expect(deixarSoAsIguais(null, [])).toBe(false);
    expect(comandasNoAparelho(ANA_A)).toEqual(["7", "9"]);
    expect(deixarSoAsIguais(ANA_A, [espera("9")], { storage: bloqueadoParaGravar() })).toBe(false);
    expect(window.localStorage.getItem(chaveDasEsperas(ANA_A))).toBeNull();
    const semNada = { getItem: () => { throw new Error("bloqueado"); }, removeItem: () => { throw new Error("bloqueado"); } };
    expect(() => deixarSoAsIguais(ANA_A, [espera("9")], { storage: semNada })).not.toThrow();
  });

  // Ajuste 2 da revisão: a espera enviada saía do aparelho só pelo estado da
  // tela; com a tela desmontada no meio do envio, ela ficava e voltava.
  it("tirar a espera enviada tira só ela (mesma comanda e mesma hora), e a última leva a chave junto", () => {
    guardarEsperas(ANA_A, [espera("7"), espera("9")], { agora: AGORA });
    // A 7 de outra hora é outra versão: não sai.
    tirarEsperaDoAparelho(ANA_A, espera("7", { guardadaEm: AGORA + MINUTO }));
    expect(comandasNoAparelho(ANA_A)).toEqual(["7", "9"]);
    tirarEsperaDoAparelho(ANA_A, espera("7"));
    expect(comandasNoAparelho(ANA_A)).toEqual(["9"]);
    tirarEsperaDoAparelho(ANA_A, espera("9"));
    expect(window.localStorage.getItem(chaveDasEsperas(ANA_A))).toBeNull();
  });

  it("tirar a espera enviada não lança e não mexe em outra pessoa nem sem dono", () => {
    const BIA_A = { tenant: LOJA_A, conta: "auth-bia" };
    guardarEsperas(BIA_A, [espera("7")], { agora: AGORA });
    tirarEsperaDoAparelho(ANA_A, espera("7"));
    tirarEsperaDoAparelho(null, espera("7"));
    expect(comandasNoAparelho(BIA_A)).toEqual(["7"]);
    const semNada = { getItem: () => { throw new Error("bloqueado"); }, removeItem: () => { throw new Error("bloqueado"); } };
    expect(() => tirarEsperaDoAparelho(BIA_A, espera("7"), { storage: semNada })).not.toThrow();
  });

  it("sem dono, nem guarda nem lê", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    expect(guardarEsperas(null, [espera()], { agora: AGORA })).toBe(false);
    expect(setItem).not.toHaveBeenCalled();
    expect(lerEsperasGuardadas(null, { agora: AGORA })).toEqual({ esperas: [], vencidas: 0 });
    setItem.mockRestore();
  });
});

// Rodada 315 (TD102): o botão de sem internet sai da página antes de a tela gravar, então
// a marca vai direto para o aparelho, como a do carrinho (rodada 314).
describe("marcar as esperas levadas à página do Wi-Fi do caixa", () => {
  const DONO_ANA = { tenant: LOJA_A, conta: "auth-ana" };
  const marcadas = (dono) => lerEsperasGuardadas(dono, { agora: AGORA }).esperas.map((e) => [e.comanda, e.levadaAoCaixa === true]);

  it("marca só as da tela na mesma versão, e ler devolve", () => {
    guardarEsperas(DONO_ANA, [espera("7"), espera("9"), espera("12", { guardadaEm: AGORA - MINUTO })], { agora: AGORA });
    marcarEsperasLevadasAoCaixa(DONO_ANA, [espera("7"), espera("12")]);
    expect(marcadas(DONO_ANA)).toEqual([["7", true], ["9", false], ["12", false]]);
  });

  it("não lança, sem espaço deixa como estava, e sem dono ou com o carimbo de outro não mexe em nada", () => {
    guardarEsperas(DONO_ANA, [espera("7")], { agora: AGORA });
    const antes = window.localStorage.getItem(chaveDasEsperas(DONO_ANA));
    marcarEsperasLevadasAoCaixa(DONO_ANA, [espera("7")], { storage: bloqueadoParaGravar() });
    marcarEsperasLevadasAoCaixa(null, [espera("7")]);
    marcarEsperasLevadasAoCaixa({ tenant: LOJA_B, conta: "auth-ana" }, [espera("7")]);
    expect(window.localStorage.getItem(chaveDasEsperas(DONO_ANA))).toBe(antes);
    window.localStorage.setItem(chaveDasEsperas({ tenant: LOJA_B, conta: "auth-ana" }), antes);
    marcarEsperasLevadasAoCaixa({ tenant: LOJA_B, conta: "auth-ana" }, [espera("7")]);
    expect(window.localStorage.getItem(chaveDasEsperas({ tenant: LOJA_B, conta: "auth-ana" }))).toBe(antes);
  });
});
