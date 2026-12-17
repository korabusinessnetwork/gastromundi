import { describe, it, expect } from "vitest";
import { calcularBaixasEscolhas, montarItemCombo, montarItemProdutoEscolhas, mesmoItemDeVenda, precoDasEscolhas, precoComEscolhas } from "./combos";
import { montarVendaFiscal } from "@/features/fiscal/regras/nfceVenda";
import { round2 } from "@/features/caixa/regras/vendas";

describe("calcularBaixasEscolhas", () => {
  const item = (extra = {}) => ({
    id: null,
    qty: 1,
    combo: {
      comboId: "c1",
      escolhas: [
        { produtoId: 10, nome: "X-Salada", qtd: 1 },
        { produtoId: 11, nome: "Coca",     qtd: 2 },
      ],
    },
    ...extra,
  });

  it("baixa cada escolha multiplicando pela qty do item", () => {
    const r = calcularBaixasEscolhas([item({ qty: 3 })]);
    expect(r).toEqual([
      { produtoId: 10, nome: "X-Salada", qtd: 3 },
      { produtoId: 11, nome: "Coca",     qtd: 6 },
    ]);
  });

  it("soma a mesma escolha vinda de combos/itens diferentes", () => {
    const outro = item({ qty: 1 });
    outro.combo = { comboId: "c2", escolhas: [{ produtoId: 10, nome: "X-Salada", qtd: 1 }] };
    const r = calcularBaixasEscolhas([item({ qty: 2 }), outro]);
    expect(r.find((x) => x.produtoId === 10).qtd).toBe(3);
  });

  it("ignora cancelados, itens sem escolhas e escolhas sem produtoId", () => {
    const r = calcularBaixasEscolhas([
      item({ cancelado: true }),
      { id: 5, qty: 2 }, // produto avulso, sem escolhas
      { id: 8, qty: 1, combo: { escolhas: [null, {}, { nome: "sem id" }] } },
    ]);
    expect(r).toEqual([]);
  });

  it("assume qty 1 quando o item não traz quantidade", () => {
    const it_ = item();
    delete it_.qty;
    const r = calcularBaixasEscolhas([it_]);
    expect(r[0].qtd).toBe(1);
  });

  it("lida com lista nula/vazia sem lançar", () => {
    expect(calcularBaixasEscolhas(null)).toEqual([]);
    expect(calcularBaixasEscolhas([null, {}, { combo: {} }, { combo: { escolhas: [] } }])).toEqual([]);
  });
});

describe("montarItemCombo", () => {
  const comboDb = { id: "c1", nome: "Combo X-Burguer", preco_total: 35.5 };
  const escolhas = [
    { produtoId: 7, nome: "X-Burguer", qtd: 1 },
    { produtoId: 10, nome: "Coca", qtd: 1 },
  ];

  it("monta o item de combo com id null, preço fixo e as escolhas", () => {
    const item = montarItemCombo(comboDb, escolhas);
    expect(item.id).toBeNull();
    expect(item.name).toBe("Combo X-Burguer");
    expect(item.price).toBe(35.5);
    expect(item.combo.comboId).toBe("c1");
    // grupoId/regra entram no retrato da escolha: escolha sem grupo é a
    // de sempre, com a regra que o sistema sempre usou.
    expect(item.combo.escolhas).toEqual([
      { produtoId: 7, nome: "X-Burguer", qtd: 1, preco: 0, grupoId: null, regra: "soma" },
      { produtoId: 10, nome: "Coca", qtd: 1, preco: 0, grupoId: null, regra: "soma" },
    ]);
  });

  it("soma acréscimos das escolhas ao preço do combo", () => {
    const item = montarItemCombo(comboDb, [{ produtoId: 9, nome: "Premium", qtd: 2, preco: 3 }]);
    expect(item.price).toBe(35.5 + 6);
  });

  it("aceita combo sem escolhas e retorna null sem combo", () => {
    expect(montarItemCombo(comboDb).combo.escolhas).toEqual([]);
    expect(montarItemCombo(null)).toBeNull();
  });
});

describe("montarItemProdutoEscolhas", () => {
  const produto = { id: 20, name: "Refrigerante", price: 5, category: "Bebidas" };

  it("usa o id do produto e soma acréscimos das escolhas ao preço", () => {
    const item = montarItemProdutoEscolhas(produto, [{ produtoId: 30, nome: "Suco", qtd: 1, preco: 2 }]);
    expect(item.id).toBe(20);
    expect(item.name).toBe("Refrigerante");
    expect(item.price).toBe(7);
    expect(item.category).toBe("Bebidas");
    expect(item.combo.comboId).toBeUndefined();
    expect(item.combo.escolhas).toEqual([{ produtoId: 30, nome: "Suco", qtd: 1, preco: 2, grupoId: null, regra: "soma" }]);
  });

  it("retorna null sem produto ou sem id", () => {
    expect(montarItemProdutoEscolhas(null)).toBeNull();
    expect(montarItemProdutoEscolhas({ name: "sem id" })).toBeNull();
  });
});

