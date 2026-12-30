import { describe, it, expect } from "vitest";
import { conferirItem } from "./conferirItem";
import { montarItemCombo, montarItemProdutoEscolhas } from "./combos";

/**
 * Rodada 315 (TD102): o pedido que volta guardado no aparelho (o carrinho e a
 * espera, por até 2 horas) é conferido com o cardápio de agora. A regra recebe
 * o item guardado e o catálogo da tela e diz: continua igual, mudou de preço,
 * não está mais à venda (e por quê), ou precisa ser montado de novo.
 */

const HOJE = new Date();
HOJE.setHours(12, 0, 0, 0);
const AVISO = { acabou_por: "Bea", acabou_em: HOJE.toISOString() };
const QUEM = /^Calabresa acabou\. Bea avisou /;

const SUCO = { id: 1, name: "Suco", price: 10, category: "Bebidas", active: true };
const CALABRESA = { id: 21, name: "Calabresa", price: 40, category: "Pizza", active: true };
const PORTUGUESA = { id: 22, name: "Portuguesa", price: 60, category: "Pizza", active: true };
const CATUPIRY = { id: 31, name: "Catupiry", price: 0, category: "Bordas", active: true };
const PIZZA = { id: 2, name: "Pizza grande", price: 5, category: "Pizzas", active: true };

const lista = (id, itens, extra = {}) => ({
  id, nome: "Escolha", minimo: 0, maximo: 0, origem: "lista", categoria: null, regraPreco: "soma",
  itens: itens.map(([produtoId, preco, ativo = true]) => ({ produtoId, preco, ativo })), ...extra,
});
const SABORES = { id: "g-sabor", nome: "Sabores", minimo: 1, maximo: 2, origem: "categoria", categoria: "Pizza", regraPreco: "maior", itens: [] };
const BORDA = lista("g-borda", [[CATUPIRY.id, 6]], { nome: "Borda", maximo: 1 });

const catalogo = (extra = {}) => ({
  products: [SUCO, CALABRESA, PORTUGUESA, CATUPIRY, PIZZA], combos: [],
  gruposPorProduto: { [PIZZA.id]: [SABORES, BORDA] }, ...extra,
});
/** O catálogo com um produto mudado. */
const com = (produto, extra = {}) => {
  const c = catalogo(extra);
  return { ...c, products: c.products.map((p) => (p.id === produto.id ? { ...p, ...produto } : p)) };
};
const sem = (...ids) => { const c = catalogo(); return { ...c, products: c.products.filter((p) => !ids.includes(p.id)) }; };

/** O item como o celular o guarda e devolve. */
const guardado = (item, qty = 1) => JSON.parse(JSON.stringify({ ...item, qty }));
const suco = guardado({ id: 1, name: "Suco", price: 10, category: "Bebidas" }, 2);
const escolha = (produto, preco, grupo) => ({ produtoId: produto.id, nome: produto.name, qtd: 1, preco, grupoId: grupo.id, regra: grupo.regraPreco });
const MEIA = [escolha(CALABRESA, 40, SABORES), escolha(PORTUGUESA, 60, SABORES)];
// 5 da casca, 60 do sabor mais caro e 6 da borda.
const pizza = guardado(montarItemProdutoEscolhas(PIZZA, [...MEIA, escolha(CATUPIRY, 6, BORDA)]));

