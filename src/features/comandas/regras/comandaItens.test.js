import { describe, it, expect } from "vitest";
import { garantirUidItens, mesclarItensComanda, totalItensAtivos, comandaEsquecida, HORAS_COMANDA_ESQUECIDA, itensNaoCancelados, itensCancelados, quantidadeCancelada, linhasConhecidas, oQueATelaConhecia, porQueNaoSoma, contarUnidades } from "./comandaItens";

describe("garantirUidItens", () => {
  it("adiciona uid a itens sem uid e preserva os existentes", () => {
    const items = [{ name: "Café", price: 5 }, { name: "Pão", price: 3, uid: "fixo" }];
    const out = garantirUidItens(items);
    expect(out[0].uid).toBeTruthy();
    expect(out[1].uid).toBe("fixo");
  });

  it("devolve a mesma referência quando nada muda (idempotente)", () => {
    const items = [{ name: "Café", price: 5, uid: "a" }];
    expect(garantirUidItens(items)).toBe(items);
  });

  it("tolera valores não-array", () => {
    expect(garantirUidItens(null)).toBe(null);
    expect(garantirUidItens(undefined)).toBe(undefined);
  });
});

describe("mesclarItensComanda", () => {
  const cafe   = { uid: "u1", name: "Café", price: 5, qty: 1 };
  const pao    = { uid: "u2", name: "Pão", price: 3, qty: 2 };
  const suco   = { uid: "u3", name: "Suco (palm)", price: 8, qty: 1 };

  it("preserva item lançado por outro dispositivo entre o snapshot e a gravação", () => {
    const { items, houveMescla } = mesclarItensComanda({
      base: [cafe],
      propostos: [cafe, pao],       // PDV lançou pão a partir do snapshot [café]
      banco: [cafe, suco],          // Palm lançou suco no meio do caminho
    });
    expect(houveMescla).toBe(true);
    expect(items).toEqual([cafe, pao, suco]);
  });

  it("não duplica itens já conhecidos pelo chamador", () => {
    const { items, houveMescla } = mesclarItensComanda({
      base: [cafe, suco],
      propostos: [cafe, suco, pao],
      banco: [cafe, suco],
    });
    expect(houveMescla).toBe(false);
    expect(items).toEqual([cafe, suco, pao]);
  });

  it("respeita remoção/cancelamento feito pelo chamador (uid na base não volta)", () => {
    // Chamador cancelou o café (não está nos propostos, mas está na base):
    // o merge não pode ressuscitá-lo só porque ele ainda existe no banco.
    const { items } = mesclarItensComanda({
      base: [cafe, pao],
      propostos: [pao],
      banco: [cafe, pao, suco],
    });
    expect(items).toEqual([pao, suco]);
  });

  it("itens legados sem uid ficam a cargo do snapshot do chamador", () => {
    const legado = { name: "Antigo", price: 10, qty: 1 };
    const { items, houveMescla } = mesclarItensComanda({
      base: [legado],
      propostos: [legado, pao],
      banco: [legado],
    });
    expect(houveMescla).toBe(false);
    expect(items).toEqual([legado, pao]);
  });

  it("tolera banco vazio ou nulo", () => {
    const { items, houveMescla } = mesclarItensComanda({ base: [cafe], propostos: [cafe], banco: null });
    expect(houveMescla).toBe(false);
    expect(items).toEqual([cafe]);
  });
});

