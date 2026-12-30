import { describe, it, expect, vi } from "vitest";
import { itensDoPapel, itensDoResumo, mesmoNoResumo } from "./itensDaConta";
import { pedidosDoGrupo } from "./cancelamentoNaComanda";
import { totalItensAtivos } from "./comandaItens";
import { montarComprovantePagamento } from "@/features/impressao/dados/impressao";
import { formatarComprovanteEscpos } from "@/features/impressao/regras/escposFormatador";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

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

  // Rodada 342, ajuste 3: "0.0" na frente de três cervejas virava "0.03" na tela, e duas de "1.0", "1.01.0".
  it.each([
    ["em texto, na frente", ["0.0", 3], 3],
    ["em texto, no fim", [3, "0.0"], 3],
    ["em texto nas duas", ["1.0", "1.0"], 2],
    ["ausente e nula", [undefined, null], 2],
  ])("a quantidade %s soma, em vez de emendar", (_caso, [a, b], junto) => {
    expect(itensDoResumo([linha("a", { qty: a }), linha("b", { qty: b })]).map((i) => i.qty)).toEqual([junto]);
  });

  it("o preço em texto é o mesmo produto, e sem preço é zero: a janela de remover acha as linhas dele", () => {
    const itens = [linha("a", { price: "13.00" }), linha("b"), linha("c", { name: "Água", price: undefined }), null, 3, []];
    const [chope, agua] = itensDoResumo(itens);
    expect([chope.qty, chope.price, agua.price]).toEqual([2, 13, 0]);
    expect(pedidosDoGrupo(itens, chope, 2)).toEqual([{ uid: "a", qty: 1 }, { uid: "b", qty: 1 }]);
    expect(pedidosDoGrupo(itens, agua, 1)).toEqual([{ uid: "c", qty: 1 }]);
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

  it("no papel o mesmo Chope é uma linha só: repetido, ele pareceria cobrado duas vezes", () => {
    expect(itensDoPapel([DO_CLIENTE, DA_PESSOA]).map((i) => [i.name, i.qty, i.obs])).toEqual([["Chope", 3, ["sem amendoim, alergia"]]]);
  });
});

