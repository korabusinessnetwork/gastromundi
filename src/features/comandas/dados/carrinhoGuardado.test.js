// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import {
  PREFIXO_DO_CARRINHO, chaveDoCarrinho, lerCarrinhoGuardado, guardarCarrinho, deixarCarrinhoSeIgual,
  tirarCarrinhoDoAparelho, marcarCarrinhoLancando, desmarcarCarrinhoLancando, marcarCarrinhoLevadoAoCaixa,
} from "./carrinhoGuardado";
import { chaveDasEsperas, guardarEsperas, lerEsperasGuardadas } from "./esperasGuardadas";
import { VALIDADE_DA_ESPERA_MS } from "@/features/comandas/regras/esperasGuardadas";

/**
 * Rodada 314: onde o carrinho do celular (o pedido sendo montado, antes da
 * comanda) mora no aparelho. O mesmo dono, o mesmo carimbo, a mesma validade e
 * a mesma regravação na cota cheia das esperas da rodada 281, numa chave própria.
 */

const LOJA_A = "aaaaaaaa-0000-0000-0000-000000000001";
const LOJA_B = "bbbbbbbb-0000-0000-0000-000000000002";
const ANA_A = { tenant: LOJA_A, conta: "auth-ana" };
const BIA_A = { tenant: LOJA_A, conta: "auth-bia" };
const ANA_B = { tenant: LOJA_B, conta: "auth-ana" };

const AGORA = Date.parse("2026-12-26T20:00:00Z");
const MINUTO = 60 * 1000;
const SUCO = { id: 1, name: "Suco", price: 9, qty: 2 };
const PAO = { id: 2, name: "Pão", price: 8, qty: 1 };
const carrinho = (itens = [SUCO], guardadoEm = AGORA) => ({ itens, guardadoEm });
const espera = (comanda = "7") => ({ comanda, mesa: "", apelido: "", items: [SUCO], guardadaEm: AGORA });

const cru = (dono) => window.localStorage.getItem(chaveDoCarrinho(dono));
const lido = (dono, agora = AGORA) => lerCarrinhoGuardado(dono, { agora });

/**
 * O aparelho com a cota cheia, como no navegador: trocar o que está guardado
 * por um texto maior falha, por um menor ou igual passa (o mesmo das esperas).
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

/** O aparelho com espaço para `limite` caracteres somando tudo o que está guardado nele. */
function comEspacoPara(limite) {
  const total = () => {
    let n = 0;
    for (let i = 0; i < window.localStorage.length; i++) {
      const c = window.localStorage.key(i);
      n += c.length + window.localStorage.getItem(c).length;
    }
    return n;
  };
  return {
    ...comCotaCheia(),
    setItem: (c, v) => {
      const antes = window.localStorage.getItem(c);
      const depois = total() - (antes === null ? 0 : c.length + antes.length) + c.length + String(v).length;
      if (depois > limite) throw new DOMException("cheio", "QuotaExceededError");
      window.localStorage.setItem(c, v);
    },
  };
}

beforeEach(() => {
  window.localStorage.clear();
});

describe("a chave do carrinho no aparelho", () => {
  it("é de cada pessoa de cada estabelecimento, e não é a das esperas", () => {
    expect(chaveDoCarrinho(ANA_A)).toBe(`kora.carrinho.v1:${LOJA_A}:auth-ana`);
    expect(chaveDoCarrinho(ANA_A).startsWith(PREFIXO_DO_CARRINHO)).toBe(true);
    expect(chaveDoCarrinho(ANA_A)).not.toBe(chaveDasEsperas(ANA_A));
    expect(chaveDoCarrinho(BIA_A)).not.toBe(chaveDoCarrinho(ANA_A));
    expect(chaveDoCarrinho(ANA_B)).not.toBe(chaveDoCarrinho(ANA_A));
  });
});