// Rodada 342, ajuste 1 da revisão: o que o aparelho diz ao banco que conhecia.
describe("o que este aparelho conhecia da comanda", () => {
  it("para mesclar: o uid de cada linha, e as transferências que ela já mostrava", () => {
    expect(oQueATelaConhecia([{ uid: "a" }, { name: "sem uid" }, { uid: "b", transferencias: ["k1", "k2"] }, null])).toEqual(["a", "b", "b#k1", "b#k2"]);
    expect(oQueATelaConhecia(undefined)).toEqual([]);
    // Uma marca que não é lista (a comanda reescrita à mão) não derruba o lançamento.
    expect(oQueATelaConhecia([{ uid: "a", transferencias: "k1" }])).toEqual(["a"]);
  });

  it("para excluir: as linhas com a quantidade, e só o que diz qual é cada uma", () => {
    expect(linhasConhecidas([
      { uid: "a", id: 1, name: "Cerveja", price: 16.1, qty: 3, obs: ["gelada"], launched_at: "x" },
      { name: "Água", price: 5 },
      { uid: "c", name: "Pizza", price: 50, qty: 1, cancelado: true, autorizadoPor: "Gil" },
      null,
    ])).toEqual([
      { uid: "a", name: "Cerveja", price: 16.1, qty: 3 },
      { uid: null, name: "Água", price: 5, qty: 1 },
      { uid: "c", name: "Pizza", price: 50, qty: 1, cancelado: true },
    ]);
    expect(linhasConhecidas(null)).toEqual([]);
  });
});

describe("comandaEsquecida", () => {
  const agora = new Date("2026-08-10T20:00:00Z").getTime();
  const horasAtras = (h) => new Date(agora - h * 3600000).toISOString();

  it("aberta além do limite e sem nenhum item: esquecida, com as horas decorridas", () => {
    const out = comandaEsquecida({ created_at: horasAtras(9), items: [] }, agora);
    expect(out).toEqual({ esquecida: true, horas: 9 });
  });

  it("item cancelado não conta como consumo (a mesa que ficou 107h aberta)", () => {
    // A comanda tinha um único item, cancelado dias antes: valor zero para
    // cobrar, mas mesa ocupada no mapa do salão.
    const out = comandaEsquecida({
      created_at: horasAtras(107),
      items: [{ name: "Coca", price: 8, qty: 1, cancelado: true, motivoCancelamento: "m" }],
    }, agora);
    expect(out).toEqual({ esquecida: true, horas: 107 });
  });

  it("aberta há muito tempo mas com consumo ativo não é esquecida (mesa ocupada é normal)", () => {
    const out = comandaEsquecida({
      created_at: horasAtras(12),
      items: [{ name: "Chopp", price: 14, qty: 2 }],
    }, agora);
    expect(out).toEqual({ esquecida: false, horas: 12 });
  });

  it("mistura cancelado + ativo continua sendo consumo", () => {
    const out = comandaEsquecida({
      created_at: horasAtras(8),
      items: [{ price: 8, qty: 1, cancelado: true }, { price: 5, qty: 1 }],
    }, agora);
    expect(out.esquecida).toBe(false);
  });

  it("dentro do limite não é acusada, mesmo vazia (mesa que abriu e ainda não pediu)", () => {
    const out = comandaEsquecida({ created_at: horasAtras(2), items: [] }, agora);
    expect(out).toEqual({ esquecida: false, horas: 2 });
  });

  it("exatamente no limite já conta como esquecida", () => {
    expect(comandaEsquecida({ created_at: horasAtras(HORAS_COMANDA_ESQUECIDA), items: [] }, agora).esquecida).toBe(true);
    expect(comandaEsquecida({ created_at: horasAtras(HORAS_COMANDA_ESQUECIDA - 1), items: [] }, agora).esquecida).toBe(false);
  });

  it("limite configurável pelo chamador", () => {
    expect(comandaEsquecida({ created_at: horasAtras(3), items: [] }, agora, 2).esquecida).toBe(true);
    expect(comandaEsquecida({ created_at: horasAtras(3), items: [] }, agora, 24).esquecida).toBe(false);
  });

  it("sem created_at (ou com data inválida) não acusa nada", () => {
    expect(comandaEsquecida({ items: [] }, agora)).toEqual({ esquecida: false, horas: 0 });
    expect(comandaEsquecida({ created_at: "ontem", items: [] }, agora)).toEqual({ esquecida: false, horas: 0 });
    expect(comandaEsquecida(null, agora)).toEqual({ esquecida: false, horas: 0 });
  });

  it("comanda sem a lista de itens conta como sem consumo", () => {
    expect(comandaEsquecida({ created_at: horasAtras(10) }, agora).esquecida).toBe(true);
  });

  it("relógio adiantado no cliente não vira hora negativa na tela", () => {
    expect(comandaEsquecida({ created_at: horasAtras(-3), items: [] }, agora).horas).toBe(0);
  });
});

