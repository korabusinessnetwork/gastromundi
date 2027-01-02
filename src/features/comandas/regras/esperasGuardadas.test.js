import { describe, it, expect } from "vitest";
import {
  HORAS_DE_VALIDADE, VALIDADE_DA_ESPERA_MS, carimbarEspera, esperasParaGuardar, esperasDoGuardado,
  textoDasEsperasQueVoltaram, perguntaDeSair, explicacaoDeSair, textoDaListaGuardada, textoDeEnviadosAoSair,
  textoDeGuardadosSemInternet, avisoDaEsperaLevada, itensDoGuardado, itensParaGuardar,
} from "./esperasGuardadas";
import { adicionarEspera } from "./pedidosEmEspera";

/**
 * Rodada 281 (TD069): o pedido em espera do celular passa a ser guardado no
 * aparelho. A regra decide o que vai para o aparelho (só o necessário), o que
 * volta dele (só o que é válido e não venceu) e o que a tela diz.
 */

const AGORA = Date.parse("2026-12-23T20:00:00Z");
const MINUTO = 60 * 1000;

const COCA = {
  id: 11, name: "Refrigerante", price: 8, qty: 2, category: "Bebidas", produzivel: false,
  combo: { escolhas: [{ produtoId: 12, nome: "Coca", qtd: 1, preco: 2, grupoId: "g", regra: "soma" }] },
  // O que o produto do catálogo traz junto e o aparelho não precisa guardar.
  _key: 123.4, active: true, emoji: null, codigo_barras: "789", tenant_id: "t-1",
  unidades_compra: [], acabou: { acabou_por: "Bea" },
};
const espera = (extra = {}) => ({ comanda: "7", mesa: "3", apelido: "João", items: [COCA], guardadaEm: AGORA, ...extra });

describe("a validade do pedido em espera guardado", () => {
  it("é de duas horas", () => {
    expect(HORAS_DE_VALIDADE).toBe(2);
    expect(VALIDADE_DA_ESPERA_MS).toBe(2 * 60 * MINUTO);
  });
});

describe("carimbarEspera, a hora da última mudança de cada pedido em espera", () => {
  it("marca só a espera da comanda que mudou, e não mexe na lista de entrada", () => {
    const lista = [espera({ comanda: "7", guardadaEm: 1 }), espera({ comanda: "9", guardadaEm: 1 })];
    const marcada = carimbarEspera(lista, "9", AGORA);
    expect(marcada.map((e) => e.guardadaEm)).toEqual([1, AGORA]);
    expect(marcada[0]).toBe(lista[0]);
    expect(lista[1].guardadaEm).toBe(1);
  });

  it("lista que não é lista vira vazia", () => {
    expect(carimbarEspera(null, "7", AGORA)).toEqual([]);
  });
});