describe("guardar e ler o carrinho no aparelho", () => {
  it("o que é guardado volta para o mesmo dono", () => {
    expect(guardarCarrinho(ANA_A, carrinho([SUCO, PAO], AGORA - MINUTO), { agora: AGORA })).toBe(true);
    expect(lido(ANA_A, AGORA + MINUTO)).toEqual({ carrinho: { guardadoEm: AGORA - MINUTO, itens: [SUCO, PAO] }, vencido: false });
  });

  it("outra pessoa, ou outro estabelecimento, não lê o carrinho de quem guardou", () => {
    guardarCarrinho(ANA_A, carrinho(), { agora: AGORA });
    expect(lido(BIA_A)).toEqual({ carrinho: null, vencido: false });
    expect(lido(ANA_B)).toEqual({ carrinho: null, vencido: false });
    expect(lido(ANA_A).carrinho.itens).toEqual([SUCO]);
  });

  it("cada pessoa tem a sua chave: guardar o de uma não apaga o da outra", () => {
    guardarCarrinho(ANA_A, carrinho([SUCO]), { agora: AGORA });
    guardarCarrinho(BIA_A, carrinho([PAO]), { agora: AGORA });
    expect(lido(ANA_A).carrinho.itens).toEqual([SUCO]);
    expect(lido(BIA_A).carrinho.itens).toEqual([PAO]);
  });

  it("o carimbo de dentro também é conferido: a cópia movida para a chave de outro não é lida", () => {
    guardarCarrinho(ANA_A, carrinho(), { agora: AGORA });
    expect(lido(ANA_A).carrinho).not.toBeNull();
    window.localStorage.setItem(chaveDoCarrinho(BIA_A), cru(ANA_A));
    expect(lido(BIA_A)).toEqual({ carrinho: null, vencido: false });
  });

  it("sem dono, nem guarda nem lê", () => {
    expect(guardarCarrinho(null, carrinho(), { agora: AGORA })).toBe(false);
    expect(window.localStorage.length).toBe(0);
    expect(lido(null)).toEqual({ carrinho: null, vencido: false });
  });

  it("carrinho vazio apaga a chave, em vez de deixar sobra no aparelho", () => {
    guardarCarrinho(ANA_A, carrinho(), { agora: AGORA });
    expect(guardarCarrinho(ANA_A, carrinho([]), { agora: AGORA })).toBe(true);
    expect(cru(ANA_A)).toBeNull();
  });

  it("guarda só o necessário: nada do produto que a comanda não usa, nada de senha, token ou documento", () => {
    const doCatalogo = { ...SUCO, _key: 99.1, codigo_barras: "789", tenant_id: LOJA_A, custo: 3, estoque: 12, cpf: "123" };
    guardarCarrinho(ANA_A, carrinho([doCatalogo]), { agora: AGORA });
    expect(JSON.parse(cru(ANA_A))).toEqual({
      __tenant: LOJA_A, __conta: "auth-ana", salvoEm: AGORA,
      carrinho: { guardadoEm: AGORA, itens: [{ id: 1, name: "Suco", price: 9, qty: 2 }] },
    });
  });

  it("o carrinho vencido não volta, diz que venceu, e a chave sai do aparelho", () => {
    guardarCarrinho(ANA_A, carrinho([SUCO], AGORA - VALIDADE_DA_ESPERA_MS - MINUTO), { agora: AGORA });
    expect(lido(ANA_A)).toEqual({ carrinho: null, vencido: true });
    expect(cru(ANA_A)).toBeNull();
  });

  it("ler apaga do aparelho os carrinhos vencidos de outras pessoas, e deixa os válidos", () => {
    guardarCarrinho(BIA_A, carrinho([PAO], AGORA - VALIDADE_DA_ESPERA_MS - MINUTO), { agora: AGORA });
    guardarCarrinho(ANA_B, carrinho([PAO], AGORA - MINUTO), { agora: AGORA });
    window.localStorage.setItem(`${PREFIXO_DO_CARRINHO}${LOJA_A}:auth-caio`, "{estragado");
    lido(ANA_A);
    expect(cru(BIA_A)).toBeNull();
    expect(window.localStorage.getItem(`${PREFIXO_DO_CARRINHO}${LOJA_A}:auth-caio`)).toBeNull();
    expect(lido(ANA_B).carrinho.itens).toEqual([PAO]);
  });

  it("ler o carrinho não mexe nas esperas guardadas", () => {
    guardarEsperas(ANA_A, [espera("7")], { agora: AGORA });
    lido(ANA_A);
    expect(lerEsperasGuardadas(ANA_A, { agora: AGORA }).esperas.map((e) => e.comanda)).toEqual(["7"]);
  });

  it("dado corrompido no aparelho não lança e volta vazio", () => {
    for (const estragado of ["{isto não é json", "null", "7", JSON.stringify({ __tenant: LOJA_A, __conta: "auth-ana", carrinho: "x" })]) {
      window.localStorage.setItem(chaveDoCarrinho(ANA_A), estragado);
      expect(() => lido(ANA_A)).not.toThrow();
      expect(lido(ANA_A)).toEqual({ carrinho: null, vencido: false });
    }
  });
});

