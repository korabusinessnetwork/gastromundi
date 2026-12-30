import { describe, it, expect } from "vitest";
import {
  COMANDA_FECHADA, ehDoDelivery, naoEntrou, oQueAOperacaoPunha, oQueFaltou, semOQueFoiParaOutra, textoDaComandaFechada,
} from "./pedidoQueNaoEntrou";
import { linhasConhecidas } from "./comandaItens";

const T = "loja-a";
const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16, qty: 3 };
const PICANHA = { uid: "p1", id: 8, name: "Picanha", price: 120, qty: 1, launched_at: "t1" };
let n = 0;
const op = (antes, depois, mais = {}) => ({
  uid: `op${++n}`, tipo: "update_itens", id: "c5", __tenant: T, items: depois, baseUids: antes.map((i) => i.uid), base: linhasConhecidas(antes), ...mais,
});
const nomes = ({ faltam }) => faltam.map((l) => `${l.name}×${l.qty}`);
const faltou = (operacao, { ops = [operacao], copias = [] } = {}) => oQueFaltou(operacao, ops, copias);

describe("o que a operação punha na comanda", () => {
  const posto = (o) => { const { sabe, postas } = oQueAOperacaoPunha(o); return [sabe, postas.map((p) => `${p.linha.name}+${p.qtd}`)]; };

  it("só a linha nova, e não o que a tela já conhecia", () => {
    expect(posto(op([CERVEJA], [CERVEJA, PICANHA]))).toEqual([true, ["Picanha+1"]]);
  });

  it("as unidades a mais de uma linha que já estava lá, como a transferência da Frente de Caixa faz", () => {
    expect(posto(op([CERVEJA], [{ ...CERVEJA, qty: 5 }]))).toEqual([true, ["Cerveja+2"]]);
    expect(posto(op([{ ...CERVEJA, qty: 0.35 }], [{ ...CERVEJA, qty: 0.6 }]))).toEqual([true, ["Cerveja+0.25"]]);
  });

  it("quem só tirou não punha nada, nem a linha cancelada", () => {
    expect(posto(op([CERVEJA, PICANHA], [{ ...CERVEJA, qty: 1 }]))).toEqual([true, []]);
    expect(posto(op([CERVEJA], [CERVEJA, { ...PICANHA, cancelado: true }]))).toEqual([true, []]);
  });

  it("a linha antiga, sem uid, ganha um ao ser gravada e não é nova", () => {
    const { uid: _sem, ...antiga } = CERVEJA;
    expect(posto(op([antiga], [{ ...CERVEJA, uid: "sorteado" }, PICANHA], { baseUids: [] }))).toEqual([true, ["Picanha+1"]]);
  });

  it("as versões antigas do app: sem os uids, a lista inteira; sem as quantidades, só o que é novo com certeza; e nas duas diz que não sabe", () => {
    expect(posto(op([], [CERVEJA, PICANHA], { baseUids: undefined, base: undefined }))).toEqual([false, ["Cerveja+3", "Picanha+1"]]);
    expect(posto({ tipo: "update", id: "c5", changes: { items: [CERVEJA] } })).toEqual([false, ["Cerveja+3"]]);
    expect(posto(op([CERVEJA], [CERVEJA, PICANHA], { base: undefined }))).toEqual([false, ["Picanha+1"]]);
    expect(posto(op([CERVEJA], [{ ...CERVEJA, qty: 5 }], { base: undefined }))).toEqual([false, ["Cerveja+5"]]);
  });

  it("a mudança de mesa e o que não é lista não punham nada", () => {
    expect(posto({ tipo: "update", id: "c5", changes: { mesa: "9" } })[1]).toEqual([]);
    expect(posto(op([], [null, 3, [], PICANHA]))[1]).toEqual(["Picanha+1"]);
  });
});