// Rodada 344, decisão do dono: a conta escrevia "2 Refri" com a Coca, e a Fanta sumia do papel do cliente.
describe("itensDoPapel, cada sabor na sua linha", () => {
  const escolha = (nome, qtd = 1) => ({ produtoId: nome, nome, qtd });
  const refri = (escolhas, extra) => linha("r", { name: "Refri", price: 8.1, combo: { escolhas }, ...extra });
  const COCA = [escolha("Coca")];
  const FANTA = [escolha("Fanta")];
  const doPapel = (itens) => itensDoPapel(itens).map((i) => [i.name, i.qty, (i.combo?.escolhas ?? []).map((e) => e.nome), i.obs]);
  const soma = (lista) => Math.round(lista.reduce((s, i) => s + i.price * i.qty, 0) * 100) / 100;

  // O que a impressora escreve de uma unidade do item, pelo caminho da conta. As escolhas em ordem, porque a
  // ordem em que a pessoa tocou nelas não muda o que o cliente leva.
  const papelDe = (item) => formatarComprovanteEscpos(montarComprovantePagamento({
    venda: { items: [{ ...item, qty: 1, obs: [] }] }, configImpressao: { layoutComanda: [{ tipo: "itens" }] },
  }), 48).sort().join("\n");

  it("a Coca e a Fanta são duas linhas, cada uma com a sua quantidade, a sua escolha e a sua observação", () => {
    expect(doPapel([refri(COCA, { qty: 2 }), refri(FANTA, { obs: ["sem gelo"] }), refri(COCA)]))
      .toEqual([["Refri", 3, ["Coca"], []], ["Refri", 1, ["Fanta"], ["sem gelo"]]]);
  });

  it.each([
    ["as mesmas escolhas em outra ordem", refri([...COCA, escolha("Limão")]), refri([escolha("Limão"), ...COCA]), 1],
    ["a quantidade da escolha que falta vale um", refri(COCA), refri([{ nome: "Coca" }]), 1],
    ["a escolha sem nome, que o papel não escreve", refri(COCA), refri([...COCA, { qtd: 1 }]), 1],
    ["o nome com um espaço a mais no meio ou na ponta, que o papel não mostra", refri([escolha("Coca  Zero ")]), refri([escolha("Coca Zero")]), 1],
    ["a receita do combo, que o papel não escreve", refri(COCA, { combo: { produtos: [{ nome: "Chope", quantidade: 2 }], escolhas: COCA } }), refri(COCA, { combo: { produtos: [{ nome: "Chope", quantidade: 3 }], escolhas: COCA } }), 1],
    ["sem combo e com combo sem escolha", refri([], { combo: undefined }), refri([], { combo: { comboId: "k1" } }), 1],
    ["outra escolha", refri(COCA), refri(FANTA), 2],
    ["uma escolha a mais", refri(COCA), refri([...COCA, escolha("Limão")]), 2],
    ["a escolha duas vezes", refri(COCA), refri([...COCA, ...COCA]), 2],
    ["a escolha em dobro", refri(COCA), refri([escolha("Coca", 2)]), 2],
    ["sem escolha nenhuma", refri(COCA), refri([]), 2],
  ])("%s", (_caso, a, b, linhas) => {
    expect(itensDoPapel([a, b])).toHaveLength(linhas);
    // A régua é o papel: uma linha só quando ele escreveria o mesmo das duas, e nunca duas iguais.
    expect(papelDe(a) === papelDe(b)).toBe(linhas === 1);
  });

  it("a observação e o dono continuam sem separar: a mesma Coca do cliente e da equipe é uma linha, com a alergia", () => {
    expect(doPapel([refri(COCA, { obs: ["sem gelo, alergia"], pedidoDaMesa: "ped1" }), refri(COCA), refri(COCA, { obs: ["sem gelo, alergia", "com limão"] })]))
      .toEqual([["Refri", 3, ["Coca"], ["sem gelo, alergia", "com limão"]]]);
  });

  it("o sabor cancelado não vai para o papel, nem soma no que ficou", () => {
    expect(doPapel([refri(COCA), refri(FANTA, { cancelado: true }), refri(COCA, { cancelado: true, qty: 5 })])).toEqual([["Refri", 1, ["Coca"], []]]);
  });

  it("a soma das linhas do papel é a da comanda, com centavos, e a do papel de antes", () => {
    const itens = [refri(COCA, { qty: 3 }), refri(FANTA, { price: 16.13 }), refri(FANTA, { qty: 7 }), refri(COCA, { price: 16.13, qty: 3 }), refri(FANTA, { cancelado: true, qty: 9 }), linha("b", { name: "Bala", price: 0.07, qty: 33 }), refri(COCA, { qty: undefined })];
    const papel = itensDoPapel(itens);
    expect(papel).toHaveLength(5);
    expect(soma(papel)).toBe(totalItensAtivos(itens));
    expect(soma(papel)).toBe(soma(comoEra(itens)));
    // E a dos valores como saem escritos, linha a linha: ninguém paga centavo que o papel não mostra.
    const escritos = papel.map((i) => Math.round(i.price * i.qty * 100));
    expect(escritos.reduce((s, c) => s + c, 0) / 100).toBe(totalItensAtivos(itens));
  });

  // Rodada 345: a venda antiga também passa por aqui, na reimpressão de Relatórios. O banco aceitava a quantidade
  // "NaN" até a 20270411, e ela volta como texto: somada a outra linha, virava "NaN2", e o papel escrevia 1.
  it.each([
    ["que não é número", ["NaN", 2, 1]],
    ["em texto", ["2", 1, "3"]],
    ["nula ou ausente", [null, 2, undefined]],
  ])("a quantidade %s soma o que o papel escreveria linha por linha", (_caso, quantidades) => {
    const itens = quantidades.map((qty) => linha("b", { name: "Bala", price: 0.07, qty }));
    const noPapel = (items) => montarComprovantePagamento({ venda: { items } });
    const juntos = noPapel(itensDoPapel(itens));
    expect(juntos.itens).toHaveLength(1);
    expect(juntos.itens[0].qty).toBe(noPapel(itens).itens.reduce((s, i) => s + i.qty, 0));
    expect(juntos.subtotal).toBeCloseTo(noPapel(itens).subtotal, 10);
  });

  // Nenhuma tela grava zero, só quem escreve o item direto pela API. O que não foi cobrado não entra na soma.
  it("a quantidade zero não soma um no papel", () => {
    const itens = [0, 2].map((qty) => linha("chope", { name: "Chope", price: 10, qty }));
    const [chope] = montarComprovantePagamento({ venda: { items: itensDoPapel(itens) } }).itens;
    expect(chope.qty).toBe(2);
  });
});
