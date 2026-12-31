import { describe, it, expect } from "vitest";
import {
  carrinhoParaGuardar, carrinhoDoGuardado, juntarCarrinhos, textoDoCarrinhoQueVoltou, textoDeSairComCarrinho,
  avisoDoCarrinhoMarcado, marcasQueFicam, NAO_GUARDOU_O_CARRINHO,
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

// Decisão do dono de 2026-12-26 ("Como o garçom desiste do pedido?", resposta "Aviso
// da volta oferece limpar"): o aviso da volta convida a conferir e lançar, ou limpar,
// como o "Revise e envie." das esperas.
const VOLTOU = "O pedido que você estava montando voltou. Confira e lance, ou limpe o carrinho.";
const CONFIRA_NA_COMANDA = "Confira se ele já está na comanda: se não estiver, lance; se estiver, limpe o carrinho.";
const SO_DA_MESA = "Os itens do pedido da mesa não ficam guardados no celular: se ele ainda não foi lançado, toque em Ver pedido na aba Comandas.";
const SEM_OS_DA_MESA = "O pedido que você estava montando voltou, sem os itens do pedido da mesa, que não ficam guardados no celular.";
const DEPOIS_A_MESA = "Depois, se o pedido da mesa ainda não foi lançado, toque em Ver pedido na aba Comandas.";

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

  // Rodada 340: a regra de qual linha recebe é a do carrinho.
  it("o item guardado, que é da pessoa, não se junta à linha do pedido da mesa", () => {
    const daMesa = { ...SUCO, qty: 2, obs: ["sem gelo"], pedidoDaMesa: "ped1" };
    expect(juntarCarrinhos({ itens: [daMesa], guardadoEm: AGORA }, { itens: [SUCO], guardadoEm: AGORA }).itens).toEqual([SUCO, daMesa]);
  });

  // Rodada 343: a observação que a pessoa escreveu não pode passar para o que voltou, nem sumir nele.
  it("a observação diferente é outra linha, e a que ainda está no campo vale", () => {
    const guardado = { itens: [{ ...SUCO, obs: ["sem gelo"] }, PAO], guardadoEm: AGORA };
    const juntar = (...itens) => juntarCarrinhos({ itens, guardadoEm: AGORA }, guardado).itens.map((i) => [i.name, i.qty, i.obs]);
    expect(juntar(SUCO)).toEqual([["Suco", 1, ["sem gelo"]], ["Pão", 3, undefined], ["Suco", 1, undefined]]);
    expect(juntar({ ...SUCO, obs: ["sem gelo"] })).toEqual([["Suco", 2, ["sem gelo"]], ["Pão", 3, undefined]]);
    expect(juntar({ ...PAO, qty: 1, escrevendo: "sem glúten" })).toEqual([["Suco", 1, ["sem gelo"]], ["Pão", 3, undefined], ["Pão", 1, ["sem glúten"]]]);
  });

  // Ajuste da revisão da rodada 315: só acrescentar item não tira as marcas.
  it("as marcas de que ele pode já ter ido para uma comanda ficam", () => {
    const marcado = { ...voltou, lancandoNa: "12", levadoAoCaixa: true };
    expect(juntarCarrinhos({ itens: [PAO], guardadoEm: AGORA }, marcado)).toMatchObject({ lancandoNa: "12", levadoAoCaixa: true, guardadoEm: AGORA });
    expect(juntarCarrinhos({ itens: [PAO], guardadoEm: AGORA }, voltou)).toEqual({ itens: [SUCO, COCA, PAO], guardadoEm: AGORA });
  });
});

