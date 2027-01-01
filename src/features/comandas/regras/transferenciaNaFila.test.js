import { describe, it, expect } from "vitest";
import {
  comOQueAFilaMudou, comOQueVoltou, comOsDestinos, desfazerNaOrigem, esperaOPassoAnterior, marcasDaTransferencia, oQueHouveDepois, ondeFicaram, semElesNoDestino,
  transferenciaSemResposta,
} from "./transferenciaNaFila";

// As contas da transferência feita sem internet (rodada 348, ajuste 3 da revisão). De ponta a ponta, nas telas, em
// src/features/comandas/transferenciaQueNaoAconteceu.test.jsx.
const linha = (uid, qty, mais = {}) => ({ uid, name: uid, price: 10, qty, ...mais });
const conhecida = ({ uid, name, price, qty }) => ({ uid, name, price, qty });
/** De `antes` para `depois` na 5, com `itens` que entraram na 6. */
const transferencia = ({ antes, depois, itens, chave = "t1", para = "c6", de = "c5" }) => {
  const m = marcasDaTransferencia({ chave, de: { id: de, comanda: "5" }, para: { id: para, comanda: "6", mesa: "", apelido: undefined }, itens });
  return [
    { uid: `${chave}-poe`, tipo: "update_itens", id: para, items: itens.map((i) => ({ ...i.linha, uid: i.naDestino, qty: i.qty })), base: [], baseUids: [], transferencia: m.destino },
    { uid: `${chave}-tira`, tipo: "update_itens", id: de, items: depois, base: antes.map(conhecida), baseUids: antes.map((l) => l.uid), total: 10, transferencia: m.origem },
    ...(depois.length === 0 ? [{ uid: `${chave}-vazia`, tipo: "delete", id: de, linhas: [], transferencia: m.vazia }] : []),
  ];
};
const lancou = (uid, antes, novas) => ({
  uid, tipo: "update_itens", id: "c5", items: [...antes, ...novas], base: antes.map(conhecida), baseUids: antes.map((l) => l.uid), total: 99,
});
const quais = (items) => items.map((i) => `${i.uid}×${i.qty}`).join(" ");

describe("desfazer na origem", () => {
  const TRES = linha("u1", 3);
  const DOIS = linha("u2", 1);

  it("a linha inteira: o que tirava sai da fila, e o que apagava a comanda vazia também", () => {
    const [poe, tira, vazia] = transferencia({ antes: [TRES], depois: [], itens: [{ linha: TRES, qty: 3, naDestino: "x1" }] });
    const d = desfazerNaOrigem(poe, [poe, tira, vazia], poe.items);
    expect(d.voltam).toEqual([{ uid: "u1", linha: TRES, qty: 3 }]);
    expect([...d.tirar].sort()).toEqual(["t1-tira", "t1-vazia"]);
    expect(d.mudar.size).toBe(0);
  });

  it("só uma parte falta no destino: o que tirava passa a tirar só o resto", () => {
    const [poe, tira] = transferencia({ antes: [TRES, DOIS], depois: [DOIS], itens: [{ linha: TRES, qty: 3, naDestino: "x1" }] });
    const d = desfazerNaOrigem(poe, [poe, tira], [{ ...poe.items[0], qty: 2 }]);
    expect(quais(d.mudar.get("t1-tira").items)).toBe("u2×1 u1×2");
    expect(d.mudar.get("t1-tira").total).toBe(30);
    expect(d.tirar.size).toBe(0);
  });

  it("a gravação feita depois, que conhecia a linha menor, ganha o que voltou; a que não a conhecia fica igual", () => {
    const menor = { ...TRES, qty: 2 };
    const [poe, tira] = transferencia({ antes: [TRES], depois: [menor], itens: [{ linha: TRES, qty: 1, naDestino: "x1" }] });
    const depois = lancou("o1", [menor], [linha("s1", 1)]);
    const levouAsDuas = { ...lancou("o2", [menor], []), items: [] };
    const naoConhece = lancou("o3", [DOIS], [linha("s2", 1)]);
    const deOutra = { ...depois, uid: "o4", id: "c9" };
    const d = desfazerNaOrigem(poe, [poe, tira, depois, levouAsDuas, naoConhece, deOutra], poe.items);
    expect([quais(d.mudar.get("o1").items), quais(d.mudar.get("o1").base), d.mudar.get("o1").total]).toEqual(["u1×3 s1×1", "u1×3", 40]);
    // Quem tirou as duas que sobravam continua tirando só as duas.
    expect([quais(d.mudar.get("o2").items), quais(d.mudar.get("o2").base)]).toEqual(["u1×1", "u1×3"]);
    expect([...d.mudar.keys()]).toEqual(["o1", "o2"]);
  });

  it("duas linhas da origem que somaram numa só do destino: cada uma recebe o que saiu dela", () => {
    const outra = linha("u9", 2, { name: "u1" });
    const itens = [{ linha: { ...TRES, qty: 1 }, qty: 1, naDestino: "la" }, { linha: outra, qty: 2, naDestino: "la" }];
    const [poe, tira] = transferencia({ antes: [{ ...TRES, qty: 1 }, outra], depois: [], itens });
    // A linha que o destino já tinha ganha outro uid no que faltou.
    const d = desfazerNaOrigem(poe, [poe, tira], [linha("la+t1-poe", 3)]);
    expect(d.voltam.map(({ uid, qty }) => [uid, qty])).toEqual([["u1", 1], ["u9", 2]]);
  });

  it.each([
    ["o que tirava já subiu", (ops) => [ops[0]], (f) => f],
    ["o que faltou não é desta transferência", (ops) => ops, () => [linha("estranha", 1)]],
    ["faltou mais do que saiu", (ops) => ops, () => [linha("x1", 9)]],
    ["o que tirava não diz o que conhecia", ([poe, tira]) => [poe, { ...tira, base: undefined }], (f) => f],
  ])("não desfaz às cegas: %s", (_qual, fila, faltam) => {
    const ops = transferencia({ antes: [TRES], depois: [], itens: [{ linha: TRES, qty: 3, naDestino: "x1" }] });
    expect(desfazerNaOrigem(ops[0], fila(ops), faltam(ops[0].items))).toBeNull();
  });

  it("nem a linha antiga, sem uid: não dá para dizer qual é", () => {
    const antiga = { name: "Pão", price: 5, qty: 1 };
    const ops = transferencia({ antes: [antiga], depois: [], itens: [{ linha: antiga, qty: 1, naDestino: "x1" }] });
    expect(desfazerNaOrigem(ops[0], ops, ops[0].items)).toBeNull();
  });
});