describe("esperasParaGuardar, o que vai para o aparelho", () => {
  it("guarda só comanda, mesa, nome, a hora e, de cada item, o que a comanda usa", () => {
    const [guardada] = esperasParaGuardar([espera({ erro: "Em uso por Ana. Aguarde liberar e envie de novo." })], AGORA);
    expect(guardada).toEqual({
      comanda: "7", mesa: "3", apelido: "João", guardadaEm: AGORA,
      items: [{
        id: 11, name: "Refrigerante", price: 8, qty: 2, category: "Bebidas", produzivel: false,
        combo: COCA.combo,
      }],
    });
  });

  it("a espera sem hora recebe a de agora", () => {
    const [guardada] = esperasParaGuardar([espera({ guardadaEm: undefined })], AGORA);
    expect(guardada.guardadaEm).toBe(AGORA);
  });

  it("a observação do item vai junto quando existe", () => {
    const [guardada] = esperasParaGuardar([espera({ items: [{ id: 1, name: "X", price: 5, qty: 1, obs: "sem cebola" }] })], AGORA);
    expect(guardada.items[0].obs).toBe("sem cebola");
  });

  // Rodada 343: o celular pode recarregar, ou ficar sem bateria, com o campo aberto.
  it("o que ainda está sendo escrito vai junto, e volta como observação", () => {
    const [guardado, vazio] = itensParaGuardar([
      { id: 1, name: "X", price: 5, qty: 1, obs: ["bem passado"], escrevendo: "sem cebola", _key: "a" }, { id: 2, name: "Y", price: 5, qty: 1, escrevendo: "" },
    ]);
    expect(guardado).toEqual({ id: 1, name: "X", price: 5, qty: 1, obs: ["bem passado", "sem cebola"] });
    expect(vazio).toEqual({ id: 2, name: "Y", price: 5, qty: 1 });
    expect(itensDoGuardado(JSON.parse(JSON.stringify([guardado, vazio])))).toEqual([guardado, vazio]);
  });

  it("entrada estranha não lança", () => {
    expect(esperasParaGuardar(null, AGORA)).toEqual([]);
    expect(esperasParaGuardar([null, 7, { comanda: "" }], AGORA)).toEqual([]);
  });

  // Ajuste 1 da revisão da rodada 314. O item do pedido da mesa (rodada 320) só se
  // lança uma vez por causa da marca `pedidoDaMesa`, e o aparelho não a guarda: o item
  // voltaria solto e iria duas vezes para a cozinha. O pedido continua na lista do
  // banco, que é a fonte. Vale para o carrinho e para a espera (onde ele não deve ir).
  it("o item do pedido da mesa não vai para o aparelho", () => {
    const daMesa = { id: 5, name: "Chope", price: 13, qty: 2, obs: ["sem gelo"], pedidoDaMesa: "ped1" };
    const [guardada] = esperasParaGuardar([espera({ items: [daMesa, COCA] })], AGORA);
    expect(guardada.items.map((i) => i.name)).toEqual(["Refrigerante"]);
    expect(JSON.stringify(guardada)).not.toContain("ped1");
  });
});