describe("mesmoItemDeVenda", () => {
  it("produto avulso não se mistura com produto de seleção do mesmo id", () => {
    const avulso = { id: 20 };
    const comSelecao = { id: 20, combo: { escolhas: [{ produtoId: 30, qtd: 1 }] } };
    expect(mesmoItemDeVenda(avulso, comSelecao)).toBe(false);
    expect(mesmoItemDeVenda(avulso, { id: 20 })).toBe(true);
  });

  it("empilha combos idênticos e separa combos com escolhas diferentes", () => {
    const a = { id: null, combo: { comboId: "c1", escolhas: [{ produtoId: 7, qtd: 1 }, { produtoId: 10, qtd: 1 }] } };
    const b = { id: null, combo: { comboId: "c1", escolhas: [{ produtoId: 10, qtd: 1 }, { produtoId: 7, qtd: 1 }] } };
    const c = { id: null, combo: { comboId: "c1", escolhas: [{ produtoId: 8, qtd: 1 }, { produtoId: 10, qtd: 1 }] } };
    expect(mesmoItemDeVenda(a, b)).toBe(true); // mesma composição, ordem diferente
    expect(mesmoItemDeVenda(a, c)).toBe(false); // hambúrguer diferente
  });

  it("combos diferentes nunca se misturam", () => {
    const a = { id: null, combo: { comboId: "c1", escolhas: [] } };
    const b = { id: null, combo: { comboId: "c2", escolhas: [] } };
    expect(mesmoItemDeVenda(a, b)).toBe(false);
  });

  it("null-safe", () => {
    expect(mesmoItemDeVenda(null, { id: 1 })).toBe(false);
  });
});

describe("precoDasEscolhas — cada grupo cobra pela própria regra", () => {
  const sabor = (nome, preco, qtd = 1) => ({ produtoId: nome, nome, preco, qtd, grupoId: "sabores", regra: "maior" });

  describe("soma (extras)", () => {
    it("cada opção soma o próprio valor, multiplicado pela quantidade", () => {
      expect(precoDasEscolhas([
        { produtoId: 1, preco: 4, qtd: 1, grupoId: "extras", regra: "soma" },
        { produtoId: 2, preco: 3, qtd: 2, grupoId: "extras", regra: "soma" },
      ])).toBe(10);
    });

    it("escolha antiga, sem grupo nem regra, continua somando", () => {
      // É o dado que já está gravado em comanda e venda: não pode mudar
      // de preço porque o sistema ganhou regras novas.
      expect(precoDasEscolhas([
        { produtoId: 1, preco: 4, qtd: 1 },
        { produtoId: 2, preco: 6, qtd: 1 },
      ])).toBe(10);
    });
  });

  describe("maior (sabores de pizza)", () => {
    it("meio a meio vale o meio mais caro, não a soma dos dois", () => {
      expect(precoDasEscolhas([sabor("Calabresa", 40), sabor("Portuguesa", 60)])).toBe(60);
    });

    it("quatro sabores de R$ 40 continuam sendo UMA pizza de R$ 40", () => {
      // O bug que motivou a regra: somando, esta pizza saía por R$ 160.
      expect(precoDasEscolhas([
        sabor("A", 40), sabor("B", 40), sabor("C", 40), sabor("D", 40),
      ])).toBe(40);
    });

    it("repetir o mesmo sabor não multiplica — 2/4 de calabresa é parte de uma pizza", () => {
      expect(precoDasEscolhas([sabor("Calabresa", 40, 2), sabor("Portuguesa", 60, 2)])).toBe(60);
    });

    it("um sabor só custa o próprio preço", () => {
      expect(precoDasEscolhas([sabor("Calabresa", 40)])).toBe(40);
    });
  });

  describe("media", () => {
    it("meio a meio sai pela média dos dois", () => {
      const meio = (nome, preco, qtd = 1) => ({ produtoId: nome, preco, qtd, grupoId: "s", regra: "media" });
      expect(precoDasEscolhas([meio("A", 40), meio("B", 60)])).toBe(50);
    });

    it("a fração pondera: 3/4 do barato puxa o preço para baixo", () => {
      const q = (nome, preco, qtd) => ({ produtoId: nome, preco, qtd, grupoId: "s", regra: "media" });
      // (40*3 + 60*1) / 4
      expect(precoDasEscolhas([q("A", 40, 3), q("B", 60, 1)])).toBe(45);
    });
  });

  describe("vários grupos no mesmo item", () => {
    it("a regra vale DENTRO do grupo; grupos diferentes se somam", () => {
      // Pizza: sabores cobram o mais caro (60), borda soma (8).
      expect(precoDasEscolhas([
        sabor("Calabresa", 40),
        sabor("Portuguesa", 60),
        { produtoId: "borda", preco: 8, qtd: 1, grupoId: "borda", regra: "soma" },
      ])).toBe(68);
    });

    it("dois grupos 'maior' não se confundem num só", () => {
      expect(precoDasEscolhas([
        { produtoId: "a", preco: 40, qtd: 1, grupoId: "g1", regra: "maior" },
        { produtoId: "b", preco: 10, qtd: 1, grupoId: "g2", regra: "maior" },
      ])).toBe(50);
    });
  });

  it("sem escolha nenhuma o acréscimo é zero", () => {
    expect(precoDasEscolhas([])).toBe(0);
    expect(precoDasEscolhas(null)).toBe(0);
  });

  it("regra desconhecida cai em soma em vez de zerar o preço", () => {
    // Cobrar de menos calado é pior do que cobrar pela regra antiga.
    expect(precoDasEscolhas([
      { produtoId: 1, preco: 5, qtd: 1, grupoId: "g", regra: "metade" },
      { produtoId: 2, preco: 5, qtd: 1, grupoId: "g", regra: "metade" },
    ])).toBe(10);
  });
});