describe("a ordem dos passos", () => {
  const TRES = linha("u1", 3);
  const [poe, tira, vazia] = transferencia({ antes: [TRES], depois: [], itens: [{ linha: TRES, qty: 3, naDestino: "x1" }] });
  // Da mesma 5, para uma terceira.
  const outra = transferencia({ antes: [TRES], depois: [], itens: [], chave: "t2", para: "c8" });

  it("cada um espera o de antes ter resposta, e o que entra em outra comanda não espera", () => {
    const ops = [poe, tira, vazia, ...outra];
    expect([poe, tira, vazia, outra[0]].map((op) => esperaOPassoAnterior(op, ops))).toEqual([false, true, true, false]);
    const com = (mais) => [{ ...poe, ...mais }, tira];
    expect(esperaOPassoAnterior(tira, com({ subiu: true }))).toBe(false);
    // Guardado esperando uma pessoa, ele já teve a resposta dele.
    expect(esperaOPassoAnterior(tira, com({ retida: { motivo: "comanda_fechada" } }))).toBe(false);
    expect(esperaOPassoAnterior(tira, [])).toBe(false);
  });

  // Segundo ajuste da revisão: a lista de um lançamento feito depois já leva a quantidade baixada.
  it("a gravação de depois na mesma origem, com marca ou sem, espera o que tira dela ter resposta", () => {
    const suco = lancou("o1", [TRES], [linha("s1", 1)]);
    const deOutra = { ...suco, uid: "o2", id: "c9" };
    const [poeDepois, tiraDepois] = outra;
    const ops = [poe, tira, suco, deOutra, poeDepois, tiraDepois];
    expect([suco, deOutra, poeDepois, tiraDepois].map((op) => esperaOPassoAnterior(op, ops))).toEqual([true, false, false, true]);
    const com = (mais) => [poe, { ...tira, ...mais }, suco];
    expect(esperaOPassoAnterior(suco, com({ subiu: true }))).toBe(false);
    expect(esperaOPassoAnterior(suco, com({ retida: { motivo: "espera_o_caixa" } }))).toBe(false);
    // O que veio antes da transferência não espera por ela, e ela espera por ele: a lista dele tem a quantidade de antes.
    expect(esperaOPassoAnterior(suco, [suco, poe, tira])).toBe(false);
    const jaRecebeu = { ...poe, subiu: true };
    const comOSuco = (mais) => esperaOPassoAnterior(tira, [{ ...suco, ...mais }, jaRecebeu, tira]);
    expect([comOSuco(), comOSuco({ subiu: true }), comOSuco({ retida: { motivo: "comanda_fechada" } })]).toEqual([true, false, false]);
    expect(esperaOPassoAnterior({ uid: "conta", tipo: "delete", id: "c5" }, [suco, { uid: "conta" }])).toBe(true);
    // A mesa não tem lista de itens.
    expect(esperaOPassoAnterior(suco, [{ uid: "m1", tipo: "update", id: "c5", changes: { mesa: "8" } }, suco])).toBe(false);
  });

  // Ajuste das revisões finais (seção 21 do spec). A operação sem o carimbo do estabelecimento nunca sobe (D-08), e segurava para
  // sempre o que vinha depois na mesma comanda, até a exclusão da conta paga.
  it("a sem carimbo, ou a de outra loja, não segura as desta", () => {
    const suco = { ...lancou("o1", [TRES], [linha("s1", 1)]), __tenant: "t1" };
    const conta = { uid: "conta", tipo: "delete", id: "c5", linhas: [{ uid: "u1", qty: 3 }], __tenant: "t1" };
    const espera = (op, de) => esperaOPassoAnterior(op, [{ ...lancou("o0", [TRES], []), ...de }, op]);
    for (const op of [suco, conta]) {
      expect([espera(op, {}), espera(op, { __tenant: null }), espera(op, { __tenant: "t2" }), espera(op, { __tenant: "t1" })]).toEqual([false, false, false, true]);
    }
    const carimbada = (o, __tenant) => ({ ...o, __tenant });
    expect(esperaOPassoAnterior(carimbada(tira, "t1"), [poe, carimbada(tira, "t1")])).toBe(false);
    expect(esperaOPassoAnterior(carimbada(tira, "t1"), [carimbada(poe, "t1"), carimbada(tira, "t1")])).toBe(true);
  });

  // O mesmo ajuste. A conta paga aqui levou três Cervejas, outro computador tinha somado duas na mesma linha, e a tela mostra as
  // duas que sobram: gravada na frente da conta, a quantidade "duas" viraria nenhuma quando ela tirasse as três dela.
  it("a gravação que partiu do que a conta paga deixou na linha espera por ela, e a que não a conhecia, não", () => {
    const conta = { uid: "conta", tipo: "delete", id: "c5", linhas: [{ uid: "u1", qty: 3 }, { uid: null, name: "agua", price: 5, qty: 1 }] };
    const depois = lancou("o1", [linha("u1", 2)], [linha("s1", 1)]);
    expect([depois, lancou("o2", [linha("s0", 1)], []), { ...depois, id: "c9" }].map((op) => esperaOPassoAnterior(op, [conta, op]))).toEqual([true, false, false]);
    for (const mais of [{ subiu: true }, { retida: { motivo: "espera_o_caixa" } }, { linhas: undefined }]) expect(esperaOPassoAnterior(depois, [{ ...conta, ...mais }, depois])).toBe(false);
    expect(esperaOPassoAnterior({ ...conta, uid: "conta2" }, [conta, { ...conta, uid: "conta2" }])).toBe(false);
  });

  // Terceiro ajuste da revisão: a comanda que ia receber, cobrada aqui, passava na frente do que ela ia receber. E, desde o
  // segundo ajuste da junção, o que só acrescenta a ela: a lista dele já leva os itens que ela ia receber.
  it("na que recebe, tudo espera: a conta, a transferência que segue para outra, com marca ou sem, e o que só acrescenta", () => {
    const conta = { uid: "conta", tipo: "delete", id: "c6", linhas: [{ uid: "x1", qty: 3 }] };
    const [poeNaSete, tiraDaSeis, vaziaDaSeis] = transferencia({ antes: [linha("x1", 3)], depois: [], itens: [{ linha: linha("x1", 3), qty: 3, naDestino: "z1" }], chave: "t3", de: "c6", para: "c7" });
    const lancou = { uid: "o9", tipo: "update_itens", id: "c6", items: [linha("x1", 3), linha("s1", 1)], base: [linha("x1", 3)], baseUids: ["x1"] };
    const ops = [poe, tira, vazia, lancou, poeNaSete, tiraDaSeis, vaziaDaSeis, conta];
    const espera = (op, fila = ops) => esperaOPassoAnterior(op, fila);
    expect([conta, tiraDaSeis, vaziaDaSeis].map((op) => espera(op))).toEqual([true, true, true]);
    // Também quando só falta a resposta dela, e o resto já subiu.
    const jaNaSete = { ...poeNaSete, subiu: true };
    expect([espera(conta, [poe, conta]), espera(tiraDaSeis, [poe, jaNaSete, tiraDaSeis])]).toEqual([true, true]);
    const outraSoma = { ...poe, uid: "t4-poe", transferencia: { ...poe.transferencia, chave: "t4" } };
    expect([lancou, { ...tiraDaSeis, transferencia: undefined }, outraSoma].map((op) => espera(op, [...ops, outraSoma]))).toEqual([true, true, true]);
    expect(espera(poeNaSete)).toBe(false);
    const respondida = { ...poe, subiu: true };
    expect(espera(conta, [respondida, conta])).toBe(false);
    expect(espera({ ...conta, id: "c9" }, [poe, { ...conta, id: "c9" }])).toBe(false);
    expect(espera(conta, [conta, poe])).toBe(false);
  });

  it("a transferência sem resposta é das duas comandas, só do mesmo estabelecimento", () => {
    const ops = [poe, tira, vazia].map((op) => ({ ...op, __tenant: "t1" }));
    expect([["c5", "t1"], ["c6", "t1"], ["c7", "t1"], ["c5", "t2"]].map(([id, de]) => transferenciaSemResposta(ops, id, de))).toEqual([true, true, false, false]);
    expect(transferenciaSemResposta([{ ...ops[1], retida: { motivo: "espera_o_caixa" } }], "c5", "t1")).toBe(false);
    for (const [n, id] of [[0, "c6"], [1, "c5"]]) {
      expect(transferenciaSemResposta([{ ...ops[n], subiu: true }], id, "t1")).toBe(false);
    }
  });

  it("mandar a origem na frente leva o destino junto, e o destino do destino", () => {
    const segue = transferencia({ antes: [TRES], depois: [], itens: [], chave: "t3", de: "c6", para: "c7" });
    expect(comOsDestinos([poe, tira, ...segue], ["c5"])).toEqual(["c5", "c6", "c7"]);
    expect(comOsDestinos([poe, tira], ["c6"])).toEqual(["c6"]);
    expect(comOsDestinos([{ tipo: "update_itens", id: "c5" }], ["c5"])).toEqual(["c5"]);
  });
});

