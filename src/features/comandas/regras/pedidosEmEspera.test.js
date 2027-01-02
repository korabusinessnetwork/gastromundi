import { describe, it, expect } from "vitest";
import {
  criarEspera, adicionarEspera, removerEspera, itensParaMostrar,
  totalEspera, qtdItensEspera, resumoEsperas,
} from "./pedidosEmEspera";

const item = (id, price, qty = 1, extra = {}) => ({ id, name: `Item ${id}`, price, qty, ...extra });

describe("criarEspera", () => {
  it("normaliza comanda e mesa (trim + string)", () => {
    const e = criarEspera({ comanda: " 12 ", mesa: " 5 ", items: [item("a", 10)] });
    expect(e.comanda).toBe("12");
    expect(e.mesa).toBe("5");
    expect(e.items).toHaveLength(1);
  });

  it("copia os itens (não compartilha referência com o carrinho)", () => {
    const carrinho = [item("a", 10, 2)];
    const e = criarEspera({ comanda: "1", items: carrinho });
    carrinho[0].qty = 99;
    expect(e.items[0].qty).toBe(2);
  });

  it("aceita mesa e items ausentes", () => {
    const e = criarEspera({ comanda: "7" });
    expect(e.mesa).toBe("");
    expect(e.items).toEqual([]);
  });

  it("normaliza o apelido (complemento) e aceita ausente", () => {
    expect(criarEspera({ comanda: "7", apelido: " Mesa VIP " }).apelido).toBe("Mesa VIP");
    expect(criarEspera({ comanda: "7" }).apelido).toBe("");
  });
});