// Ajuste da revisão da rodada 315. Seguir a própria instrução da tela ("Monte de novo com
// outra escolha") apagava a marca que evita o pedido em dobro, com o resto do pedido, que
// pode já estar na comanda, ainda no carrinho.
describe("marcasQueFicam, as marcas do carrinho depois de uma mudança", () => {
  const marcado = { itens: [], guardadoEm: AGORA, lancandoNa: "12", levadoAoCaixa: true, pedidoDaMesa: true };
  const voltou = { ...SUCO, doAparelho: true };

  it("ficam enquanto houver algum item que voltou do aparelho, ou que estava no carrinho levado ao caixa", () => {
    expect(marcasQueFicam(marcado, [voltou, PAO])).toEqual({ lancandoNa: "12", levadoAoCaixa: true });
    expect(marcasQueFicam({ ...marcado, lancandoNa: undefined }, [{ ...SUCO, levadoAoCaixa: true }, PAO])).toEqual({ levadoAoCaixa: true });
    expect(marcasQueFicam({ itens: [], guardadoEm: AGORA }, [voltou])).toEqual({});
  });

  it("saem com o último deles, e com o carrinho vazio", () => {
    expect(marcasQueFicam(marcado, [PAO])).toEqual({});
    expect(marcasQueFicam(marcado, [])).toEqual({});
  });
});