describe("conferirItem, o produto simples", () => {
  it("continua igual quando o preço e a venda não mudaram", () => {
    expect(conferirItem(suco, catalogo())).toEqual({ situacao: "igual", item: suco });
  });

  it("mudou de preço: diz de quanto para quanto, para cima e para baixo, e devolve o item com o de agora", () => {
    expect(conferirItem(suco, com({ id: 1, price: 12 }))).toEqual({ situacao: "mudou", de: 10, para: 12, item: { ...suco, price: 12 } });
    expect(conferirItem(suco, com({ id: 1, price: 8.5 }))).toEqual({ situacao: "mudou", de: 10, para: 8.5, item: { ...suco, price: 8.5 } });
  });

  it("o ruído do ponto flutuante não é mudança de preço", () => {
    const item = { ...suco, price: 0.1 + 0.2 };
    expect(conferirItem(item, com({ id: 1, price: 0.3 }))).toEqual({ situacao: "igual", item });
  });

  it("acabou: diz por quê, com quem avisou", () => {
    const r = conferirItem(suco, com({ id: 1, acabou: AVISO, price: 12 }));
    expect(r).toMatchObject({ situacao: "fora", item: suco });
    expect(r.porque).toMatch(/^Suco acabou\. Bea avisou /);
  });

  it("pausado, excluído ou virado insumo: não está mais à venda", () => {
    const FORA = { situacao: "fora", porque: "Suco não está mais à venda.", item: suco };
    expect(conferirItem(suco, com({ id: 1, active: false }))).toEqual(FORA);
    expect(conferirItem(suco, sem(1))).toEqual(FORA);
    expect(conferirItem(suco, com({ id: 1, category: "Insumo" }))).toEqual(FORA);
  });

  it("diz o nome que está no pedido, mesmo com o produto renomeado", () => {
    expect(conferirItem(suco, com({ id: 1, name: "Suco natural", active: false })).porque).toBe("Suco não está mais à venda.");
  });

  it("passou a pedir escolha obrigatória: precisa ser montado de novo; a opcional não atrapalha", () => {
    const obrigatoria = catalogo({ gruposPorProduto: { 1: [lista("g", [[CATUPIRY.id, 0]], { minimo: 1, maximo: 1 })] } });
    expect(conferirItem(suco, obrigatoria)).toEqual({
      situacao: "remontar", porque: "As escolhas de Suco mudaram no cardápio.", item: suco,
    });
    const opcional = com({ id: 1, price: 12 }, { gruposPorProduto: { 1: [lista("g", [[CATUPIRY.id, 3]])] } });
    expect(conferirItem(suco, opcional)).toEqual({ situacao: "mudou", de: 10, para: 12, item: { ...suco, price: 12 } });
  });

  it("não mexe no item nem no catálogo que recebeu", () => {
    const c = com({ id: 1, price: 12 });
    const antes = JSON.stringify([suco, pizza, c]);
    conferirItem(suco, c);
    conferirItem(pizza, c);
    expect(JSON.stringify([suco, pizza, c])).toBe(antes);
  });
});