describe("esperasDoGuardado, o que volta do aparelho", () => {
  it("o que foi guardado volta igual", () => {
    const guardadas = esperasParaGuardar([espera(), espera({ comanda: "Mesa VIP", mesa: "", apelido: "" })], AGORA);
    const { esperas, vencidas } = esperasDoGuardado(JSON.parse(JSON.stringify(guardadas)), AGORA + 5 * MINUTO);
    expect(esperas).toEqual(guardadas);
    expect(vencidas).toBe(0);
  });

  it("a espera de mais de duas horas não volta, e a conta diz quantas venceram", () => {
    const guardadas = esperasParaGuardar([
      espera({ comanda: "7", guardadaEm: AGORA - VALIDADE_DA_ESPERA_MS - MINUTO }),
      espera({ comanda: "9", guardadaEm: AGORA - VALIDADE_DA_ESPERA_MS + MINUTO }),
    ], AGORA);
    const { esperas, vencidas } = esperasDoGuardado(guardadas, AGORA);
    expect(esperas.map((e) => e.comanda)).toEqual(["9"]);
    expect(vencidas).toBe(1);
  });

  it("hora no futuro além da validade (relógio do aparelho mexido) não volta", () => {
    const guardadas = esperasParaGuardar([espera({ guardadaEm: AGORA + VALIDADE_DA_ESPERA_MS + MINUTO })], AGORA);
    expect(esperasDoGuardado(guardadas, AGORA).esperas).toEqual([]);
  });

  it("dado corrompido não lança e volta vazio", () => {
    for (const bruto of [null, undefined, "lixo", 42, {}, { esperas: "x" }, [null], [[]], ["7"]]) {
      expect(esperasDoGuardado(bruto, AGORA), JSON.stringify(bruto)).toEqual({ esperas: [], vencidas: 0 });
    }
  });

  it("descarta o item inválido e a espera que fica sem item, e mantém o resto", () => {
    const bom = { id: 1, name: "Suco", price: 9, qty: 1 };
    const bruto = [
      espera({
        comanda: "7",
        items: [bom, null, { id: 2, name: "", price: 3, qty: 1 }, { id: 3, name: "Pão", price: "8", qty: 1 },
          { id: 4, name: "Bolo", price: 5, qty: 0 }, { name: "Sem id", price: 1, qty: 1 }, { id: 5, name: "Água", price: -1, qty: 1 }],
      }),
      espera({ comanda: "9", items: [{ id: 6, name: "Café", price: Number.NaN, qty: 1 }] }),
      espera({ comanda: "  ", items: [bom] }),
      espera({ comanda: 10, items: [bom] }),
      espera({ comanda: "11", items: "lixo" }),
      espera({ comanda: "12", guardadaEm: "ontem" }),
    ];
    const { esperas, vencidas } = esperasDoGuardado(bruto, AGORA);
    expect(esperas).toEqual([{ comanda: "7", mesa: "3", apelido: "João", guardadaEm: AGORA, items: [bom] }]);
    expect(vencidas).toBe(0);
  });

  it("campos de tipo errado saem do item, sem derrubar o item", () => {
    const bruto = [espera({ items: [{ id: 1, name: "Suco", price: 9, qty: 1, category: 5, produzivel: "sim", obs: { a: 1 } }] })];
    expect(esperasDoGuardado(bruto, AGORA).esperas[0].items).toEqual([{ id: 1, name: "Suco", price: 9, qty: 1 }]);
  });

  // Ajuste 1 da revisão: o combo voltava sem conferência, e uma escolha null
  // derrubava a tela no primeiro "juntar itens" da mesma comanda
  // (mesmoItemDeVenda lê e.produtoId de cada escolha).
  it("combo estragado tira o item, e juntar itens na mesma comanda não lança", () => {
    const suco = { id: 1, name: "Suco", price: 9, qty: 1 };
    for (const combo of [
      [1], "x", 5,
      { escolhas: [null] }, { escolhas: "x" }, { escolhas: [{ nome: "Coca" }] }, { escolhas: [7] },
      { subprodutos: [null] }, { subprodutos: "x" }, { produtos: [{ nome: "Batata" }] }, { produtos: {} },
      { comboId: { a: 1 }, escolhas: [] },
    ]) {
      const bruto = [espera({ items: [{ ...suco, combo }, { id: 2, name: "Pão", price: 8, qty: 1 }] })];
      const { esperas } = esperasDoGuardado(bruto, AGORA);
      expect(esperas[0].items.map((i) => i.name), JSON.stringify(combo)).toEqual(["Pão"]);
      expect(() => adicionarEspera(esperas, { comanda: "7", items: [{ ...suco }] }), JSON.stringify(combo)).not.toThrow();
    }
  });

  it("o combo inteiro volta igual", () => {
    const combo = {
      comboId: 40,
      subprodutos: [{ id: 3, nome: "Molho", quantidade: 1, controla_estoque: true }],
      produtos: [{ id: 4, nome: "Batata", quantidade: 1 }],
      escolhas: [{ produtoId: 12, nome: "Coca", qtd: 1, preco: 2, grupoId: "g", regra: "soma" }],
    };
    const bruto = [espera({ items: [{ id: 9, name: "Combo", price: 30, qty: 1, combo }] })];
    expect(esperasDoGuardado(bruto, AGORA).esperas[0].items[0].combo).toEqual(combo);
    const semCombo = [espera({ items: [{ id: 9, name: "Suco", price: 9, qty: 1, combo: null }] })];
    expect(esperasDoGuardado(semCombo, AGORA).esperas[0].items).toEqual([{ id: 9, name: "Suco", price: 9, qty: 1 }]);
  });

  it("mesa e nome de tipo errado viram vazios", () => {
    const [volta] = esperasDoGuardado([espera({ mesa: 3, apelido: null })], AGORA).esperas;
    expect(volta).toMatchObject({ mesa: "", apelido: "" });
  });

  it("a mesma comanda duas vezes volta uma só, a primeira", () => {
    const bruto = esperasParaGuardar([espera({ mesa: "1" }), espera({ mesa: "2" })], AGORA);
    expect(esperasDoGuardado(bruto, AGORA).esperas.map((e) => e.mesa)).toEqual(["1"]);
  });
});