describe("o que a tela diz do carrinho guardado", () => {
  it("quando ele volta, ou quando foi descartado por ter passado de duas horas", () => {
    expect(textoDoCarrinhoQueVoltou({ voltou: true, vencido: false })).toBe(VOLTOU);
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

  // Ajuste da revisão (A-2): o aviso do pedido da mesa é uma marca do carrinho, como a
  // do lançamento. Ele volta dentro do carrinho, também sem item, para a tela gravar de
  // novo e um segundo recarregar não o perder.
  it("na volta, a marca do pedido da mesa vem no carrinho, com ou sem o resto", () => {
    expect(carrinhoDoGuardado({ guardadoEm: AGORA, itens: [SUCO], pedidoDaMesa: true }, AGORA)).toEqual({
      carrinho: { guardadoEm: AGORA, itens: [SUCO], pedidoDaMesa: true }, vencido: false,
    });
    expect(carrinhoDoGuardado({ guardadoEm: AGORA, itens: [], pedidoDaMesa: true }, AGORA)).toEqual({
      carrinho: { guardadoEm: AGORA, itens: [], pedidoDaMesa: true }, vencido: false,
    });
    // Só o verdadeiro conta. Vencido, o que se diz é o vencimento.
    expect(carrinhoDoGuardado({ guardadoEm: AGORA, itens: [SUCO], pedidoDaMesa: "sim" }, AGORA)).toEqual({
      carrinho: { guardadoEm: AGORA, itens: [SUCO] }, vencido: false,
    });
    expect(carrinhoDoGuardado({ guardadoEm: AGORA, itens: [], pedidoDaMesa: "sim" }, AGORA)).toEqual({ carrinho: null, vencido: false });
    expect(carrinhoDoGuardado({ guardadoEm: AGORA - VALIDADE_DA_ESPERA_MS - MINUTO, itens: [], pedidoDaMesa: true }, AGORA)).toEqual({
      carrinho: null, vencido: true,
    });
  });

  it("a marca do pedido da mesa fica no que vai para o aparelho até o carrinho mudar", () => {
    // O carrinho que voltou com a marca (sem os itens da mesa) é gravado de novo com ela.
    expect(carrinhoParaGuardar({ itens: [SUCO], guardadoEm: AGORA, pedidoDaMesa: true }, AGORA)).toEqual({
      guardadoEm: AGORA, itens: [SUCO], pedidoDaMesa: true,
    });
    // O que voltou só com a marca também, até a tela principal mostrar o aviso.
    expect(carrinhoParaGuardar({ itens: [], guardadoEm: AGORA, pedidoDaMesa: true }, AGORA)).toEqual({
      guardadoEm: AGORA, itens: [], pedidoDaMesa: true,
    });
    expect(carrinhoParaGuardar({ itens: [], guardadoEm: AGORA, pedidoDaMesa: "sim" }, AGORA)).toBeNull();
  });

  it("só com o pedido da mesa, a tela diz que os itens não ficam guardados, e onde o pedido está", () => {
    expect(textoDoCarrinhoQueVoltou({ voltou: false, vencido: false, pedidoDaMesa: true })).toBe(SO_DA_MESA);
  });

  // Ajuste da revisão: com outros itens no carrinho, o "Ver pedido" é barrado pela
  // rodada 320 (há um pedido no carrinho). A tela diz o passo completo.
  it("com outros itens, a tela diz o passo completo: conferir e lançar, ou limpar, e depois Ver pedido", () => {
    expect(textoDoCarrinhoQueVoltou({ voltou: true, vencido: false, pedidoDaMesa: true })).toBe(
      `${SEM_OS_DA_MESA} Confira e lance, ou limpe o carrinho. ${DEPOIS_A_MESA}`,
    );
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

  it("a tela diz em qual comanda ele estava sendo lançado, e convida a conferir e lançar, ou limpar", () => {
    const LANCANDO = "Ele estava sendo lançado na Comanda 12 quando a página recarregou.";
    expect(textoDoCarrinhoQueVoltou({ voltou: true, vencido: false, lancandoNa: "12" })).toBe(
      `O pedido que você estava montando voltou. ${LANCANDO} ${CONFIRA_NA_COMANDA}`,
    );
    expect(textoDoCarrinhoQueVoltou({ voltou: true, vencido: false, lancandoNa: "12", pedidoDaMesa: true })).toBe(
      `${SEM_OS_DA_MESA} ${LANCANDO} ${CONFIRA_NA_COMANDA} ${DEPOIS_A_MESA}`,
    );
  });

  // Ajuste da revisão: fmtComanda devolve o nome livre sem mudança, e a frase saía
  // "lançado na Balcão".
  it("com nome livre, a frase diz na comanda Balcão", () => {
    expect(textoDoCarrinhoQueVoltou({ voltou: true, vencido: false, lancandoNa: "Balcão" })).toBe(
      `O pedido que você estava montando voltou. Ele estava sendo lançado na comanda Balcão quando a página recarregou. ${CONFIRA_NA_COMANDA}`,
    );
    expect(avisoDoCarrinhoMarcado({ lancandoNa: "Mesa VIP" })).toBe("Este pedido pode já estar na comanda Mesa VIP. Confira antes de lançar.");
  });
});

// Ajuste da revisão (segurança A-1). O botão "Sem internet, lançar pelo Wi-Fi do
// caixa" sai para a página do computador do caixa, onde o garçom monta e lança o
// pedido de novo. O carrinho voltava depois só com "voltou", e lançar mandava em dobro.
describe("o carrinho levado para a página do Wi-Fi do caixa", () => {
  it("a marca de levado ao caixa vai e volta com o carrinho, só verdadeira e só com item", () => {
    expect(carrinhoParaGuardar({ itens: [SUCO], guardadoEm: AGORA, levadoAoCaixa: true }, AGORA)).toEqual({
      guardadoEm: AGORA, itens: [SUCO], levadoAoCaixa: true,
    });
    expect(carrinhoDoGuardado({ guardadoEm: AGORA, itens: [SUCO], levadoAoCaixa: true }, AGORA)).toEqual({
      carrinho: { guardadoEm: AGORA, itens: [SUCO], levadoAoCaixa: true }, vencido: false,
    });
    for (const ruim of ["sim", 1, null]) {
      expect(carrinhoParaGuardar({ itens: [SUCO], guardadoEm: AGORA, levadoAoCaixa: ruim }, AGORA)).toEqual({ guardadoEm: AGORA, itens: [SUCO] });
      expect(carrinhoDoGuardado({ guardadoEm: AGORA, itens: [SUCO], levadoAoCaixa: ruim }, AGORA).carrinho).toEqual({ guardadoEm: AGORA, itens: [SUCO] });
    }
  });

  it("na volta, a tela diz que ele foi levado para a página do Wi-Fi do caixa, e para conferir a comanda antes de lançar", () => {
    const LEVADO = "Ele foi levado para a página do Wi-Fi do caixa e pode já ter sido lançado por lá.";
    expect(textoDoCarrinhoQueVoltou({ voltou: true, vencido: false, levadoAoCaixa: true })).toBe(
      `O pedido que você estava montando voltou. ${LEVADO} ${CONFIRA_NA_COMANDA}`,
    );
    expect(textoDoCarrinhoQueVoltou({ voltou: true, vencido: false, levadoAoCaixa: true, lancandoNa: "12" })).toBe(
      "O pedido que você estava montando voltou. Ele estava sendo lançado na Comanda 12 quando a página recarregou. "
      + `Ele também foi levado para a página do Wi-Fi do caixa. ${CONFIRA_NA_COMANDA}`,
    );
  });
});

// Ajuste da revisão. A proteção contra o dobro dependia só do aviso passageiro da volta.
// Com a marca no carrinho, o lançamento mostra uma linha fixa até o carrinho mudar.
describe("a linha fixa do carrinho que pode já ter sido lançado", () => {
  it("diz onde ele pode já estar, e para conferir antes de lançar", () => {
    expect(avisoDoCarrinhoMarcado({ lancandoNa: "12" })).toBe("Este pedido pode já estar na Comanda 12. Confira antes de lançar.");
    expect(avisoDoCarrinhoMarcado({ levadoAoCaixa: true })).toBe(
      "Este pedido pode já ter sido lançado pela página do Wi-Fi do caixa. Confira na comanda antes de lançar.",
    );
    expect(avisoDoCarrinhoMarcado({ lancandoNa: "12", levadoAoCaixa: true })).toBe(
      "Este pedido pode já estar na Comanda 12, ou ter sido lançado pela página do Wi-Fi do caixa. Confira antes de lançar.",
    );
  });

  it("sem marca, não há linha", () => {
    expect(avisoDoCarrinhoMarcado({})).toBeNull();
    expect(avisoDoCarrinhoMarcado(null)).toBeNull();
    expect(avisoDoCarrinhoMarcado({ lancandoNa: "", levadoAoCaixa: "sim" })).toBeNull();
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

// Ajuste da revisão. As perguntas de sair prometiam que os itens do pedido da mesa
// voltam, e eles não ficam guardados no aparelho.
describe("as perguntas de sair com itens do pedido da mesa no carrinho", () => {
  const NA_ABA = "Os itens do pedido da mesa não ficam guardados no celular e continuam na aba Comandas.";

  it("a pergunta do carrinho diz que os outros itens ficam guardados, e os da mesa continuam na aba Comandas", () => {
    expect(textoDeSairComCarrinho(3, true, 2)).toBe(
      `Se você sair sem lançar, o outro item fica guardado neste celular só para você e volta quando você entrar de novo, por até 2 horas. ${NA_ABA}`,
    );
    expect(textoDeSairComCarrinho(4, true, 2)).toBe(
      `Se você sair sem lançar, os outros itens ficam guardados neste celular só para você e voltam quando você entrar de novo, por até 2 horas. ${NA_ABA}`,
    );
    expect(textoDeSairComCarrinho(3, false, 2)).toBe(`Não deu para guardar neste celular: se você sair sem lançar, o outro item pode se perder. ${NA_ABA}`);
  });

  it("só com o pedido da mesa, a pergunta do carrinho não promete guardar nada", () => {
    expect(textoDeSairComCarrinho(2, true, 2)).toBe(NA_ABA);
    expect(textoDeSairComCarrinho(2, false, 2)).toBe(NA_ABA);
  });

  it("a pergunta das esperas acrescenta que os itens do pedido da mesa continuam na aba Comandas", () => {
    expect(explicacaoDeSair(1, true, true, true)).toBe(
      `Eles ainda não foram para a cozinha. Ficam guardados neste celular só para você e voltam quando você entrar de novo, por até 2 horas. ${NA_ABA}`,
    );
    expect(explicacaoDeSair(0, true, true, true)).toBe(
      `Ele ainda não foi para a cozinha. Fica guardado neste celular só para você e volta quando você entrar de novo, por até 2 horas. ${NA_ABA}`,
    );
    // Só com o pedido da mesa no carrinho (o "carrinho" que fica é falso), nada é prometido.
    expect(perguntaDeSair(0, true)).toBe("Sair com um pedido sendo montado?");
    expect(explicacaoDeSair(0, true, false, true)).toBe(`Ele ainda não foi para a cozinha. ${NA_ABA}`);
    expect(explicacaoDeSair(0, false, false, true)).toBe(`Ele ainda não foi para a cozinha. ${NA_ABA}`);
  });
});