describe("totalItensAtivos", () => {
  it("soma price × qty apenas dos itens não cancelados", () => {
    expect(totalItensAtivos([
      { price: 10, qty: 2 },
      { price: 5 },                          // qty ausente conta como 1
      { price: 99, qty: 3, cancelado: true },
    ])).toBe(25);
  });

  it("tolera lista vazia ou nula", () => {
    expect(totalItensAtivos([])).toBe(0);
    expect(totalItensAtivos(null)).toBe(0);
  });

  it("arredonda: o retorno é gravado em pending.total e mostrado na tela", () => {
    // 16.1 * 3 = 48.300000000000004 em ponto flutuante. Sem arredondar, é esse
    // número que ia para o banco e aparecia na comanda do Palm.
    expect(totalItensAtivos([{ price: 16.1, qty: 3 }])).toBe(48.3);
    // 39.9 + 8.7 = 48.599999999999994 somando item por item.
    expect(totalItensAtivos([{ price: 39.9, qty: 1 }, { price: 8.7, qty: 1 }])).toBe(48.6);
  });

  it("item sem price não contamina o total com NaN", () => {
    expect(totalItensAtivos([{ qty: 2 }, { price: 7, qty: 1 }])).toBe(7);
  });

  it("item sem qty vale 1, não zero (Palm e PDV precisam do mesmo total)", () => {
    // O Palm somava com `qty || 0`: o mesmo item valia 0 no celular e 1 no
    // desktop, então a mesma comanda tinha dois totais diferentes.
    expect(totalItensAtivos([{ price: 12.5 }])).toBe(12.5);
  });
});

// Refatoração 4.8: o filtro estava escrito 14 vezes pelo app.
describe("itensNaoCancelados", () => {
  it("deixa de fora os itens cancelados e mantém a ordem", () => {
    const itens = [{ uid: "a" }, { uid: "b", cancelado: true }, { uid: "c" }];
    expect(itensNaoCancelados(itens).map((i) => i.uid)).toEqual(["a", "c"]);
  });

  it("lista ausente volta vazia", () => {
    expect(itensNaoCancelados(undefined)).toEqual([]);
  });
});

// Rodada 299 (reteste do QA de 24/12, frente relatórios, novo-2): a janela
// Comandas fechadas mostra à parte o que foi cancelado antes de fechar a conta.
describe("itensCancelados", () => {
  it("fica só com os itens cancelados, na ordem", () => {
    const itens = [{ uid: "a" }, { uid: "b", cancelado: true }, { uid: "c", cancelado: true }];
    expect(itensCancelados(itens).map((i) => i.uid)).toEqual(["b", "c"]);
  });

  it("lista ausente ou com buraco volta sem quebrar", () => {
    expect(itensCancelados(undefined)).toEqual([]);
    expect(itensCancelados([null, { uid: "x", cancelado: true }]).map((i) => i.uid)).toEqual(["x"]);
  });
});

describe("quantidadeCancelada", () => {
  it("soma a quantidade dos cancelados, sem os que valem", () => {
    const itens = [{ qty: 2 }, { qty: 3, cancelado: true }, { cancelado: true }];
    expect(quantidadeCancelada(itens)).toBe(4);
  });

  it("sem cancelado, zero", () => {
    expect(quantidadeCancelada([{ qty: 1 }])).toBe(0);
    expect(quantidadeCancelada(undefined)).toBe(0);
  });
});