describe("o que a tela diz", () => {
  it("quando as esperas voltam", () => {
    expect(textoDasEsperasQueVoltaram(null)).toBeNull();
    expect(textoDasEsperasQueVoltaram({ voltaram: 0, vencidas: 0 })).toBeNull();
    expect(textoDasEsperasQueVoltaram({ voltaram: 1, vencidas: 0 })).toBe("1 pedido em espera voltou. Revise e envie.");
    expect(textoDasEsperasQueVoltaram({ voltaram: 2, vencidas: 0 })).toBe("2 pedidos em espera voltaram. Revise e envie.");
    expect(textoDasEsperasQueVoltaram({ voltaram: 0, vencidas: 1 }))
      .toBe("1 pedido em espera tinha mais de 2 horas e foi descartado.");
    expect(textoDasEsperasQueVoltaram({ voltaram: 1, vencidas: 3 }))
      .toBe("1 pedido em espera voltou. Revise e envie. 3 pedidos em espera tinham mais de 2 horas e foram descartados.");
  });

  it("a pergunta de sair diz quantas esperas há", () => {
    expect(perguntaDeSair(1)).toBe("Sair com 1 pedido em espera?");
    expect(perguntaDeSair(3)).toBe("Sair com 3 pedidos em espera?");
  });

  it("a explicação de sair só promete guardar quando o celular guardou", () => {
    expect(explicacaoDeSair(1, true))
      .toBe("Ele ainda não foi para a cozinha. Fica guardado neste celular só para você e volta quando você entrar de novo, por até 2 horas.");
    expect(explicacaoDeSair(2, true))
      .toBe("Eles ainda não foram para a cozinha. Ficam guardados neste celular só para você e voltam quando você entrar de novo, por até 2 horas.");
    // Ajuste 2 da revisão: sem conseguir gravar, as que continuam iguais ficam no
    // aparelho, então a frase não afirma que todas se perdem.
    expect(explicacaoDeSair(1, false)).toBe("Ele ainda não foi para a cozinha. Não deu para guardar neste celular: se você sair, ele pode se perder.");
    expect(explicacaoDeSair(2, false)).toBe("Eles ainda não foram para a cozinha. Não deu para guardar todos neste celular: se você sair, eles podem se perder.");
  });

  // Ajuste 2 da revisão: "Revisar e enviar", da pergunta de sair, termina a saída.
  it("o aviso de quando os pedidos foram enviados e o celular vai sair", () => {
    expect(textoDeEnviadosAoSair(1)).toBe("1 pedido enviado. Saindo do sistema.");
    expect(textoDeEnviadosAoSair(3)).toBe("3 pedidos enviados. Saindo do sistema.");
  });

  // Segundo ajuste da revisão: sem internet, o pedido vai para a fila do
  // aparelho, que só sobe com alguém no sistema. A tela não diz que foi enviado
  // nem sai: diz onde ele está e o que a pessoa faz.
  it("o aviso de quando, sem internet, os pedidos ficaram para enviar e o celular não sai", () => {
    expect(textoDeGuardadosSemInternet(1)).toBe(
      "Sem internet, 1 pedido ficou guardado para enviar e vai para a cozinha quando ela voltar. Continue no sistema até lá.",
    );
    expect(textoDeGuardadosSemInternet(2)).toBe(
      "Sem internet, 2 pedidos ficaram guardados para enviar e vão para a cozinha quando ela voltar. Continue no sistema até lá.",
    );
  });

  it("a linha da folha de esperas diz se elas estão guardadas", () => {
    expect(textoDaListaGuardada(true)).toBe("Guardados neste celular por até 2 horas.");
    expect(textoDaListaGuardada(false)).toBe("Não deu para guardar estes pedidos neste celular. Envie antes de sair ou recarregar.");
  });
});