// O banco não aceitou os itens no destino, e eles voltaram para a origem. O que este aparelho já tinha feito com eles lá:
describe("a comanda que não recebeu os itens", () => {
  const TRES = linha("u1", 3);
  const [poe, tira] = transferencia({ antes: [TRES], depois: [{ ...TRES, qty: 1 }], itens: [{ linha: TRES, qty: 2, naDestino: "x1" }] });
  const depoisDe = (...mais) => [poe, tira, ...mais];

  it("cobrada aqui com eles, ou levados para outra: diz qual dos dois", () => {
    const conta = (mais) => ({ uid: "conta", tipo: "delete", id: "c6", linhas: [{ uid: "x1", qty: 2 }], ...mais });
    const segue = (depois) => transferencia({ antes: [linha("x1", 2)], depois, itens: [], chave: "t3", de: "c6", para: "c7" });
    expect(oQueHouveDepois(poe, depoisDe(conta()))).toEqual({ cobradaAqui: true });
    // A guardada pela versão antiga do app levava a comanda inteira, sem dizer as linhas.
    expect(oQueHouveDepois(poe, depoisDe(conta({ linhas: undefined })))).toEqual({ cobradaAqui: true });
    expect(oQueHouveDepois(poe, depoisDe(...segue([linha("x1", 1)])))).toEqual({ levadosPara: "6" });
    for (const nada of [[], [conta({ id: "c5" })], [conta({ linhas: [{ uid: "s1", qty: 1 }] })], segue([linha("x1", 2)]), [conta({ transferencia: { papel: "vazia", chave: "t9" } })]]) {
      expect(oQueHouveDepois(poe, depoisDe(...nada))).toEqual({});
    }
    expect(oQueHouveDepois(poe, [conta(), poe, tira])).toEqual({});
  });

  it("o que foi lançado nela depois vai sem eles, e a linha que ela já tinha perde só as que iam entrar", () => {
    const op = (uid, mais) => ({ uid, tipo: "update_itens", id: "c6", total: 99, items: [linha("x1", 2), linha("s1", 1)], base: [conhecida(linha("x1", 2))], ...mais });
    const muda = semElesNoDestino(poe, depoisDe(op("o1"), op("o2", { items: [linha("x1", 5)], base: [linha("x1", 5)] }), op("o3", { id: "c5" }), op("o4", { base: undefined })));
    expect([...muda.keys()]).toEqual(["o1", "o2"]);
    expect([quais(muda.get("o1").items), quais(muda.get("o1").base), muda.get("o1").total]).toEqual(["s1×1", "", 10]);
    expect([quais(muda.get("o2").items), quais(muda.get("o2").base)]).toEqual(["x1×3", "x1×3"]);
  });

  it("a gravação que esperava na hora também, e a tela mostra o que o banco vai ter", () => {
    const g = { items: [linha("u1", 2), linha("x1", 2), linha("s1", 1)], base: [linha("u1", 2), linha("x1", 2)] };
    const voltaram = [{ uid: "u1", qty: 1, linha: linha("u1", 3) }, { uid: "u7", qty: 1, linha: linha("u7", 1) }];
    const junto = comOQueAFilaMudou(g, { voltaram, sairam: poe.transferencia.itens });
    expect([junto.items, junto.base, junto.naTela].map(quais)).toEqual(["u1×3 s1×1", "u1×3", "u1×3 s1×1 u7×1"]);
    expect(quais(comOQueAFilaMudou(g, {}).naTela)).toBe(quais(g.items));
    // A cancelada fica: ela é registro.
    expect(comOQueAFilaMudou({ items: [linha("x1", 2, { cancelado: true })], base: [] }, { sairam: poe.transferencia.itens }).items).toHaveLength(1);
  });
});