describe("a cota do aparelho, que o carrinho divide com as esperas", () => {
  it("cota cheia: a gravação do carrinho que falha não mexe nas esperas guardadas, e tira do aparelho o carrinho velho", () => {
    guardarEsperas(ANA_A, [espera("7")], { agora: AGORA });
    guardarCarrinho(ANA_A, carrinho([SUCO], AGORA), { agora: AGORA });
    expect(cru(ANA_A)).not.toBeNull();
    const cheio = comCotaCheia();
    expect(guardarCarrinho(ANA_A, carrinho([SUCO, PAO], AGORA + MINUTO), { agora: AGORA + MINUTO, storage: cheio })).toBe(false);
    expect(cru(ANA_A)).toBeNull();
    expect(lerEsperasGuardadas(ANA_A, { agora: AGORA }).esperas.map((e) => e.comanda)).toEqual(["7"]);
  });

  it("cota cheia com o mesmo carrinho (o dono que volta): o que já está no aparelho fica", () => {
    guardarCarrinho(ANA_A, carrinho([SUCO], AGORA), { agora: AGORA });
    expect(guardarCarrinho(ANA_A, carrinho([SUCO], AGORA), { agora: AGORA + MINUTO, storage: bloqueadoParaGravar() })).toBe(false);
    expect(lido(ANA_A).carrinho.itens).toEqual([SUCO]);
  });

  it("armazenamento bloqueado: guardar diz que não guardou e não lança", () => {
    expect(() => guardarCarrinho(ANA_A, carrinho(), { agora: AGORA, storage: bloqueadoParaGravar() })).not.toThrow();
    expect(guardarCarrinho(ANA_A, carrinho(), { agora: AGORA, storage: bloqueadoParaGravar() })).toBe(false);
    expect(cru(ANA_A)).toBeNull();
  });

  it("com o aparelho no limite, o pedido posto em espera cabe no lugar do carrinho que sai antes", () => {
    guardarCarrinho(ANA_A, carrinho([SUCO, PAO], AGORA), { agora: AGORA });
    let usado = 0;
    for (let i = 0; i < window.localStorage.length; i++) {
      const c = window.localStorage.key(i);
      usado += c.length + window.localStorage.getItem(c).length;
    }
    const noLimite = comEspacoPara(usado + 40);
    const aEspera = [{ comanda: "7", mesa: "", apelido: "", items: [SUCO, PAO], guardadaEm: AGORA }];
    // Com o carrinho ainda lá, a espera não cabe.
    expect(guardarEsperas(ANA_A, aEspera, { agora: AGORA, storage: noLimite })).toBe(false);
    tirarCarrinhoDoAparelho(ANA_A, AGORA, { storage: noLimite });
    expect(guardarEsperas(ANA_A, aEspera, { agora: AGORA, storage: noLimite })).toBe(true);
    expect(cru(ANA_A)).toBeNull();
  });
});