// Rodada 342, ajuste 3 (S-1 e B-1 da revisão de segurança): a linha que o banco lê como zero e a tela não sabia
// somar virava a conta inteira em R$ 0,00 na hora de receber.
describe("a conta é somada como o banco a soma", () => {
  const CERVEJA = { uid: "u1", name: "Cerveja", price: 16.1, qty: 3 };
  const BATATA = { uid: "u2", name: "Batata", price: 20, qty: 1 };

  it.each([
    ["sem o preço", { name: "Água", qty: 1 }, 68.3],
    ["com o preço nulo", { name: "Água", price: null, qty: 1 }, 68.3],
    ["com o preço vazio", { name: "Água", price: "", qty: 1 }, 68.3],
    ["sem a quantidade, que vale um", { name: "Água", price: 5 }, 73.3],
    ["com a quantidade vazia, que vale um", { name: "Água", price: 5, qty: "" }, 73.3],
    ["com a quantidade em texto", { name: "Água", price: 5, qty: "2.0" }, 78.3],
    ["com os dois em texto", { name: "Água", price: "5.50", qty: "2" }, 79.3],
    ["que é uma lista", [], 68.3],
    ["que é um número", 3, 68.3],
    ["que é nula", null, 68.3],
  ])("a linha %s não muda as outras", (_caso, linha, total) => {
    expect(totalItensAtivos([CERVEJA, linha, BATATA])).toBe(total);
    expect(porQueNaoSoma([CERVEJA, linha, BATATA])).toBeNull();
  });

  it.each([
    ["o preço que não é número", { name: "Água", price: "abc", qty: 1 }],
    ["a quantidade que não é número", { name: "Água", price: 5, qty: "5e0" }],
    ["a quantidade acima do que o navegador conta", { name: "Água", price: 0, qty: JSON.parse("1e309") }],
    ["o preço acima do que o navegador conta", { name: "Água", price: JSON.parse("1e309"), qty: 1 }],
    ["o preço que é uma lista, que o Number leria como zero", { name: "Água", price: [], qty: 1 }],
    ["a quantidade que é um sim ou não", { name: "Água", price: 5, qty: true }],
  ])("%s não vira zero calado: a frase diz qual é o item, e as outras linhas continuam na conta", (_caso, linha) => {
    expect(porQueNaoSoma([CERVEJA, linha])).toBe(
      "Não dá para receber: o preço ou a quantidade de “Água” não é um número. Remova esse item e lance de novo. Se não der, fale com o suporte.",
    );
    expect(totalItensAtivos([CERVEJA, linha])).toBe(48.3);
    // Cancelado, ele sai da conta e não trava mais nada.
    expect(porQueNaoSoma([CERVEJA, { ...linha, cancelado: true }])).toBeNull();
  });

  it("dois itens que não dá para ler são ditos os dois, e o sem nome também", () => {
    expect(porQueNaoSoma([{ name: "Água", price: "x" }, { price: "x" }])).toContain("de “Água” e um item sem nome não é um número. Remova esses itens e lance de novo.");
  });

  it("quantos itens são conta em número, e o que não é linha não conta", () => {
    expect(contarUnidades([{ qty: "1.0" }, { qty: "2" }, {}, { qty: 3 }, null, [], { qty: 9, cancelado: true }])).toBe(7);
    // A que não dá para ler é um, como a venda a grava.
    expect(contarUnidades([{ qty: "abc" }, { qty: 2 }])).toBe(3);
  });

  it("o que não é linha não é item ativo, nem consumo", () => {
    expect(itensNaoCancelados([null, 3, [], "x", CERVEJA])).toEqual([CERVEJA]);
    expect(comandaEsquecida({ created_at: "2026-01-01T00:00:00Z", items: [null] }, Date.parse("2026-01-02T00:00:00Z")).esquecida).toBe(true);
  });
});
