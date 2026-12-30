import { describe, it, expect } from "vitest";
import { itensDoPapel, itensDoResumo, mesmoNoResumo } from "./itensDaConta";
import { pedidosDoGrupo } from "./cancelamentoNaComanda";
import { totalItensAtivos } from "./comandaItens";

// Ajuste 2 da revisão da rodada 340: a tela de finalizar juntava por nome e preço o Chope do cliente, com
// a alergia escrita, e o que o garçom pôs a mais. Tirar um cancelava sempre o do cliente.
const linha = (uid, extra = {}) => ({ uid, id: 1, name: "Chope", price: 13, qty: 1, ...extra });
const DO_CLIENTE = linha("m1", { qty: 2, obs: ["sem amendoim, alergia"], pedidoDaMesa: "ped1" });
const DA_PESSOA = linha("p1");
const resumo = (itens) => itensDoResumo(itens).map((i) => [i.name, i.qty, i.obs]);

describe("itensDoResumo, a lista da tela de finalizar", () => {
  it("não junta o que o cliente pediu com o que a pessoa pôs, e só o dele leva a observação", () => {
    expect(resumo([DO_CLIENTE, DA_PESSOA])).toEqual([["Chope", 2, ["sem amendoim, alergia"]], ["Chope", 1, []]]);
  });

  it("nem sem observação nenhuma: cada uma tem o seu dono", () => {
    const [doCliente, daPessoa] = itensDoResumo([linha("m1", { pedidoDaMesa: "ped1" }), DA_PESSOA]);
    expect([doCliente.pedidoDaMesa, daPessoa.pedidoDaMesa]).toEqual(["ped1", undefined]);
  });

  it("nem duas da pessoa com observações diferentes; com as mesmas, em qualquer ordem, junta", () => {
    expect(resumo([linha("a", { obs: ["sem gelo"] }), linha("b", { obs: "com limão" }), linha("c")]))
      .toEqual([["Chope", 1, ["sem gelo"]], ["Chope", 1, ["com limão"]], ["Chope", 1, []]]);
    expect(resumo([linha("a", { obs: ["sem gelo", "copo alto"] }), linha("b", { obs: ["copo alto", "sem gelo"] })]))
      .toEqual([["Chope", 2, ["sem gelo", "copo alto"]]]);
  });

  it("o que é igual continua numa linha só: lançado em duas vezes, e pedido pela mesa em dois pedidos", () => {
    expect(resumo([linha("a", { qty: 2 }), linha("b"), linha("c", { obs: [] })])).toEqual([["Chope", 4, []]]);
    expect(resumo([DO_CLIENTE, { ...DO_CLIENTE, uid: "m2", pedidoDaMesa: "ped2" }])).toEqual([["Chope", 4, ["sem amendoim, alergia"]]]);
  });

  // Segundo ajuste da revisão: "×2 Refri" não dizia o sabor, e a janela de remover dizia só o do primeiro.
  const refri = (uid, escolhas, extra) => linha(uid, { name: "Refri", price: 8, combo: { escolhas: escolhas.map((nome) => ({ produtoId: nome, nome, qtd: 1 })) }, ...extra });

  it("nem o mesmo produto com outra escolha; com as mesmas, em qualquer ordem, junta", () => {
    const composicao = (itens) => itensDoResumo(itens).map((i) => [i.qty, i.combo?.escolhas.map((e) => e.nome)]);
    expect(composicao([refri("a", ["Coca"]), refri("b", ["Fanta"]), refri("c", ["Coca"])])).toEqual([[2, ["Coca"]], [1, ["Fanta"]]]);
    expect(composicao([refri("a", ["Coca", "Limão"]), refri("b", ["Limão", "Coca"])])).toEqual([[2, ["Coca", "Limão"]]]);
    expect(composicao([refri("a", ["Coca"]), linha("b", { name: "Refri", price: 8 })])).toEqual([[1, ["Coca"]], [1, undefined]]);
    expect(composicao([refri("a", ["Coca"]), refri("b", ["Coca"], { combo: { escolhas: [{ produtoId: "Coca", nome: "Coca", qtd: 2 }] } })])).toHaveLength(2);
  });

  it("nem o combo cuja receita mudou no meio do turno, com o mesmo nome e o mesmo preço", () => {
    const casal = (uid, quantidade) => linha(uid, { name: "Casal", price: 70, combo: { comboId: "k1", produtos: [{ id: 1, nome: "Chope", quantidade }], escolhas: [] } });
    expect(itensDoResumo([casal("a", 2), casal("b", 3), casal("c", 2)]).map((i) => [i.qty, i.combo.produtos[0].quantidade])).toEqual([[2, 2], [1, 3]]);
  });

  it("como sempre: outro nome ou outro preço é outra linha, o cancelado não entra, e sem quantidade é um", () => {
    expect(resumo([linha("a", { qty: undefined }), linha("b", { price: 12 }), linha("c", { name: "Coca" }), linha("d", { cancelado: true })]))
      .toEqual([["Chope", 1, []], ["Chope", 1, []], ["Coca", 1, []]]);
    expect(itensDoResumo(undefined)).toEqual([]);
  });

  it("não escreve na comanda: a observação de uma linha não passa para a outra na memória", () => {
    const itens = [linha("a", { obs: ["sem gelo"] }), linha("b", { obs: ["com limão"] })];
    itensDoResumo(itens);
    itensDoPapel(itens);
    expect(itens.map((i) => i.obs)).toEqual([["sem gelo"], ["com limão"]]);
  });
});