describe("conferirItem, o produto com escolhas", () => {
  it("continua igual quando nada mudou", () => {
    expect(pizza.price).toBe(71);
    expect(conferirItem(pizza, catalogo())).toMatchObject({ situacao: "igual", item: pizza });
  });

  it("o preço sai da mesma conta de quando o item é montado: a casca, o sabor mais caro e a borda", () => {
    expect(conferirItem(pizza, com({ id: PIZZA.id, price: 7 }))).toMatchObject({ situacao: "mudou", de: 71, para: 73 });
    // O sabor vale o preço dele no cardápio, e o grupo cobra o mais caro.
    expect(conferirItem(pizza, com({ id: PORTUGUESA.id, price: 65 }))).toMatchObject({ situacao: "mudou", de: 71, para: 76 });
    expect(conferirItem(pizza, com({ id: CALABRESA.id, price: 45 }))).toMatchObject({ situacao: "igual" });
    // O acréscimo cadastrado no grupo.
    const bordaCara = catalogo({ gruposPorProduto: { [PIZZA.id]: [SABORES, lista("g-borda", [[CATUPIRY.id, 9]], { maximo: 1 })] } });
    expect(conferirItem(pizza, bordaCara)).toMatchObject({ situacao: "mudou", de: 71, para: 74 });
    // A regra do grupo mudou: a média de 40 e 60.
    const media = catalogo({ gruposPorProduto: { [PIZZA.id]: [{ ...SABORES, regraPreco: "media" }, BORDA] } });
    expect(conferirItem(pizza, media)).toMatchObject({ situacao: "mudou", de: 71, para: 61 });
  });

  it("o item volta com as escolhas de agora, iguais às de quem monta de novo", () => {
    const c = com({ id: PORTUGUESA.id, price: 65 });
    const refeito = montarItemProdutoEscolhas(PIZZA, [
      escolha(CALABRESA, 40, SABORES), escolha(PORTUGUESA, 65, SABORES), escolha(CATUPIRY, 6, BORDA),
    ]);
    const { item } = conferirItem(pizza, c);
    expect(item).toEqual({ ...pizza, price: refeito.price, combo: refeito.combo });
  });

  it("a escolha que acabou, que foi desligada ou que saiu da venda: montar de novo, dizendo qual", () => {
    const acabou = conferirItem(pizza, com({ id: CALABRESA.id, acabou: AVISO }));
    expect(acabou).toMatchObject({ situacao: "remontar", parte: true, item: pizza });
    expect(acabou.porque).toMatch(QUEM);
    expect(conferirItem(pizza, com({ id: CALABRESA.id, active: false }))).toMatchObject({
      situacao: "remontar", parte: true, porque: "Calabresa não está mais à venda.",
    });
    const desligada = catalogo({ gruposPorProduto: { [PIZZA.id]: [SABORES, lista("g-borda", [[CATUPIRY.id, 6, false]], { maximo: 1 })] } });
    expect(conferirItem(pizza, desligada)).toMatchObject({ situacao: "remontar", parte: true, porque: "Catupiry não está mais à venda." });
    // Excluída do cadastro: vale para o grupo da categoria e para o da lista.
    expect(conferirItem(pizza, sem(CALABRESA.id))).toMatchObject({ situacao: "remontar", parte: true, porque: "Calabresa não está mais à venda." });
    const duas = catalogo();
    duas.products = duas.products.map((p) => ([21, 31].includes(p.id) ? { ...p, acabou: AVISO } : p));
    expect(conferirItem(pizza, duas).porque).toMatch(/^Calabresa acabou\..*Catupiry acabou\./);
  });

  // A janela de escolhas ainda oferece, no grupo de lista, a opção cujo produto o dono pausou
  // (resíduo de specs/acabou-na-cozinha.md): quem monta de novo consegue o mesmo item.
  it("a conferência segue o que a janela de escolhas oferece: a opção de lista com o produto pausado continua valendo", () => {
    expect(conferirItem(pizza, com({ id: CATUPIRY.id, active: false }))).toMatchObject({ situacao: "igual" });
    expect(conferirItem(pizza, com({ id: CATUPIRY.id, acabou: AVISO }))).toMatchObject({ situacao: "remontar", parte: true });
  });

  it("o próprio produto fora da venda vem antes da escolha", () => {
    expect(conferirItem(pizza, com({ id: PIZZA.id, active: false }))).toEqual({
      situacao: "fora", porque: "Pizza grande não está mais à venda.", item: pizza,
    });
  });

  // Salvar o produto no cadastro apaga e cria os grupos de novo (salvarGrupos): o id
  // do grupo guardado no item deixa de existir mesmo quando só o preço mudou.
  it("os grupos regravados pelo cadastro, com id novo, continuam dando a conta", () => {
    const regravado = (extra) => com({ id: PIZZA.id, ...extra }, {
      gruposPorProduto: { [PIZZA.id]: [{ ...SABORES, id: "novo-1" }, { ...BORDA, id: "novo-2" }] },
    });
    const igual = conferirItem(pizza, regravado({}));
    expect(igual).toMatchObject({ situacao: "igual" });
    expect(igual.item.combo.escolhas.map((e) => e.grupoId)).toEqual(["novo-1", "novo-1", "novo-2"]);
    expect(conferirItem(pizza, regravado({ price: 8 }))).toMatchObject({ situacao: "mudou", de: 71, para: 74 });
  });

  it("dois grupos com as mesmas opções e a mesma conta, regravados: qualquer casamento dá o mesmo preço", () => {
    const sabor = (id) => ({ ...SABORES, id, minimo: 1, maximo: 1 });
    const duasMetades = guardado(montarItemProdutoEscolhas(PIZZA, [
      { ...MEIA[0], grupoId: "a" }, { ...MEIA[1], grupoId: "b" },
    ]));
    const c = com({ id: PORTUGUESA.id, price: 62 }, { gruposPorProduto: { [PIZZA.id]: [sabor("c"), sabor("d")] } });
    expect(conferirItem(duasMetades, c)).toMatchObject({ situacao: "mudou", de: 105, para: 107 });
  });

  it("sem certeza de qual é o grupo, não inventa: a mesma opção em dois grupos de preços diferentes pede para montar de novo", () => {
    const comBorda = guardado(montarItemProdutoEscolhas(SUCO, [escolha(CATUPIRY, 6, { id: "velho", regraPreco: "soma" })]));
    const c = catalogo({ gruposPorProduto: { 1: [lista("x", [[CATUPIRY.id, 6]]), lista("y", [[CATUPIRY.id, 8]])] } });
    expect(conferirItem(comBorda, c)).toEqual({
      situacao: "remontar", porque: "As escolhas de Suco mudaram no cardápio.", item: comBorda,
    });
  });

  // Ajuste da revisão (segurança A-3): salvar o produto no cadastro, sem mudar nada, travava o
  // pedido de quem tem dois grupos iguais nas opções e no preço, com limites diferentes.
  describe("dois grupos com as mesmas opções e o mesmo preço, com limites diferentes, regravados pelo cadastro", () => {
    const EXTRAS = [[CATUPIRY.id, 3]];
    const um = (id) => lista(id, EXTRAS, { nome: "Borda", minimo: 1, maximo: 1 });
    const ateTres = (id) => lista(id, EXTRAS, { nome: "Extra", minimo: 0, maximo: 3 });
    const com = (...grupos) => catalogo({ gruposPorProduto: { 1: grupos } });
    const item = (...escolhas) => guardado(montarItemProdutoEscolhas(SUCO, escolhas));
    const catupiry = (grupoId, qtd) => ({ ...escolha(CATUPIRY, 3, { id: grupoId, regraPreco: "soma" }), qtd });
    const ordens = [["o menor primeiro", com(um("n1"), ateTres("n2"))], ["o maior primeiro", com(ateTres("n2"), um("n1"))]];

    it.each(ordens)("a quantidade diz de qual grupo é, %s", (_ordem, c) => {
      // A borda e os extras; e quem escolheu os extras antes da borda.
      for (const escolhas of [[catupiry("velho-1", 1), catupiry("velho-2", 3)], [catupiry("velho-2", 3), catupiry("velho-1", 1)]]) {
        const r = conferirItem(item(...escolhas), c);
        expect(r.situacao).toBe("igual");
        expect(r.item.combo.escolhas.map((e) => [e.qtd, e.grupoId])).toEqual(escolhas.map((e) => [e.qtd, e.qtd === 1 ? "n1" : "n2"]));
      }
    });

    it.each(ordens)("a escolha única vai para o grupo obrigatório, e não deixa ele vazio, %s", (_ordem, c) => {
      const r = conferirItem(item(catupiry("velho-1", 1)), c);
      expect(r).toMatchObject({ situacao: "igual", item: { combo: { escolhas: [{ grupoId: "n1" }] } } });
    });

    it.each(ordens)("a quantidade que não cabe em nenhum continua pedindo para montar de novo, %s", (_ordem, c) => {
      expect(conferirItem(item(catupiry("velho-1", 1), catupiry("velho-2", 4)), c)).toMatchObject({ situacao: "remontar" });
      expect(conferirItem(item(catupiry("velho-2", 3)), c)).toMatchObject({ situacao: "remontar" });
    });

    it("com preços diferentes, só a quantidade que decide sozinha dá certeza", () => {
      const caro = lista("n2", [[CATUPIRY.id, 5]], { minimo: 0, maximo: 3 });
      expect(conferirItem(item(catupiry("velho-1", 1)), com(um("n1"), caro))).toMatchObject({ situacao: "remontar" });
      expect(conferirItem(item(catupiry("velho-1", 1), catupiry("velho-2", 3)), com(caro, um("n1")))).toMatchObject({ situacao: "mudou", de: 22, para: 28 });
    });
  });

  // Roda a cada desenho do celular: tentar todas as ordens de nove grupos iguais seriam 362 mil.
  it("muitos grupos iguais em tudo, regravados: um jeito só basta, sem travar o celular", () => {
    const nove = [...Array(9).keys()];
    const fatia = (id) => ({ ...SABORES, id, minimo: 1, maximo: 1 });
    const item = guardado(montarItemProdutoEscolhas(PIZZA, nove.map((n) => escolha(CALABRESA, 40, fatia(`velho-${n}`)))));
    const inicio = performance.now();
    expect(conferirItem(item, catalogo({ gruposPorProduto: { [PIZZA.id]: nove.map((n) => fatia(`novo-${n}`)) } }))).toMatchObject({ situacao: "igual" });
    expect(performance.now() - inicio).toBeLessThan(1000);
  });

  it("a escolha tirada do grupo, o grupo apagado e a regra de quantas mudada: montar de novo", () => {
    const MUDARAM = { situacao: "remontar", porque: "As escolhas de Pizza grande mudaram no cardápio." };
    const grupos = (...g) => catalogo({ gruposPorProduto: { [PIZZA.id]: g } });
    expect(conferirItem(pizza, grupos(SABORES, lista("g-borda", [[SUCO.id, 0]])))).toMatchObject(MUDARAM);
    expect(conferirItem(pizza, grupos(SABORES))).toMatchObject(MUDARAM);
    expect(conferirItem(pizza, catalogo({ gruposPorProduto: {} }))).toMatchObject(MUDARAM);
    // Só um sabor por pizza agora; ou três.
    expect(conferirItem(pizza, grupos({ ...SABORES, maximo: 1 }, BORDA))).toMatchObject(MUDARAM);
    expect(conferirItem(pizza, grupos({ ...SABORES, minimo: 3, maximo: 3 }, BORDA))).toMatchObject(MUDARAM);
    // Uma escolha obrigatória nova.
    expect(conferirItem(pizza, grupos(SABORES, BORDA, lista("g-ponto", [[SUCO.id, 0]], { minimo: 1, maximo: 1 })))).toMatchObject(MUDARAM);
  });

  it("a quantidade da escolha conta no teto e no preço, e o teto zero é sem limite", () => {
    const extras = lista("g-extra", [[CATUPIRY.id, 3]]);
    const dobro = guardado(montarItemProdutoEscolhas(SUCO, [{ ...escolha(CATUPIRY, 3, extras), qtd: 2 }]));
    const c = (grupo) => catalogo({ gruposPorProduto: { 1: [grupo] } });
    expect(conferirItem(dobro, c({ ...extras, itens: [{ produtoId: CATUPIRY.id, preco: 4, ativo: true }] })))
      .toMatchObject({ situacao: "mudou", de: 16, para: 18 });
    expect(conferirItem(dobro, c({ ...extras, maximo: 1 }))).toMatchObject({ situacao: "remontar" });
  });
});