describe("adicionarEspera", () => {
  it("a segunda espera da mesma comanda leva a mesa que a comanda tem agora, sem perder o que foi escrito (rodada 347)", () => {
    let fila = adicionarEspera([], { comanda: "7", mesa: "", apelido: "Rui", daComanda: { mesa: "5", apelido: "" }, items: [item("a", 10)] });
    fila = adicionarEspera(fila, { comanda: "7", mesa: "", apelido: "", daComanda: { mesa: "8", apelido: "" }, items: [item("b", 5)] });
    expect(fila[0]).toMatchObject({ mesa: "", apelido: "Rui", daComanda: { mesa: "8", apelido: "" } });
    expect(adicionarEspera(fila, { comanda: "7", items: [item("b", 5)] })[0].daComanda).toEqual({ mesa: "8", apelido: "" });
  });

  // Ajuste das revisões finais da rodada 348: a de antes é de uma comanda que já fechou, e a nova, da que está com o número agora.
  // Juntas, elas continuam sendo da primeira: o envio para e pergunta, em vez de pôr as duas na conta do outro cliente.
  it("a espera de uma comanda não passa a ser da seguinte com o mesmo número", () => {
    const [juntas] = adicionarEspera(
      [{ comanda: "7", items: [item("a", 10)], daComanda: { id: "c7", mesa: "5", apelido: "" } }],
      { comanda: "7", items: [item("b", 5)], daComanda: { id: "c7b", mesa: "8", apelido: "Ana" } },
    );
    expect(juntas.daComanda).toEqual({ id: "c7", mesa: "5", apelido: "" });
    // Da mesma comanda, vale a mesa de agora; e a que não sabia qual era passa a saber.
    for (const antes of [{ id: "c7b", mesa: "5", apelido: "" }, { mesa: "5", apelido: "" }]) {
      expect(adicionarEspera([{ comanda: "7", items: [], daComanda: antes }], { comanda: "7", items: [item("b", 5)], daComanda: { id: "c7b", mesa: "8", apelido: "Ana" } })[0].daComanda)
        .toEqual({ id: "c7b", mesa: "8", apelido: "Ana" });
    }
  });

  it("adiciona comanda nova no fim da fila", () => {
    const fila = adicionarEspera([], criarEspera({ comanda: "1", items: [item("a", 10)] }));
    expect(fila).toHaveLength(1);
    expect(fila[0].comanda).toBe("1");
  });

  it("funde na mesma comanda somando quantidade do mesmo produto", () => {
    let fila = adicionarEspera([], criarEspera({ comanda: "1", items: [item("a", 10, 2)] }));
    fila = adicionarEspera(fila, criarEspera({ comanda: "1", items: [item("a", 10, 3), item("b", 5)] }));
    expect(fila).toHaveLength(1);
    expect(fila[0].items).toHaveLength(2);
    expect(fila[0].items.find(i => i.id === "a").qty).toBe(5);
    expect(fila[0].items.find(i => i.id === "b").qty).toBe(1);
  });

  it("comandas diferentes viram entradas separadas", () => {
    let fila = adicionarEspera([], criarEspera({ comanda: "1", items: [item("a", 10)] }));
    fila = adicionarEspera(fila, criarEspera({ comanda: "2", items: [item("a", 10)] }));
    expect(fila).toHaveLength(2);
  });

  it("mantém a mesa já registrada; preenche se estava vazia", () => {
    let fila = adicionarEspera([], criarEspera({ comanda: "1", mesa: "", items: [] }));
    fila = adicionarEspera(fila, criarEspera({ comanda: "1", mesa: "8", items: [] }));
    expect(fila[0].mesa).toBe("8");
    fila = adicionarEspera(fila, criarEspera({ comanda: "1", mesa: "9", items: [] }));
    expect(fila[0].mesa).toBe("8");
  });

  it("preserva o apelido na fusão; preenche se estava vazio, não sobrescreve", () => {
    let fila = adicionarEspera([], criarEspera({ comanda: "1", apelido: "", items: [item("a", 10)] }));
    fila = adicionarEspera(fila, criarEspera({ comanda: "1", apelido: "Mesa VIP", items: [item("b", 5)] }));
    expect(fila[0].apelido).toBe("Mesa VIP");
    fila = adicionarEspera(fila, criarEspera({ comanda: "1", apelido: "Outro", items: [item("c", 3)] }));
    expect(fila[0].apelido).toBe("Mesa VIP");
  });

  it("ignora espera sem comanda e lista não-array", () => {
    expect(adicionarEspera([], criarEspera({ comanda: "  " }))).toEqual([]);
    expect(adicionarEspera(null, criarEspera({ comanda: "1" }))).toHaveLength(1);
  });

  it("não muta a fila original", () => {
    const original = [criarEspera({ comanda: "1", items: [item("a", 10)] })];
    adicionarEspera(original, criarEspera({ comanda: "1", items: [item("a", 10)] }));
    expect(original[0].items[0].qty).toBe(1);
  });

  it("P9, items malformado (não-array) não quebra, entra/funde como lista vazia", () => {
    const espera = criarEspera({ comanda: "1", items: [item("a", 10)] });
    espera.items = "não é array"; // ex.: dado corrompido vindo do localStorage
    expect(() => adicionarEspera([], espera)).not.toThrow();
    const fila = adicionarEspera([], espera);
    expect(fila).toHaveLength(1);
    expect(fila[0].items).toEqual([]);

    const existente = adicionarEspera([], criarEspera({ comanda: "1", items: [item("a", 10)] }));
    expect(() => adicionarEspera(existente, espera)).not.toThrow();
    const fundida = adicionarEspera(existente, espera);
    expect(fundida[0].items).toHaveLength(1); // itens existentes preservados
  });

  // Rodada 195, ajuste do C8: com a escolha no celular, o mesmo produto pode
  // vir com sabores diferentes. Fundir só pelo id juntava Fanta na Coca: a
  // cozinha recebia duas Cocas e a conta cobrava as duas pelo preço da Coca.
  it("o mesmo produto com escolhas diferentes vira linhas separadas; escolhas iguais somam", () => {
    const refri = (sabor, produtoId, price) =>
      item("refri", price, 1, {
        name: "Refrigerante",
        combo: { escolhas: [{ produtoId, nome: sabor, qtd: 1, preco: price - 6, grupoId: "g", regra: "soma" }] },
      });
    let fila = adicionarEspera([], criarEspera({ comanda: "7", items: [refri("Coca", 11, 8)] }));
    fila = adicionarEspera(fila, criarEspera({ comanda: "7", items: [refri("Fanta", 12, 6)] }));
    expect(fila[0].items.map((i) => [i.combo.escolhas[0].nome, i.qty, i.price])).toEqual([
      ["Coca", 1, 8],
      ["Fanta", 1, 6],
    ]);
    expect(totalEspera(fila[0])).toBe(14);

    fila = adicionarEspera(fila, criarEspera({ comanda: "7", items: [refri("Coca", 11, 8)] }));
    expect(fila[0].items.map((i) => [i.combo.escolhas[0].nome, i.qty])).toEqual([
      ["Coca", 2],
      ["Fanta", 1],
    ]);
    expect(totalEspera(fila[0])).toBe(22);
  });

  it("produto com escolha não se funde com o mesmo produto sem escolha", () => {
    let fila = adicionarEspera([], criarEspera({ comanda: "7", items: [item("refri", 6)] }));
    fila = adicionarEspera(fila, criarEspera({
      comanda: "7",
      items: [item("refri", 8, 1, { combo: { escolhas: [{ produtoId: 11, nome: "Coca", qtd: 1 }] } })],
    }));
    expect(fila[0].items.map((i) => [i.price, i.qty])).toEqual([[6, 1], [8, 1]]);
  });
});