describe("tirar um item da conta", () => {
  it("cancela só nas linhas do grupo tocado: o do cliente e o da pessoa não se trocam", () => {
    const itens = [DO_CLIENTE, DA_PESSOA, linha("p2", { qty: 3 })];
    const [doCliente, daPessoa] = itensDoResumo(itens);
    expect(pedidosDoGrupo(itens, daPessoa, 1)).toEqual([{ uid: "p1", qty: 1 }]);
    expect(pedidosDoGrupo(itens, daPessoa, 4)).toEqual([{ uid: "p1", qty: 1 }, { uid: "p2", qty: 3 }]);
    expect(pedidosDoGrupo(itens, doCliente, 1)).toEqual([{ uid: "m1", qty: 1 }]);
    // Nunca passa do grupo, nem pedindo mais do que ele tem.
    expect(pedidosDoGrupo(itens, doCliente, 9)).toEqual([{ uid: "m1", qty: 2 }]);
  });

  it("e a escolha tocada é a que sai: tirar a Fanta não cancela a Coca", () => {
    const refri = (uid, nome) => linha(uid, { name: "Refri", price: 8, combo: { escolhas: [{ produtoId: nome, nome, qtd: 1 }] } });
    const itens = [refri("coca", "Coca"), refri("fanta", "Fanta")];
    const [, fanta] = itensDoResumo(itens);
    expect(pedidosDoGrupo(itens, fanta, 1)).toEqual([{ uid: "fanta", qty: 1 }]);
  });

  it("cada linha da comanda está num grupo só, e os grupos cobrem a comanda inteira", () => {
    const itens = [DO_CLIENTE, DA_PESSOA, linha("a", { obs: "sem gelo" }), linha("b", { price: 12 }), linha("c", { cancelado: true }), linha("d", { obs: ["sem gelo"] })];
    const pedidos = itensDoResumo(itens).flatMap((grupo) => pedidosDoGrupo(itens, grupo, grupo.qty));
    expect(pedidos.map((p) => p.uid).sort()).toEqual(["a", "b", "d", "m1", "p1"]);
    expect(mesmoNoResumo(DO_CLIENTE, DA_PESSOA)).toBe(false);
  });
});

// A conta que era feita na tela, antes deste ajuste, byte a byte.
const comoEra = (items) => Object.values((items ?? []).filter((i) => !i.cancelado).reduce((acc, item) => {
  const chave = `${item.name}||${item.price}`;
  const obs = Array.isArray(item.obs) ? [...item.obs] : (item.obs ? [item.obs] : []);
  if (acc[chave]) {
    acc[chave].qty += (item.qty ?? 1);
    obs.forEach((o) => { if (!acc[chave].obs.includes(o)) acc[chave].obs.push(o); });
  } else acc[chave] = { ...item, qty: item.qty ?? 1, obs };
  return acc;
}, {}));

describe("o que é cobrado e o papel do cliente não mudam", () => {
  const COMANDAS = [
    [DO_CLIENTE, DA_PESSOA],
    [linha("a", { price: 16.1, qty: 3 }), linha("b", { price: 16.1, obs: "sem gelo" }), linha("c", { price: 16.1, obs: ["sem gelo", "copo alto"] }), linha("d", { price: 0.07, qty: 33, name: "Bala" })],
    [linha("a", { qty: undefined }), linha("b", { cancelado: true, qty: 9 }), linha("c", { price: 12 }), linha("d", { pedidoDaMesa: "ped1" })],
    [],
  ];

  it.each(COMANDAS.map((itens, n) => [n + 1, itens]))("comanda %i: o papel sai igual ao de antes, e o total é o que a venda grava", (_n, itens) => {
    expect(itensDoPapel(itens)).toEqual(comoEra(itens));
    const soma = (lista) => Math.round(lista.reduce((s, i) => s + i.price * i.qty, 0) * 100) / 100;
    expect(soma(itensDoResumo(itens))).toBe(soma(comoEra(itens)));
    expect(soma(itensDoResumo(itens))).toBe(totalItensAtivos(itens));
  });

  it("no papel, dois sabores do mesmo preço continuam numa linha só, como antes", () => {
    const itens = ["Coca", "Fanta"].map((nome) => linha(nome, { name: "Refri", price: 8, combo: { escolhas: [{ produtoId: nome, nome, qtd: 1 }] } }));
    expect(itensDoPapel(itens)).toEqual(comoEra(itens));
    expect(itensDoPapel(itens)).toHaveLength(1);
  });

  it("no papel o mesmo Chope é uma linha só: repetido, ele pareceria cobrado duas vezes", () => {
    expect(itensDoPapel([DO_CLIENTE, DA_PESSOA]).map((i) => [i.name, i.qty, i.obs])).toEqual([["Chope", 3, ["sem amendoim, alergia"]]]);
  });
});