// Ajuste da revisão (segurança B-2): os produtos vieram do banco e as escolhas não. O que
// depende só do produto é conferido; as escolhas e o preço delas, não.
describe("conferirItem, sem as escolhas e os combos (null)", () => {
  const semEscolhas = (c) => ({ ...c, combos: null, gruposPorProduto: null });

  it("o item sem escolhas é conferido: preço, pausado, excluído e acabou", () => {
    expect(conferirItem(suco, semEscolhas(catalogo()))).toEqual({ situacao: "igual", item: suco });
    expect(conferirItem(suco, semEscolhas(com({ id: 1, price: 12 })))).toEqual({ situacao: "mudou", de: 10, para: 12, item: { ...suco, price: 12 } });
    expect(conferirItem(suco, semEscolhas(com({ id: 1, active: false })))).toMatchObject({ situacao: "fora" });
    expect(conferirItem(suco, semEscolhas(sem(1)))).toMatchObject({ situacao: "fora" });
    expect(conferirItem(suco, semEscolhas(com({ id: 1, acabou: AVISO }))).porque).toMatch(/^Suco acabou\. Bea avisou /);
    // O produto tem grupo opcional, e a pessoa não escolheu nada: o preço é só o do produto.
    const semNada = guardado(montarItemProdutoEscolhas(SUCO, []));
    expect(conferirItem(semNada, semEscolhas(com({ id: 1, price: 12 })))).toMatchObject({ situacao: "mudou", de: 10, para: 12 });
  });

  it("do item com escolhas, o próprio produto fora da venda; o preço e a escolha pausada ficam como estão", () => {
    expect(conferirItem(pizza, semEscolhas(com({ id: PIZZA.id, price: 7 })))).toEqual({ situacao: "igual", item: pizza });
    // Pausada, a escolha depende do grupo: o de lista ainda a oferece.
    expect(conferirItem(pizza, semEscolhas(com({ id: CALABRESA.id, active: false })))).toEqual({ situacao: "igual", item: pizza });
    expect(conferirItem(pizza, semEscolhas(com({ id: PIZZA.id, active: false })))).toEqual({
      situacao: "fora", porque: "Pizza grande não está mais à venda.", item: pizza,
    });
  });

  // Rodada 316: o aviso da cozinha mora no produto, e nenhum grupo oferece o que acabou ou foi
  // excluído. Na 315 a escolha que acabou passava calada quando a carga das escolhas falhava.
  it("a escolha que acabou, ou excluída do cadastro, pede para montar de novo, com ou sem os grupos", () => {
    for (const c of [com({ id: CALABRESA.id, acabou: AVISO }), sem(CALABRESA.id)]) {
      const semOsGrupos = conferirItem(pizza, semEscolhas(c));
      expect(semOsGrupos).toEqual(conferirItem(pizza, c));
      expect(semOsGrupos).toMatchObject({ situacao: "remontar", parte: true, item: pizza });
    }
  });

  it("o combo fica como está, porque a lista de combos também não veio, menos com algo dele que acabou", () => {
    const combo = guardado({ id: 42, name: "Combo da casa", price: 38, combo: { comboId: "c1", produtos: [{ id: 1, nome: "Suco", quantidade: 1 }], escolhas: [escolha(CATUPIRY, 0, BORDA)] } });
    const LANCHE = { id: 42, name: "X-Burger", price: 25, category: "Lanches", active: true };
    const c = catalogo();
    expect(conferirItem(combo, semEscolhas({ ...c, products: [...c.products, LANCHE] }))).toEqual({ situacao: "igual", item: combo });
    // O principal, o que já vem nele e a escolha.
    const principal = conferirItem(combo, semEscolhas({ ...c, products: [...c.products, { ...LANCHE, acabou: AVISO }] }));
    expect(principal).toMatchObject({ situacao: "fora", parte: true, porque: expect.stringMatching(/^X-Burger acabou\./) });
    expect(conferirItem(combo, semEscolhas(com({ id: 1, acabou: AVISO })))).toMatchObject({ situacao: "fora", parte: true, porque: expect.stringMatching(/^Suco acabou\./) });
    expect(conferirItem(combo, semEscolhas(com({ id: CATUPIRY.id, acabou: AVISO })))).toMatchObject({ situacao: "remontar", parte: true, porque: expect.stringMatching(/^Catupiry acabou\./) });
  });
});