describe("tirar o carrinho do aparelho quando ele vira lançamento", () => {
  it("tira só a mesma versão (a mesma hora da última mudança)", () => {
    guardarCarrinho(ANA_A, carrinho([SUCO], AGORA), { agora: AGORA });
    tirarCarrinhoDoAparelho(ANA_A, AGORA - MINUTO);
    expect(lido(ANA_A).carrinho.itens).toEqual([SUCO]);
    tirarCarrinhoDoAparelho(ANA_A, AGORA);
    expect(cru(ANA_A)).toBeNull();
  });

  it("não lança, sem dono não mexe em nada, não mexe em outra pessoa nem nas esperas", () => {
    guardarCarrinho(ANA_A, carrinho(), { agora: AGORA });
    guardarCarrinho(BIA_A, carrinho([PAO]), { agora: AGORA });
    guardarEsperas(ANA_A, [espera("7")], { agora: AGORA });
    expect(() => tirarCarrinhoDoAparelho(null, AGORA)).not.toThrow();
    expect(() => tirarCarrinhoDoAparelho(ANA_A, AGORA, { storage: bloqueadoParaGravar() })).not.toThrow();
    tirarCarrinhoDoAparelho(ANA_A, AGORA);
    expect(cru(ANA_A)).toBeNull();
    expect(lido(BIA_A).carrinho.itens).toEqual([PAO]);
    expect(lerEsperasGuardadas(ANA_A, { agora: AGORA }).esperas.map((e) => e.comanda)).toEqual(["7"]);
  });
});

describe("deixar o carrinho só se for o da tela (login do navegador de outra conta)", () => {
  it("o mesmo carrinho fica, e diz que a tela está toda no aparelho", () => {
    guardarCarrinho(ANA_A, carrinho([SUCO], AGORA), { agora: AGORA });
    expect(deixarCarrinhoSeIgual(ANA_A, carrinho([SUCO], AGORA))).toBe(true);
    expect(lido(ANA_A).carrinho.itens).toEqual([SUCO]);
  });

  it("o carrinho que mudou na tela tira o velho do aparelho, e diz que a tela não está lá", () => {
    guardarCarrinho(ANA_A, carrinho([SUCO], AGORA), { agora: AGORA });
    expect(cru(ANA_A)).not.toBeNull();
    expect(deixarCarrinhoSeIgual(ANA_A, carrinho([SUCO, PAO], AGORA + MINUTO))).toBe(false);
    expect(cru(ANA_A)).toBeNull();
  });

  it("o carrinho que esvaziou na tela (lançado) sai do aparelho, e a tela está toda lá", () => {
    guardarCarrinho(ANA_A, carrinho([SUCO], AGORA), { agora: AGORA });
    expect(deixarCarrinhoSeIgual(ANA_A, carrinho([], AGORA + MINUTO))).toBe(true);
    expect(cru(ANA_A)).toBeNull();
  });

  it("não lança, e sem dono não mexe em nada", () => {
    guardarCarrinho(ANA_A, carrinho(), { agora: AGORA });
    expect(deixarCarrinhoSeIgual(null, carrinho([]))).toBe(false);
    expect(lido(ANA_A).carrinho).not.toBeNull();
    expect(() => deixarCarrinhoSeIgual(ANA_A, null)).not.toThrow();
  });
});