describe("montarItem* com regra de preço", () => {
  it("o combo aplica a regra do grupo, não a soma", () => {
    const item = montarItemCombo({ id: "c1", nome: "Pizza", preco_total: 0 }, [
      { produtoId: 1, nome: "Calabresa", preco: 40, qtd: 1, grupoId: "s", regra: "maior" },
      { produtoId: 2, nome: "Portuguesa", preco: 60, qtd: 1, grupoId: "s", regra: "maior" },
    ]);
    expect(item.price).toBe(60);
  });

  it("o produto com seleção soma a regra ao próprio preço base", () => {
    const item = montarItemProdutoEscolhas({ id: 9, name: "Pizza Grande", price: 5 }, [
      { produtoId: 1, nome: "Calabresa", preco: 40, qtd: 1, grupoId: "s", regra: "maior" },
      { produtoId: 2, nome: "Portuguesa", preco: 60, qtd: 1, grupoId: "s", regra: "maior" },
    ]);
    expect(item.price).toBe(65);
  });

  it("a escolha guarda o grupo e a regra usados na venda", () => {
    // Retrato do momento: o dono pode trocar a regra amanhã e a comanda
    // de hoje continua explicando o próprio preço.
    const item = montarItemCombo({ id: "c1", nome: "Pizza", preco_total: 0 }, [
      { produtoId: 1, nome: "Calabresa", preco: 40, qtd: 1, grupoId: "s", regra: "maior" },
    ]);
    expect(item.combo.escolhas[0]).toMatchObject({ grupoId: "s", regra: "maior" });
  });
});

describe("itens fixos do combo", () => {
  const combo = {
    id: "c1",
    nome: "Combo Lanche",
    preco_total: 35,
    escolhasFixas: [
      { produtoId: 9, nome: "Batata frita", qtd: 1, preco: 0, grupoId: "fixos", regra: "soma", fixo: true },
    ],
  };

  it("entram no item sem o cliente escolher", () => {
    const item = montarItemCombo(combo, []);
    expect(item.combo.escolhas.map((e) => e.nome)).toEqual(["Batata frita"]);
  });

  it("NÃO mexem no preço — já estão dentro do valor do combo", () => {
    expect(montarItemCombo(combo, []).price).toBe(35);
  });

  it("vêm antes do que o cliente escolheu, na ordem que a comanda imprime", () => {
    const item = montarItemCombo(combo, [
      { produtoId: 10, nome: "Coca", qtd: 1, preco: 0 },
    ]);
    expect(item.combo.escolhas.map((e) => e.nome)).toEqual(["Batata frita", "Coca"]);
  });

  it("baixam estoque como qualquer escolha — é o motivo de virarem escolha", () => {
    const item = { ...montarItemCombo(combo, []), qty: 2 };
    const baixas = calcularBaixasEscolhas([item]);
    expect(baixas).toEqual([{ produtoId: 9, nome: "Batata frita", qtd: 2 }]);
  });

  it("um item fixo de preço zero não zera a conta de um grupo de sabores", () => {
    // O risco real: se o fixo caísse no MESMO balde dos sabores com regra
    // 'maior', o máximo entre 0 e 40 ainda seria 40 — mas com 'media' a
    // média despencaria. Por isso o fixo tem grupo próprio.
    const pizza = {
      id: "c2", nome: "Pizza", preco_total: 0,
      escolhasFixas: [{ produtoId: 9, nome: "Borda", qtd: 1, preco: 0, grupoId: "fixos", regra: "soma" }],
    };
    const item = montarItemCombo(pizza, [
      { produtoId: 1, nome: "Calabresa", preco: 40, qtd: 1, grupoId: "s", regra: "media" },
      { produtoId: 2, nome: "Portuguesa", preco: 60, qtd: 1, grupoId: "s", regra: "media" },
    ]);
    expect(item.price).toBe(50);
  });

  it("combo sem itens fixos continua exatamente como era", () => {
    const semFixos = { id: "c3", nome: "Só escolhas", preco_total: 20 };
    const item = montarItemCombo(semFixos, [{ produtoId: 1, nome: "X", qtd: 1, preco: 5 }]);
    expect(item.price).toBe(25);
    expect(item.combo.escolhas).toHaveLength(1);
  });
});