// Rodada 343: com o Obs. no celular, a espera "Chope sem gelo" mais outra espera com Chope virava uma linha só, e a
// observação passava a valer para os dois, ou sumia. Pode ser alergia. A regra é a da transferência (rodada 342).
describe("pôr em espera na mesma comanda, com observação", () => {
  const chope = (extra) => ({ id: 1, name: "Chope", price: 13, qty: 1, ...extra });
  const emEspera = (...pedidos) => pedidos
    .reduce((fila, items) => adicionarEspera(fila, criarEspera({ comanda: "7", items })), [])[0].items.map((i) => [i.qty, i.obs, i.price]);

  it("a observação diferente é outra linha, venha ela antes, depois ou em outra", () => {
    expect(emEspera([chope({ obs: ["sem gelo"] })], [chope()])).toEqual([[1, ["sem gelo"], 13], [1, undefined, 13]]);
    expect(emEspera([chope()], [chope({ obs: ["sem gelo"] })])).toEqual([[1, undefined, 13], [1, ["sem gelo"], 13]]);
    expect(emEspera([chope({ obs: ["sem gelo"] })], [chope({ obs: ["sem gelo", "copo alto"] })])).toHaveLength(2);
  });

  it("a mesma observação soma, e cada pedido soma na linha dele", () => {
    expect(emEspera([chope({ obs: ["sem gelo"] }), chope()], [chope({ qty: 2 })], [chope({ obs: ["sem gelo"] })]))
      .toEqual([[2, ["sem gelo"], 13], [3, undefined, 13]]);
    // Tirada a observação, a lista fica vazia: é o mesmo que nunca ter tido.
    expect(emEspera([chope({ obs: [] })], [chope()])).toEqual([[2, [], 13]]);
  });

  it("outro preço também é outra linha, como na transferência: juntos, um deles mudaria a conta", () => {
    expect(emEspera([chope()], [chope({ price: 15 })])).toEqual([[1, undefined, 13], [1, undefined, 15]]);
  });
});

// Ajuste 1 da revisão da rodada 343: o preço que mudou entre duas esperas separa as linhas, e a conferência passa as
// duas para o de agora. "1× Chope, 1× Chope" parece pedido repetido, e um dos dois sairia da lista.
describe("os itens da espera, como a lista os mostra", () => {
  const chope = (extra) => ({ id: 1, name: "Chope", price: 15, qty: 1, ...extra });
  const mostrados = (...itens) => itensParaMostrar(itens).map((i) => [i.name, i.qty, i.obs]);

  it("as linhas que ficaram iguais aparecem uma vez, com a soma, no lugar da primeira", () => {
    expect(mostrados(chope(), { id: 2, name: "Pão", price: 8, qty: 1 }, chope({ qty: 2 }))).toEqual([["Chope", 3, undefined], ["Pão", 1, undefined]]);
  });

  it("a observação, o preço e o pedido da mesa diferentes continuam separados", () => {
    expect(mostrados(chope(), chope({ obs: ["sem gelo"] }), chope({ pedidoDaMesa: "p1" }), chope({ price: 13 }))).toHaveLength(4);
  });

  it("é só para mostrar: os itens da espera não mudam", () => {
    const itens = [chope(), chope()];
    itensParaMostrar(itens);
    expect(itens).toEqual([chope(), chope()]);
    expect(itensParaMostrar(undefined)).toEqual([]);
  });
});