describe("a gravação que partiu da comanda sem o que voltou", () => {
  it("a linha que ela conhecia ganha as unidades, e a que tinha saído inteira fica com o banco", () => {
    const menor = linha("u1", 2);
    const g = { items: [menor, linha("s1", 1)], base: [menor] };
    const juntos = comOQueVoltou(g, [{ uid: "u1", qty: 1, linha: linha("u1", 3) }, { uid: "u7", qty: 1, linha: linha("u7", 1) }]);
    expect([quais(juntos.items), quais(juntos.base)]).toEqual(["u1×3 s1×1", "u1×3"]);
    expect(comOQueVoltou(g, [])).toBe(g);
  });
});

describe("onde os itens estão", () => {
  const voltam = [{ uid: "u1", qty: 3, linha: linha("u1", 3) }];
  const comanda = (...items) => ({ items });
  it.each([
    ["aberta, com todos", { aberta: comanda(linha("u1", 3)), copias: [] }, "aberta"],
    ["aberta, com menos do que ia sair", { aberta: comanda(linha("u1", 2)), copias: [] }, "conferir"],
    ["aberta, com eles cancelados", { aberta: comanda(linha("u1", 3, { cancelado: true })), copias: [] }, "conferir"],
    ["fechada com eles", { aberta: null, copias: [comanda(linha("u1", 3))] }, "fechada"],
    ["fechada com uma parte em cada cópia", { aberta: null, copias: [comanda(linha("u1", 1)), comanda(linha("u1", 2))] }, "fechada"],
    ["fechada, e outro aparelho os tinha levado", { aberta: null, copias: [{ items: [], itens_transferidos: [{ uid: "u1", chave: "k", qtd: -3 }] }] }, "conferir"],
    ["fechada sem eles: o pedido nunca chegou lá", { aberta: null, copias: [comanda()] }, "nenhuma"],
    ["sem rastro", { aberta: null, copias: [] }, "nenhuma"],
  ])("na origem %s", (_como, origem, onde) => { expect(ondeFicaram(voltam, origem).onde).toBe(onde); });

  it("com uma parte paga na origem, só o que não está nela volta a ser oferecido", () => {
    const dois = [...voltam, { uid: "s1", qty: 1, linha: linha("s1", 1) }];
    const { onde, faltam } = ondeFicaram(dois, { aberta: null, copias: [comanda(linha("u1", 2))] });
    expect([onde, faltam.map((i) => [i.name, i.qty])]).toEqual(["nenhuma", [["u1", 1], ["s1", 1]]]);
    expect(new Set(faltam.map((i) => i.uid)).size).toBe(2);
  });
});