// C44 da varredura de 2026-12-17 e TD034: com a regra média, o preço do item
// ficava com fração de centavo. Três sabores de 40, 45 e 60 davam 48,333...;
// lançada em duas rodadas, a pizza era cobrada por 96,67 no caixa (que soma e
// arredonda no fim) e somava 96,66 na nota (que arredonda linha por linha).
describe("preço com regra média fica em centavos exatos", () => {
  const sabor = (produtoId, preco, qtd = 1) => ({ produtoId, nome: `Sabor ${produtoId}`, preco, qtd, grupoId: "s", regra: "media" });
  const pizza = { id: 9, name: "Pizza Grande", price: 0, category: "Pizzas" };

  it("três sabores (40, 60, 55) saem a R$ 51,67 no produto e no combo", () => {
    const escolhas = [sabor(1, 40), sabor(2, 60), sabor(3, 55)];
    expect(montarItemProdutoEscolhas(pizza, escolhas).price).toBe(51.67);
    expect(montarItemCombo({ id: "c1", nome: "Pizza", preco_total: 0 }, escolhas).price).toBe(51.67);
    expect(precoComEscolhas(0, escolhas)).toBe(51.67);
  });

  it("a mesma pizza lançada em duas rodadas: o caixa cobra o que a nota soma", () => {
    const item = montarItemProdutoEscolhas(pizza, [sabor(1, 40), sabor(2, 45), sabor(3, 60)]);
    expect(item.price).toBe(48.33);
    const duasRodadas = [{ ...item, qty: 1 }, { ...item, qty: 1 }];
    const cobrado = round2(duasRodadas.reduce((s, i) => s + i.price * i.qty, 0));
    const naNota = montarVendaFiscal({ items: duasRodadas }).itens.reduce((s, i) => s + Math.round(i.vProd * 100), 0) / 100;
    expect(cobrado).toBe(96.66);
    expect(naNota).toBe(cobrado);
  });

  it("três pizzas na mesma linha: o total do item é o que vai para a nota", () => {
    const item = { ...montarItemProdutoEscolhas(pizza, [sabor(1, 40), sabor(2, 60), sabor(3, 55)]), qty: 3 };
    expect(montarVendaFiscal({ items: [item] }).itens[0].vProd).toBe(155.01);
    expect(round2(item.price * item.qty)).toBe(155.01);
  });

  it("a conta é em centavos inteiros: meio centavo sobe, sem o erro do ponto flutuante", () => {
    // (10,02 + 10,03) / 2 = 10,025. Em ponto flutuante vira 10,02499999...,
    // e arredondar dali daria 10,02; em centavos é 1002,5, que sobe para 1003.
    expect(montarItemProdutoEscolhas(pizza, [sabor(1, 10.02), sabor(2, 10.03)]).price).toBe(10.03);
  });

  it("o preço base e os outros grupos entram na mesma conta em centavos", () => {
    const item = montarItemProdutoEscolhas({ ...pizza, price: 0.1 }, [
      sabor(1, 40), sabor(2, 60), sabor(3, 55),
      { produtoId: 4, nome: "Borda", preco: 0.2, qtd: 1, grupoId: "borda", regra: "soma" },
    ]);
    expect(item.price).toBe(51.97);
  });

  it("soma e mais cara continuam como eram", () => {
    expect(montarItemProdutoEscolhas({ ...pizza, price: 5 }, [
      { produtoId: 1, nome: "A", preco: 40, qtd: 1, grupoId: "s", regra: "maior" },
      { produtoId: 2, nome: "B", preco: 60, qtd: 1, grupoId: "s", regra: "maior" },
      { produtoId: 3, nome: "Bacon", preco: 4.5, qtd: 2, grupoId: "e", regra: "soma" },
    ]).price).toBe(74);
  });
});
