import { describe, it, expect } from "vitest";
import {
  carrinhoParaGuardar, carrinhoDoGuardado, juntarCarrinhos, textoDoCarrinhoQueVoltou, textoDeSairComCarrinho,
  NAO_GUARDOU_O_CARRINHO,
} from "./carrinhoGuardado";
import { VALIDADE_DA_ESPERA_MS, perguntaDeSair, explicacaoDeSair } from "./esperasGuardadas";

/**
 * Rodada 314: o pedido que o garçom está montando no celular, antes de escolher
 * a comanda (o carrinho), passa a ficar guardado no aparelho como o pedido em
 * espera, com a mesma validade e o mesmo item. A regra decide o que vai (só o
 * necessário), o que volta (só o que é válido e não venceu) e o que a tela diz.
 */

const AGORA = Date.parse("2026-12-26T20:00:00Z");
const MINUTO = 60 * 1000;

const COCA = {
  id: 11, name: "Refrigerante", price: 8, qty: 2, category: "Bebidas", produzivel: false,
  combo: { escolhas: [{ produtoId: 12, nome: "Coca", qtd: 1, preco: 2, grupoId: "g", regra: "soma" }] },
  // O que o produto do catálogo traz junto e o aparelho não precisa guardar.
  _key: 123.4, active: true, codigo_barras: "789", tenant_id: "t-1", unidades_compra: [], acabou: { acabou_por: "Bea" },
};
const FANTA = { ...COCA, combo: { escolhas: [{ produtoId: 13, nome: "Fanta", qtd: 1, preco: 2, grupoId: "g", regra: "soma" }] } };
const SUCO = { id: 1, name: "Suco", price: 9, qty: 1 };
const PAO = { id: 2, name: "Pão", price: 8, qty: 3 };

describe("carrinhoParaGuardar, o que do carrinho vai para o aparelho", () => {
  it("guarda só a hora e, de cada item, o que a comanda usa, como a espera", () => {
    expect(carrinhoParaGuardar({ itens: [COCA], guardadoEm: AGORA - MINUTO }, AGORA)).toEqual({
      guardadoEm: AGORA - MINUTO,
      itens: [{
        id: 11, name: "Refrigerante", price: 8, qty: 2, category: "Bebidas", produzivel: false, combo: COCA.combo,
      }],
    });
  });

  it("o carrinho sem hora recebe a de agora", () => {
    expect(carrinhoParaGuardar({ itens: [SUCO] }, AGORA).guardadoEm).toBe(AGORA);
  });

  it("carrinho vazio, ou o que não é carrinho, não vai para o aparelho", () => {
    expect(carrinhoParaGuardar({ itens: [], guardadoEm: AGORA }, AGORA)).toBeNull();
    expect(carrinhoParaGuardar(null, AGORA)).toBeNull();
    expect(carrinhoParaGuardar({ itens: "Suco" }, AGORA)).toBeNull();
    expect(carrinhoParaGuardar({ itens: [null, 7] }, AGORA)).toBeNull();
  });
});