// Ajuste 1 da revisão. O carrinho fica no aparelho durante o lançamento; se a página
// recarrega depois de a gravação chegar ao banco e antes da resposta, ele volta, e um
// toque o mandaria de novo. A marca diz para qual comanda ele estava indo.
describe("o carrinho que está sendo lançado", () => {
  it("marcar diz para qual comanda o carrinho foi, só na mesma versão, e ler devolve", () => {
    guardarCarrinho(ANA_A, carrinho([SUCO], AGORA), { agora: AGORA });
    marcarCarrinhoLancando(ANA_A, AGORA - 1, "12");
    expect(lido(ANA_A).carrinho).toEqual({ guardadoEm: AGORA, itens: [SUCO] });
    marcarCarrinhoLancando(ANA_A, AGORA, "12");
    expect(lido(ANA_A).carrinho).toEqual({ guardadoEm: AGORA, itens: [SUCO], lancandoNa: "12" });
  });

  it("desmarcar (o lançamento falhou) tira só a marca da mesma versão, e o carrinho fica", () => {
    guardarCarrinho(ANA_A, carrinho([SUCO], AGORA), { agora: AGORA });
    marcarCarrinhoLancando(ANA_A, AGORA, "12");
    desmarcarCarrinhoLancando(ANA_A, AGORA - 1);
    expect(lido(ANA_A).carrinho.lancandoNa).toBe("12");
    desmarcarCarrinhoLancando(ANA_A, AGORA);
    expect(lido(ANA_A).carrinho).toEqual({ guardadoEm: AGORA, itens: [SUCO] });
  });

  it("sem espaço para a marca, o carrinho fica como estava, em vez de sair do aparelho", () => {
    guardarCarrinho(ANA_A, carrinho([SUCO], AGORA), { agora: AGORA });
    expect(() => marcarCarrinhoLancando(ANA_A, AGORA, "12", { storage: bloqueadoParaGravar() })).not.toThrow();
    expect(lido(ANA_A).carrinho).toEqual({ guardadoEm: AGORA, itens: [SUCO] });
    marcarCarrinhoLancando(ANA_A, AGORA, "12");
    expect(() => desmarcarCarrinhoLancando(ANA_A, AGORA, { storage: bloqueadoParaGravar() })).not.toThrow();
    expect(lido(ANA_A).carrinho.itens).toEqual([SUCO]);
  });

  it("não lança, sem dono não mexe em nada, não mexe em outra pessoa nem nas esperas", () => {
    guardarCarrinho(ANA_A, carrinho([SUCO], AGORA), { agora: AGORA });
    guardarCarrinho(BIA_A, carrinho([PAO], AGORA), { agora: AGORA });
    guardarEsperas(ANA_A, [espera("7")], { agora: AGORA });
    const antes = { ana: cru(ANA_A), bia: cru(BIA_A), esperas: window.localStorage.getItem(chaveDasEsperas(ANA_A)) };
    expect(() => marcarCarrinhoLancando(null, AGORA, "12")).not.toThrow();
    expect(() => desmarcarCarrinhoLancando(null, AGORA)).not.toThrow();
    expect(cru(ANA_A)).toBe(antes.ana);
    marcarCarrinhoLancando(ANA_A, AGORA, "12");
    expect(cru(BIA_A)).toBe(antes.bia);
    expect(window.localStorage.getItem(chaveDasEsperas(ANA_A))).toBe(antes.esperas);
  });
});

