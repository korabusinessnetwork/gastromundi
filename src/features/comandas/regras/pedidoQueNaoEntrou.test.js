import { describe, it, expect } from "vitest";
import {
  COMANDA_FECHADA, ehDoDelivery, naoEntrou, oQueAOperacaoPunha, oQueFaltou, textoDaComandaFechada, textoDoCarrinhoQueFicou,
} from "./pedidoQueNaoEntrou";
import { linhasConhecidas } from "./comandaItens";

const T = "loja-a";
const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16, qty: 3 };
const PICANHA = { uid: "p1", id: 8, name: "Picanha", price: 120, qty: 1, launched_at: "t1" };
let n = 0;
const op = (antes, depois, mais = {}) => ({
  uid: `op${++n}`, tipo: "update_itens", id: "c5", __tenant: T, items: depois, baseUids: antes.map((i) => i.uid), base: linhasConhecidas(antes), jaLancados: false, ...mais,
});
const nomes = ({ faltam }) => faltam.map((l) => `${l.name}×${l.qty}`);
const faltou = (operacao, { ops = [operacao], copias = [], outras = [] } = {}) => oQueFaltou(operacao, ops, copias, outras);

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
  const com = (mudanca) => [{ ...la, items: [{ ...la.items[0], ...mudanca }] }];

  it("é reconhecido pelo instante do lançamento e pelo item", () => {
    expect(faltou(o, { outras: [la] })).toEqual({ faltam: [], naoSabe: false });
    for (const outra of [{ launched_at: "t2" }, { id: 9, name: "Costela" }, { obs: ["mal passada"] }, { price: 99 }]) {
      expect(nomes(faltou(o, { outras: com(outra) })), JSON.stringify(outra)).toEqual(["Picanha×1"]);
    }
    const { launched_at: _sem, ...semHora } = PICANHA;
    expect(nomes(faltou(op([CERVEJA], [CERVEJA, semHora]), { outras: com({ launched_at: undefined }) }))).toEqual(["Picanha×1"]);
    // O pedaço cancelado lá também tinha entrado.
    expect(faltou(o, { outras: com({ cancelado: true, canceladoDe: "x" }) }).faltam).toEqual([]);
  });

  // Ajuste 1 da revisão: uma que chegou não prova que a outra chegou.
  it("conta as unidades: só sai do aviso o que está lá, somando as comandas, e cada unidade uma vez", () => {
    const tres = { ...PICANHA, qty: 3 };
    const lancou = op([CERVEJA], [CERVEJA, tres]);
    expect(nomes(faltou(lancou, { outras: [la] }))).toEqual(["Picanha×2"]);
    expect(nomes(faltou(lancou, { outras: [la, { ...la, id: "c7" }] }))).toEqual(["Picanha×1"]);
    expect(nomes(faltou(lancou, { outras: [la, { id: "c7", items: [{ ...PICANHA, uid: "b", qty: 2 }] }] }))).toEqual([]);
    // A mesma comanda lida duas vezes é uma só, e a própria não conta.
    expect(nomes(faltou(lancou, { outras: [la, la, { ...la, id: "c5" }] }))).toEqual(["Picanha×2"]);
    // Duas linhas iguais no mesmo pedido, a da pessoa e a do cliente, não se provam uma pela outra.
    const daMesa = { ...PICANHA, uid: "p2", pedidoDaMesa: "ped1" };
    expect(faltou(op([], [PICANHA, daMesa]), { outras: [la] }).faltam).toEqual([daMesa]);
    const irma = { ...PICANHA, uid: "p3" };
    expect(faltou(op([], [PICANHA, irma]), { outras: [la] }).faltam).toEqual([irma]);
  });

  it("a que este aparelho levou e já subiu não conta como a que ficou", () => {
    const duas = { ...PICANHA, qty: 2 };
    const lancou = op([CERVEJA], [CERVEJA, duas]);
    const levouUma = op([CERVEJA, duas], [CERVEJA, PICANHA]);
    expect(faltou(lancou, { ops: [lancou, levouUma], outras: [la] })).toEqual({ faltam: [PICANHA], naoSabe: false });
    // Outro aparelho levou uma das duas: então elas tinham entrado, e só não se sabe onde a outra está.
    expect(faltou(lancou, { outras: [la] })).toEqual({ faltam: [PICANHA], naoSabe: true });
  });

  it("a linha que ainda vai sair daquela comanda, ou baixar, não prova nada: tomá-la por entregue a perderia", () => {
    const naOutra = la.items[0];
    for (const mudanca of [op([naOutra], [], { id: "c6" }), { ...op([], [], { id: "c6" }), baseUids: undefined, base: undefined }]) {
      expect(nomes(faltou(o, { ops: [o, mudanca], outras: [la] }))).toEqual(["Picanha×1"]);
    }
    const tres = { ...naOutra, qty: 3 };
    expect(nomes(faltou(o, { ops: [o, op([tres], [{ ...tres, qty: 2 }], { id: "c6" })], outras: [{ id: "c6", items: [tres] }] }))).toEqual(["Picanha×1"]);
  });

  // Ajuste 3 da revisão: a comanda que já foi paga com ela não muda mais, e o que este aparelho ia fazer lá não conta.
  it("mas na cópia do arquivo ela conta: foi paga ali, e este aparelho não a tira mais de lá", () => {
    const paga = { ...la, arquivada_em: "2026-12-30T18:00:00.000Z" };
    const tiraria = op([la.items[0]], [], { id: "c6" });
    expect(faltou(o, { ops: [o, tiraria], outras: [paga] })).toEqual({ faltam: [], naoSabe: false });
    // A que uma transferência trouxe continua sem prova, e o aviso diz que não sabe em vez de afirmar que ela não entrou.
    const trouxe = op([CERVEJA], [CERVEJA, PICANHA], { jaLancados: true });
    expect(faltou(trouxe, { ops: [trouxe, tiraria], outras: [paga] })).toEqual({ faltam: [PICANHA], naoSabe: true });
  });

  it("mas o que este aparelho lança nela sem conhecer a linha, ou a mesa que muda, não a desfaz", () => {
    const SUCO = { uid: "s1", name: "Suco", price: 9, qty: 1 };
    for (const depois of [op([], [SUCO], { id: "c6" }), { uid: "m", tipo: "update", id: "c6", __tenant: T, changes: { mesa: "9" } }, { ...op([la.items[0]], [], { id: "c6" }), __tenant: "loja-b" }]) {
      expect(faltou(o, { ops: [o, depois], outras: [la] })).toEqual({ faltam: [], naoSabe: false });
    }
  });

  it("a linha que uma transferência trouxe tem irmãs na origem: achá-las não prova, e o aviso diz que não sabe", () => {
    const sobrouLa = { id: "c6", items: [{ ...PICANHA, uid: "outro", qty: 2 }] };
    // A operação das versões antigas não diz se eles já tinham sido lançados antes.
    for (const jaLancados of [true, undefined]) {
      const trouxe = op([CERVEJA], [CERVEJA, PICANHA], { jaLancados });
      expect(faltou(trouxe, { outras: [sobrouLa] })).toEqual({ faltam: [PICANHA], naoSabe: true });
      expect(faltou(trouxe)).toEqual({ faltam: [PICANHA], naoSabe: false });
    }
    // As unidades somadas numa linha que já estava lá: só se estão as antigas e as novas.
    const somou = op([CERVEJA], [{ ...CERVEJA, qty: 5 }], { jaLancados: true });
    const naOutra = (qty) => ({ id: "c6", items: [{ ...CERVEJA, uid: "outro", qty }] });
    const comHora = (operacao) => ({ ...operacao, items: operacao.items.map((i) => ({ ...i, launched_at: "t0" })) });
    expect([3, 5].map((qty) => faltou(comHora(somou), { outras: [{ ...naOutra(qty), items: [{ ...naOutra(qty).items[0], launched_at: "t0" }] }] }).naoSabe)).toEqual([false, true]);
  });
});