describe("carrinhoDoGuardado, o que volta do aparelho", () => {
  it("volta o carrinho com a hora e os itens, dentro da validade", () => {
    const guardado = carrinhoParaGuardar({ itens: [COCA, SUCO], guardadoEm: AGORA - 90 * MINUTO }, AGORA);
    expect(carrinhoDoGuardado(guardado, AGORA)).toEqual({
      carrinho: { guardadoEm: AGORA - 90 * MINUTO, itens: guardado.itens },
      vencido: false,
    });
  });

  it("o carrinho de mais de duas horas não volta e diz que venceu, também com o relógio do aparelho mexido", () => {
    const velho = { guardadoEm: AGORA - VALIDADE_DA_ESPERA_MS - MINUTO, itens: [SUCO] };
    expect(carrinhoDoGuardado(velho, AGORA)).toEqual({ carrinho: null, vencido: true });
    const doFuturo = { guardadoEm: AGORA + VALIDADE_DA_ESPERA_MS + MINUTO, itens: [SUCO] };
    expect(carrinhoDoGuardado(doFuturo, AGORA)).toEqual({ carrinho: null, vencido: true });
    const noLimite = { guardadoEm: AGORA - VALIDADE_DA_ESPERA_MS, itens: [SUCO] };
    expect(carrinhoDoGuardado(noLimite, AGORA).carrinho).not.toBeNull();
  });

  it("dado estragado não lança: o item ruim sai, e o carrinho sem item bom não volta", () => {
    const misturado = { guardadoEm: AGORA, itens: [SUCO, null, { id: 3, name: "", price: 1, qty: 1 }, { ...PAO, price: "8" }] };
    expect(carrinhoDoGuardado(misturado, AGORA).carrinho.itens).toEqual([SUCO]);
    const semNadaBom = { guardadoEm: AGORA, itens: [{ ...SUCO, qty: 0 }] };
    expect(carrinhoDoGuardado(semNadaBom, AGORA)).toEqual({ carrinho: null, vencido: false });
    for (const estragado of [null, "carrinho", 7, [], { itens: [SUCO] }, { guardadoEm: "ontem", itens: [SUCO] }, { guardadoEm: AGORA, itens: "x" }]) {
      expect(carrinhoDoGuardado(estragado, AGORA)).toEqual({ carrinho: null, vencido: false });
    }
  });
});

describe("juntarCarrinhos, o que a tela montou antes de saber de quem era, junto do que voltou", () => {
  const voltou = { guardadoEm: AGORA - 10 * MINUTO, itens: [SUCO, COCA] };

  it("sem nada na tela, vale o que voltou; sem nada guardado, vale a tela", () => {
    expect(juntarCarrinhos({ itens: [], guardadoEm: null }, voltou)).toBe(voltou);
    const tela = { itens: [PAO], guardadoEm: AGORA };
    expect(juntarCarrinhos(tela, { itens: [], guardadoEm: null })).toBe(tela);
  });

  it("o mesmo item soma a quantidade, a escolha diferente vira outra linha, e a hora é a da tela", () => {
    const tela = { itens: [{ ...SUCO, qty: 2 }, FANTA], guardadoEm: AGORA };
    const junto = juntarCarrinhos(tela, voltou);
    expect(junto.itens.map((i) => [i.name, i.qty, i.combo?.escolhas?.[0]?.nome ?? null])).toEqual([
      ["Suco", 3, null], ["Refrigerante", 2, "Coca"], ["Refrigerante", 2, "Fanta"],
    ]);
    expect(junto.guardadoEm).toBe(AGORA);
    expect(voltou.itens[0].qty).toBe(1);
  });
});

describe("o que a tela diz do carrinho guardado", () => {
  it("quando ele volta, ou quando foi descartado por ter passado de duas horas", () => {
    expect(textoDoCarrinhoQueVoltou({ voltou: true, vencido: false })).toBe("O pedido que você estava montando voltou.");
    expect(textoDoCarrinhoQueVoltou({ voltou: false, vencido: true })).toBe(
      "O pedido que você estava montando tinha mais de 2 horas e foi descartado.",
    );
    expect(textoDoCarrinhoQueVoltou({ voltou: false, vencido: false })).toBeNull();
    expect(textoDoCarrinhoQueVoltou(null)).toBeNull();
  });

  it("quando não deu para guardar", () => {
    expect(NAO_GUARDOU_O_CARRINHO).toBe(
      "Não deu para guardar neste celular o pedido que você está montando. Lance antes de sair ou recarregar.",
    );
  });

  it("na pergunta de sair com itens no carrinho, só promete guardar quando o celular guardou", () => {
    expect(textoDeSairComCarrinho(1, true)).toBe(
      "Se você sair sem lançar, ele fica guardado neste celular só para você e volta quando você entrar de novo, por até 2 horas.",
    );
    expect(textoDeSairComCarrinho(3, true)).toBe(
      "Se você sair sem lançar, eles ficam guardados neste celular só para você e voltam quando você entrar de novo, por até 2 horas.",
    );
    expect(textoDeSairComCarrinho(1, false)).toBe("Não deu para guardar neste celular: se você sair sem lançar, ele pode se perder.");
    expect(textoDeSairComCarrinho(3, false)).toBe("Não deu para guardar neste celular: se você sair sem lançar, eles podem se perder.");
  });
});