// Ajuste 1 da revisão. O item do pedido da mesa (rodada 320) só se lança uma vez por
// causa da marca dele, e o aparelho não guarda a marca.
describe("o pedido da mesa no carrinho", () => {
  const CHOPE_DA_MESA = { id: 5, name: "Chope", price: 13, qty: 2, obs: ["sem gelo"], pedidoDaMesa: "ped1" };

  it("o item do pedido da mesa não vai para o aparelho, e ler diz que ele estava no carrinho", () => {
    guardarCarrinho(ANA_A, carrinho([CHOPE_DA_MESA, PAO], AGORA), { agora: AGORA });
    expect(cru(ANA_A)).not.toContain("Chope");
    expect(cru(ANA_A)).not.toContain("ped1");
    expect(lido(ANA_A)).toEqual({ carrinho: { guardadoEm: AGORA, itens: [PAO], pedidoDaMesa: true }, vencido: false });
  });

  it("só com o pedido da mesa, ler diz que ele estava lá, e a leitura de outra pessoa não apaga o aviso", () => {
    guardarCarrinho(BIA_A, carrinho([CHOPE_DA_MESA], AGORA), { agora: AGORA });
    lido(ANA_A);
    expect(lido(BIA_A)).toEqual({ carrinho: { guardadoEm: AGORA, itens: [], pedidoDaMesa: true }, vencido: false });
  });

  // Ajuste da revisão (A-2): o carrinho que voltou com a marca é gravado de novo com
  // ela, também só com o aviso, para o segundo recarregar ainda dizer.
  it("o carrinho que voltou com a marca do pedido da mesa é guardado de novo com ela", () => {
    guardarCarrinho(ANA_A, { itens: [], guardadoEm: AGORA, pedidoDaMesa: true }, { agora: AGORA });
    expect(lido(ANA_A).carrinho).toEqual({ guardadoEm: AGORA, itens: [], pedidoDaMesa: true });
    guardarCarrinho(ANA_A, { itens: [PAO], guardadoEm: AGORA, pedidoDaMesa: true }, { agora: AGORA });
    expect(lido(ANA_A).carrinho).toEqual({ guardadoEm: AGORA, itens: [PAO], pedidoDaMesa: true });
  });
});

// Ajuste da revisão (segurança A-1). O botão de sem internet leva à página do Wi-Fi do
// caixa, em outra origem, onde o garçom lança o pedido de novo. O carrinho guardado fica
// marcado como levado ao caixa, para a volta dizer.
describe("o carrinho levado para a página do Wi-Fi do caixa", () => {
  it("marcar diz que ele foi levado ao caixa, só na mesma versão, e ler devolve", () => {
    guardarCarrinho(ANA_A, carrinho([SUCO], AGORA), { agora: AGORA });
    marcarCarrinhoLevadoAoCaixa(ANA_A, AGORA - 1);
    expect(lido(ANA_A).carrinho).toEqual({ guardadoEm: AGORA, itens: [SUCO] });
    marcarCarrinhoLevadoAoCaixa(ANA_A, AGORA);
    expect(lido(ANA_A).carrinho).toEqual({ guardadoEm: AGORA, itens: [SUCO], levadoAoCaixa: true });
  });

  it("junto da marca do lançamento, as duas ficam", () => {
    guardarCarrinho(ANA_A, carrinho([SUCO], AGORA), { agora: AGORA });
    marcarCarrinhoLancando(ANA_A, AGORA, "12");
    marcarCarrinhoLevadoAoCaixa(ANA_A, AGORA);
    expect(lido(ANA_A).carrinho).toEqual({ guardadoEm: AGORA, itens: [SUCO], lancandoNa: "12", levadoAoCaixa: true });
  });

  it("não lança, sem espaço deixa como estava, sem dono não mexe em nada, e não mexe em outra pessoa nem nas esperas", () => {
    guardarCarrinho(ANA_A, carrinho([SUCO], AGORA), { agora: AGORA });
    guardarCarrinho(BIA_A, carrinho([PAO], AGORA), { agora: AGORA });
    guardarEsperas(ANA_A, [espera("7")], { agora: AGORA });
    const antes = { ana: cru(ANA_A), bia: cru(BIA_A), esperas: window.localStorage.getItem(chaveDasEsperas(ANA_A)) };
    expect(() => marcarCarrinhoLevadoAoCaixa(ANA_A, AGORA, { storage: bloqueadoParaGravar() })).not.toThrow();
    expect(() => marcarCarrinhoLevadoAoCaixa(null, AGORA)).not.toThrow();
    expect(cru(ANA_A)).toBe(antes.ana);
    marcarCarrinhoLevadoAoCaixa(ANA_A, AGORA);
    expect(cru(BIA_A)).toBe(antes.bia);
    expect(window.localStorage.getItem(chaveDasEsperas(ANA_A))).toBe(antes.esperas);
  });
});