// Rodada 315 (TD102): a espera levada à página do Wi-Fi do caixa ganha a marca que o
// carrinho ganhou na rodada 314, e volta pedindo para conferir a comanda.
describe("a espera levada para a página do Wi-Fi do caixa", () => {
  it("a marca vai e volta com a espera, só quando é verdadeira", () => {
    const [guardada] = esperasParaGuardar([espera({ levadaAoCaixa: true })], AGORA);
    expect(guardada.levadaAoCaixa).toBe(true);
    expect(esperasDoGuardado([guardada], AGORA).esperas[0].levadaAoCaixa).toBe(true);
    for (const estranha of [undefined, false, "sim", 1]) {
      expect(esperasParaGuardar([espera({ levadaAoCaixa: estranha })], AGORA)[0]).not.toHaveProperty("levadaAoCaixa");
      expect(esperasDoGuardado([{ ...guardada, levadaAoCaixa: estranha }], AGORA).esperas[0]).not.toHaveProperty("levadaAoCaixa");
    }
  });

  // Rodada 347: a mesa e o apelido que eram da comanda só servem para a que a espera vier a abrir.
  it("o que era da comanda vai e volta à parte, e o que está estragado fica de fora", () => {
    const [guardada] = esperasParaGuardar([espera({ mesa: "", daComanda: { mesa: "5", apelido: "João", senha: "x" } })], AGORA);
    expect(guardada.daComanda).toEqual({ mesa: "5", apelido: "João" });
    expect(esperasDoGuardado([guardada], AGORA).esperas[0].daComanda).toEqual({ mesa: "5", apelido: "João" });
    expect(esperasDoGuardado([{ ...guardada, daComanda: { mesa: 5, apelido: "João" } }], AGORA).esperas[0].daComanda).toEqual({ mesa: "", apelido: "João" });
    for (const estranha of [undefined, null, "5", [], { mesa: "", apelido: "" }]) {
      expect(esperasParaGuardar([espera({ daComanda: estranha })], AGORA)[0]).not.toHaveProperty("daComanda");
      expect(esperasDoGuardado([{ ...guardada, daComanda: estranha }], AGORA).esperas[0]).not.toHaveProperty("daComanda");
    }
  });

  // Ajuste das revisões finais da rodada 348: sem o id, recarregar a página faria a espera esquecer de qual comanda ela é.
  it("e qual era a comanda vai junto, também sem mesa nem nome; a de antes, sem ele, volta como sempre", () => {
    const [guardada] = esperasParaGuardar([espera({ daComanda: { id: "c5", mesa: "", apelido: "" } })], AGORA);
    expect(guardada.daComanda).toEqual({ id: "c5", mesa: "", apelido: "" });
    expect(esperasDoGuardado([guardada], AGORA).esperas[0].daComanda).toEqual({ id: "c5", mesa: "", apelido: "" });
    const estragado = esperasDoGuardado([{ ...guardada, daComanda: { id: 5, mesa: "3", apelido: "" } }], AGORA).esperas[0];
    expect(estragado.daComanda).not.toHaveProperty("id");
  });

  it("o aviso da volta diz quantas foram levadas, e pede para conferir a comanda", () => {
    expect(textoDasEsperasQueVoltaram({ voltaram: 1, vencidas: 0, levadas: 1 })).toBe(
      "1 pedido em espera voltou. Ele foi levado para a página do Wi-Fi do caixa e pode já ter sido lançado por lá. Confira a comanda antes de enviar: se ele já estiver nela, tire da lista.",
    );
    expect(textoDasEsperasQueVoltaram({ voltaram: 2, vencidas: 1, levadas: 2 })).toBe(
      "2 pedidos em espera voltaram. Eles foram levados para a página do Wi-Fi do caixa e podem já ter sido lançados por lá. Confira cada comanda antes de enviar: o que já estiver nela, tire da lista. "
      + "1 pedido em espera tinha mais de 2 horas e foi descartado.",
    );
    expect(textoDasEsperasQueVoltaram({ voltaram: 3, vencidas: 0, levadas: 1 })).toBe(
      "3 pedidos em espera voltaram. 1 deles foi levado para a página do Wi-Fi do caixa e pode já ter sido lançado por lá. Confira a comanda dele antes de enviar: se já estiver nela, tire da lista.",
    );
    expect(textoDasEsperasQueVoltaram({ voltaram: 3, vencidas: 0, levadas: 2 })).toBe(
      "3 pedidos em espera voltaram. 2 deles foram levados para a página do Wi-Fi do caixa e podem já ter sido lançados por lá. Confira cada comanda antes de enviar: o que já estiver nela, tire da lista.",
    );
  });

  it("a linha fixa da espera diz qual comanda conferir", () => {
    expect(avisoDaEsperaLevada({ comanda: "7" })).toBeNull();
    expect(avisoDaEsperaLevada({ comanda: "7", levadaAoCaixa: true }))
      .toBe("Este pedido pode já ter sido lançado pela página do Wi-Fi do caixa. Confira a Comanda 7 antes de enviar.");
    expect(avisoDaEsperaLevada({ comanda: "Balcão", levadaAoCaixa: true }))
      .toBe("Este pedido pode já ter sido lançado pela página do Wi-Fi do caixa. Confira a comanda Balcão antes de enviar.");
  });
});