describe("o que faltou", () => {
  it("sem cópia nenhuma, tudo o que ela punha, com o uid da linha", () => {
    const o = op([CERVEJA], [CERVEJA, PICANHA]);
    expect(faltou(o)).toEqual({ faltam: [PICANHA], naoSabe: false });
  });

  it("o que está na cópia entrou: ativo, cancelado inteiro ou em parte, transferido, ou pago antes do resto", () => {
    const o = op([CERVEJA], [CERVEJA, PICANHA]);
    for (const copia of [
      { items: [CERVEJA, PICANHA] },
      { items: [{ ...PICANHA, cancelado: true }] },
      { items: [{ uid: "outro", canceladoDe: "p1", cancelado: true, qty: 1 }] },
      { items: [], itens_transferidos: [{ uid: "p1", chave: "k", qtd: -1 }] },
    ]) expect(faltou(o, { copias: [{ items: null }, copia] })).toEqual({ faltam: [], naoSabe: false });
    expect(nomes(faltou(o, { copias: [{ items: [CERVEJA], itens_transferidos: [{ uid: "u1", chave: "k", qtd: -1 }] }] }))).toEqual(["Picanha×1"]);
  });

  it("das unidades a mais ninguém prova que entraram: elas ficam guardadas, e o aviso diz que não sabe", () => {
    const o = op([CERVEJA], [{ ...CERVEJA, qty: 5 }]);
    expect(faltou(o, { copias: [{ items: [CERVEJA] }] })).toMatchObject({ faltam: [{ name: "Cerveja", qty: 2, uid: `u1+${o.uid}` }], naoSabe: false });
    // A cópia tem as cinco: podem ser destas, ou das que outro aparelho somou.
    expect(faltou(o, { copias: [{ items: [{ ...CERVEJA, qty: 5 }] }] })).toMatchObject({ faltam: [{ qty: 2 }], naoSabe: true });
  });

  it("o uid é o mesmo toda vez que se pergunta: é ele que não deixa entrar duas vezes", () => {
    const o = op([CERVEJA], [{ ...CERVEJA, qty: 5 }, PICANHA]);
    expect(faltou(o)).toEqual(faltou(o));
  });

  it("cobrada aqui depois, com a linha na conta: foi paga", () => {
    const o = op([CERVEJA], [CERVEJA, PICANHA]);
    const fechou = (linhas) => ({ uid: "x", tipo: "delete", id: "c5", __tenant: T, ...(linhas ? { linhas } : {}) });
    expect(faltou(o, { ops: [o, fechou(linhasConhecidas([CERVEJA, PICANHA]))] }).faltam).toEqual([]);
    // A exclusão das versões antigas levava a comanda inteira.
    expect(faltou(o, { ops: [o, fechou()] }).faltam).toEqual([]);
    expect(nomes(faltou(o, { ops: [o, fechou(linhasConhecidas([CERVEJA]))] }))).toEqual(["Picanha×1"]);
    // Só o que veio depois, na mesma comanda e no mesmo estabelecimento.
    expect(nomes(faltou(o, { ops: [fechou(), o, { ...fechou(), id: "c6" }, { ...fechou(), __tenant: "loja-b" }] }))).toEqual(["Picanha×1"]);
  });

  it("levada daqui para outra comanda depois, inteira ou em parte: só falta o que ficou", () => {
    const tres = { ...PICANHA, qty: 3 };
    const lancou = op([CERVEJA], [CERVEJA, tres]);
    const levou = (resta) => op([CERVEJA, tres], resta > 0 ? [CERVEJA, { ...tres, qty: resta }] : [CERVEJA]);
    expect(nomes(faltou(lancou, { ops: [lancou, levou(0)] }))).toEqual([]);
    expect(nomes(faltou(lancou, { ops: [lancou, levou(1)] }))).toEqual(["Picanha×1"]);
  });

  it("e o pedido seguinte, que já conhecia esta linha, não a conta outra vez", () => {
    const SUCO = { uid: "s1", name: "Suco", price: 9, qty: 2 };
    const primeiro = op([CERVEJA], [CERVEJA, PICANHA]);
    const segundo = op([CERVEJA, PICANHA], [CERVEJA, PICANHA, SUCO]);
    const ops = [primeiro, segundo];
    expect([nomes(faltou(primeiro, { ops })), nomes(faltou(segundo, { ops }))]).toEqual([["Picanha×1"], ["Suco×2"]]);
  });
});

describe("o que a Frente de Caixa levou para outra comanda, com uid novo e sem marca", () => {
  const o = op([CERVEJA], [CERVEJA, PICANHA]);
  const la = { id: "c6", items: [{ ...PICANHA, uid: "outro" }] };
  const sobrou = (linhas, outras, ops = [o]) => semOQueFoiParaOutra(linhas, outras, o, ops).length;

  it("é reconhecido pelo instante do lançamento e pelo produto", () => {
    expect(sobrou([PICANHA], [la])).toBe(0);
    expect(sobrou([PICANHA], [{ ...la, items: [{ ...la.items[0], launched_at: "t2" }] }])).toBe(1);
    expect(sobrou([PICANHA], [{ ...la, items: [{ ...la.items[0], id: 9, name: "Costela" }] }])).toBe(1);
    expect(sobrou([{ ...PICANHA, launched_at: undefined }], [{ ...la, items: [{ ...la.items[0], launched_at: undefined }] }])).toBe(1);
  });

  it("a comanda de onde o item ainda vai sair não prova nada: tomá-lo por entregue o perderia", () => {
    const tiraDaOrigem = op([PICANHA], [], { id: "c6" });
    expect(sobrou([PICANHA], [la], [o, tiraDaOrigem])).toBe(1);
    expect(sobrou([PICANHA], [{ ...la, id: "c5" }])).toBe(1);
  });
});

it("a frase: o número quando se sabe, o nome livre, e o que a pessoa estava fazendo", () => {
  expect(textoDaComandaFechada("Balcão")).toBe("A comanda Balcão foi fechada em outro aparelho, e este pedido não foi lançado. Abra a comanda de novo ou escolha outra.");
  expect(textoDaComandaFechada(null, { deItens: false })).toBe("A comanda foi fechada em outro aparelho, e nada foi gravado nela. Abra a comanda de novo ou escolha outra.");
});

it("o espelho do delivery, e a operação que não está guardada por isto, ficam de fora", () => {
  expect([ehDoDelivery("dlv_1"), ehDoDelivery("c5"), ehDoDelivery(null)]).toEqual([true, false, false]);
  expect([naoEntrou({ retida: { motivo: COMANDA_FECHADA } }), naoEntrou({ retida: { motivo: "venda_recusada" } }), naoEntrou({}), naoEntrou(null)]).toEqual([true, false, false, false]);
});