// Ajuste 1 da revisão. O pedido da mesa (rodada 320) liga o carrinho ao pedido pela
// marca `pedidoDaMesa` de cada item, e é ela, gravada na comanda, que tira o pedido da
// lista. O aparelho guardava o item sem a marca: recarregar trazia o item solto, que
// ia para a comanda sem tirar o pedido da lista, e o pedido ia duas vezes.
describe("o pedido da mesa no carrinho não fica guardado no aparelho", () => {
  const DA_MESA = { id: 5, name: "Chope", price: 13, qty: 2, category: "Bebidas", obs: ["sem gelo"], pedidoDaMesa: "ped1", _key: 9.1 };

  it("o item do pedido da mesa não vai para o aparelho, e o guardado diz que ele estava no carrinho", () => {
    expect(carrinhoParaGuardar({ itens: [DA_MESA, SUCO], guardadoEm: AGORA }, AGORA)).toEqual({
      guardadoEm: AGORA, itens: [SUCO], pedidoDaMesa: true,
    });
    // Só com o pedido da mesa, vai só o aviso, para a volta poder dizer.
    expect(carrinhoParaGuardar({ itens: [DA_MESA], guardadoEm: AGORA }, AGORA)).toEqual({
      guardadoEm: AGORA, itens: [], pedidoDaMesa: true,
    });
  });

  it("na volta, diz que o pedido da mesa estava no carrinho, com ou sem o resto", () => {
    expect(carrinhoDoGuardado({ guardadoEm: AGORA, itens: [SUCO], pedidoDaMesa: true }, AGORA)).toEqual({
      carrinho: { guardadoEm: AGORA, itens: [SUCO] }, vencido: false, pedidoDaMesa: true,
    });
    expect(carrinhoDoGuardado({ guardadoEm: AGORA, itens: [], pedidoDaMesa: true }, AGORA)).toEqual({
      carrinho: null, vencido: false, pedidoDaMesa: true,
    });
    // Só o verdadeiro conta. Vencido, o que se diz é o vencimento.
    expect(carrinhoDoGuardado({ guardadoEm: AGORA, itens: [SUCO], pedidoDaMesa: "sim" }, AGORA)).toEqual({
      carrinho: { guardadoEm: AGORA, itens: [SUCO] }, vencido: false,
    });
    expect(carrinhoDoGuardado({ guardadoEm: AGORA - VALIDADE_DA_ESPERA_MS - MINUTO, itens: [], pedidoDaMesa: true }, AGORA)).toEqual({
      carrinho: null, vencido: true,
    });
  });

  it("a tela diz que os itens do pedido da mesa não ficam guardados, e onde o pedido está", () => {
    const MESA = "Os itens do pedido da mesa não ficam guardados no celular: se ele ainda não foi lançado, toque em Ver pedido na aba Comandas.";
    expect(textoDoCarrinhoQueVoltou({ voltou: true, vencido: false, pedidoDaMesa: true })).toBe(
      `O pedido que você estava montando voltou. ${MESA}`,
    );
    expect(textoDoCarrinhoQueVoltou({ voltou: false, vencido: false, pedidoDaMesa: true })).toBe(MESA);
  });
});