describe("removerEspera", () => {
  it("remove só a comanda pedida", () => {
    const fila = [criarEspera({ comanda: "1" }), criarEspera({ comanda: "2" })];
    const depois = removerEspera(fila, "1");
    expect(depois).toHaveLength(1);
    expect(depois[0].comanda).toBe("2");
  });

  it("tolera lista não-array", () => {
    expect(removerEspera(undefined, "1")).toEqual([]);
  });
});

describe("totais e resumo", () => {
  const fila = [
    criarEspera({ comanda: "1", items: [item("a", 10, 2), item("b", 5)] }),   // 25,00 · 3 un
    criarEspera({ comanda: "2", items: [item("c", 7.5, 2)] }),                // 15,00 · 2 un
  ];

  it("totalEspera soma price × qty (qty ausente conta 1)", () => {
    expect(totalEspera(fila[0])).toBe(25);
    expect(totalEspera({ items: [{ price: 3 }] })).toBe(3);
    expect(totalEspera(null)).toBe(0);
  });

  it("qtdItensEspera soma unidades", () => {
    expect(qtdItensEspera(fila[0])).toBe(3);
    expect(qtdItensEspera(undefined)).toBe(0);
  });

  it("resumoEsperas agrega a fila inteira", () => {
    expect(resumoEsperas(fila)).toEqual({ pedidos: 2, itens: 5, total: 40 });
    expect(resumoEsperas([])).toEqual({ pedidos: 0, itens: 0, total: 0 });
    expect(resumoEsperas(null)).toEqual({ pedidos: 0, itens: 0, total: 0 });
  });
});

// Rodada 315 (TD102).
describe("adicionarEspera, o pedido que voltou do aparelho", () => {
  it("não soma no item que não pode ir: ele vira outra linha, e tirar o travado deixa o novo", () => {
    const fila = [{ comanda: "1", mesa: "", apelido: "", items: [item("a", 10, 2, { doAparelho: true }), item("b", 5)] }];
    const nova = { comanda: "1", items: [item("a", 10), item("b", 5)] };
    const [juntada] = adicionarEspera(fila, nova, { podeSomarEm: (i) => !i.doAparelho });
    expect(juntada.items.map((i) => [i.id, i.qty])).toEqual([["a", 2], ["b", 2], ["a", 1]]);
  });

  // Rodada 340: a regra de qual linha recebe é a do carrinho.
  it("o item da pessoa não soma na linha do pedido da mesa, nem o contrário", () => {
    const daMesa = item("a", 10, 2, { obs: ["sem gelo"], pedidoDaMesa: "ped1" });
    const [juntada] = adicionarEspera([{ comanda: "1", items: [daMesa] }], { comanda: "1", items: [item("a", 10)] });
    expect(juntada.items).toEqual([daMesa, item("a", 10)]);
    expect(adicionarEspera([{ comanda: "1", items: [item("a", 10)] }], { comanda: "1", items: [daMesa] })[0].items).toEqual([item("a", 10), daMesa]);
  });

  it("a marca de levada ao caixa fica na comanda, venha ela da espera ou do carrinho", () => {
    const antiga = { comanda: "1", items: [item("a", 10)], levadaAoCaixa: true };
    expect(adicionarEspera([antiga], { comanda: "1", items: [item("b", 5)] })[0].levadaAoCaixa).toBe(true);
    expect(adicionarEspera([{ ...antiga, levadaAoCaixa: undefined }], { comanda: "1", items: [item("b", 5)], levadaAoCaixa: true })[0].levadaAoCaixa).toBe(true);
  });
});