describe("conferirItem, o combo", () => {
  const BATATA = { id: 41, name: "Batata frita", price: 15, category: "Porções", active: true };
  const LANCHE = { id: 42, name: "X-Burger", price: 25, category: "Lanches", active: true };
  const BEBIDA = lista("g-bebida", [[SUCO.id, 0]], { nome: "Bebida", minimo: 1, maximo: 1 });
  const COMBO = {
    id: "c1", nome: "Combo da casa", preco_total: 38, item_principal_id: LANCHE.id,
    combo_produtos: [{ quantidade: 1, products: { id: BATATA.id, name: "Batata frita" } }],
    combo_subprodutos: [], grupos: [BEBIDA],
  };
  const doCombo = (combo = {}, produto = {}) => {
    const c = catalogo({ combos: [{ ...COMBO, ...combo }] });
    return { ...c, products: [...c.products, BATATA, LANCHE].map((p) => (p.id === produto.id ? { ...p, ...produto } : p)) };
  };
  const item = guardado({ ...montarItemCombo(COMBO, [escolha(SUCO, 0, BEBIDA)]), category: "Lanches" });

  it("continua igual, ou mudou de preço pela mesma conta do combo", () => {
    expect(conferirItem(item, doCombo())).toMatchObject({ situacao: "igual", item });
    expect(conferirItem(item, doCombo({ preco_total: 42 }))).toMatchObject({ situacao: "mudou", de: 38, para: 42, item: { price: 42, category: "Lanches", qty: 1 } });
    const comAcrescimo = { grupos: [lista("outro-id", [[SUCO.id, 5]], { minimo: 1, maximo: 1 })] };
    expect(conferirItem(item, doCombo(comAcrescimo))).toMatchObject({ situacao: "mudou", de: 38, para: 43 });
  });

  it("o combo pausado ou excluído (fora da lista de venda) não está mais à venda", () => {
    expect(conferirItem(item, { ...doCombo(), combos: [] })).toEqual({
      situacao: "fora", porque: "Combo da casa não está mais à venda.", item,
    });
  });

  it("o que já vem no combo acabou: fora da venda, dizendo o que falta e quem avisou", () => {
    const r = conferirItem(item, doCombo({}, { id: BATATA.id, acabou: AVISO }));
    expect(r).toMatchObject({ situacao: "fora", parte: true, item });
    expect(r.porque).toMatch(/^Batata frita acabou\. Bea avisou /);
  });

  it("a escolha do combo acabou, ou o que vem nele mudou: montar de novo", () => {
    expect(conferirItem(item, doCombo({}, { id: SUCO.id, acabou: AVISO }))).toMatchObject({ situacao: "remontar", parte: true });
    expect(conferirItem(item, doCombo({ combo_produtos: [] }))).toEqual({
      situacao: "remontar", porque: "O que vem em Combo da casa mudou no cardápio.", item,
    });
  });
});