// Ajuste 1 da revisão. Recarregar no meio do lançamento trazia o carrinho só com
// "voltou", e um toque o mandava de novo para a cozinha, mesmo que a gravação já
// tivesse chegado ao banco.
describe("o carrinho que estava sendo lançado quando a página recarregou", () => {
  it("a comanda do lançamento vai e volta com o carrinho", () => {
    expect(carrinhoParaGuardar({ itens: [SUCO], guardadoEm: AGORA, lancandoNa: "12" }, AGORA)).toEqual({
      guardadoEm: AGORA, itens: [SUCO], lancandoNa: "12",
    });
    expect(carrinhoDoGuardado({ guardadoEm: AGORA, itens: [SUCO], lancandoNa: "12" }, AGORA)).toEqual({
      carrinho: { guardadoEm: AGORA, itens: [SUCO], lancandoNa: "12" }, vencido: false,
    });
  });

  it("a comanda estragada não vai nem volta, e o carrinho segue sem ela", () => {
    for (const ruim of [12, "", "   ", null, ["12"], "1".repeat(61)]) {
      expect(carrinhoParaGuardar({ itens: [SUCO], guardadoEm: AGORA, lancandoNa: ruim }, AGORA)).toEqual({ guardadoEm: AGORA, itens: [SUCO] });
      expect(carrinhoDoGuardado({ guardadoEm: AGORA, itens: [SUCO], lancandoNa: ruim }, AGORA)).toEqual({
        carrinho: { guardadoEm: AGORA, itens: [SUCO] }, vencido: false,
      });
    }
  });

  it("a tela diz em qual comanda ele estava sendo lançado, para conferir antes de lançar de novo", () => {
    const LANCANDO = "Ele estava sendo lançado na Comanda 12 quando a página recarregou. Confira a comanda antes de lançar de novo.";
    expect(textoDoCarrinhoQueVoltou({ voltou: true, vencido: false, lancandoNa: "12" })).toBe(
      `O pedido que você estava montando voltou. ${LANCANDO}`,
    );
    expect(textoDoCarrinhoQueVoltou({ voltou: true, vencido: false, lancandoNa: "12", pedidoDaMesa: true })).toBe(
      `O pedido que você estava montando voltou. ${LANCANDO} Os itens do pedido da mesa não ficam guardados no celular: se ele ainda não foi lançado, toque em Ver pedido na aba Comandas.`,
    );
  });
});

describe("a pergunta de sair que conta as esperas também conta o pedido sendo montado", () => {
  it("o título diz que há um pedido sendo montado, com ou sem espera", () => {
    expect(perguntaDeSair(0, true)).toBe("Sair com um pedido sendo montado?");
    expect(perguntaDeSair(1, true)).toBe("Sair com 1 pedido em espera e um sendo montado?");
    expect(perguntaDeSair(2, true)).toBe("Sair com 2 pedidos em espera e um sendo montado?");
    expect(perguntaDeSair(2)).toBe("Sair com 2 pedidos em espera?");
  });

  it("a explicação conta o pedido sendo montado junto, e só promete guardar quando o celular guardou", () => {
    expect(explicacaoDeSair(0, true, true)).toBe(
      "Ele ainda não foi para a cozinha. Fica guardado neste celular só para você e volta quando você entrar de novo, por até 2 horas.",
    );
    expect(explicacaoDeSair(1, true, true)).toBe(
      "Eles ainda não foram para a cozinha. Ficam guardados neste celular só para você e voltam quando você entrar de novo, por até 2 horas.",
    );
    expect(explicacaoDeSair(0, false, true)).toBe(
      "Ele ainda não foi para a cozinha. Não deu para guardar neste celular: se você sair, ele pode se perder.",
    );
    expect(explicacaoDeSair(1, false, true)).toBe(
      "Eles ainda não foram para a cozinha. Não deu para guardar todos neste celular: se você sair, eles podem se perder.",
    );
    expect(explicacaoDeSair(1, true)).toBe(
      "Ele ainda não foi para a cozinha. Fica guardado neste celular só para você e volta quando você entrar de novo, por até 2 horas.",
    );
  });
});