it("a frase: o número quando se sabe, o nome livre, e o que a pessoa estava fazendo", () => {
  expect(textoDaComandaFechada("Balcão")).toBe("A comanda Balcão foi fechada em outro aparelho, e este pedido não foi lançado. Abra a comanda de novo ou escolha outra.");
  expect(textoDaComandaFechada(null, { deItens: false })).toBe("A comanda foi fechada em outro aparelho, e nada foi gravado nela. Abra a comanda de novo ou escolha outra.");
});

it("e com o número já em outra comanda, de quem ela é", () => {
  expect(textoDaComandaFechada("5", { quem: "mesa 8, Ana" })).toBe("A Comanda 5 foi fechada em outro aparelho e já está aberta de novo: mesa 8, Ana. Este pedido não foi lançado. Se é dela, lance de novo. Se não, escolha outra comanda.");
  expect(textoDaComandaFechada("5", { quem: "mesa 8", deItens: false })).toBe("A Comanda 5 foi fechada em outro aparelho e já está aberta de novo: mesa 8. Nada foi gravado. Se é nela mesmo, tente de novo. Se não, escolha outra comanda.");
  expect(textoDoCarrinhoQueFicou("5", "mesa 8")).toContain("Se é dela, toque em “Lançar pedido” para pôr nela. Se não, toque em “Lançar em outra comanda”, e ele vai junto.");
  expect(textoDoCarrinhoQueFicou("5")).toContain("para abrir a comanda de novo com ele");
  for (const quem of [null, "mesa 8"]) expect(textoDoCarrinhoQueFicou("5", quem, { nadaTransferido: true })).toBe(`Nada foi transferido. ${textoDoCarrinhoQueFicou("5", quem)}`);
});

it("o espelho do delivery, e a operação que não está guardada por isto, ficam de fora", () => {
  expect([ehDoDelivery("dlv_1"), ehDoDelivery("c5"), ehDoDelivery(null)]).toEqual([true, false, false]);
  expect([naoEntrou({ retida: { motivo: COMANDA_FECHADA } }), naoEntrou({ retida: { motivo: "venda_recusada" } }), naoEntrou({}), naoEntrou(null)]).toEqual([true, false, false, false]);
});
