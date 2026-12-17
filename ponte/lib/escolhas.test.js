import { describe, it, expect, vi } from "vitest";

// O sistema é a régua: a Ponte não importa nada do app (ver ponte/README.md),
// então a conta das escolhas mora duas vezes, aqui e em src/. Este teste é o
// que segura as duas iguais, comparando o resultado para os mesmos dados.
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
import { resolverOpcoes as resolverOpcoesDoSistema } from "../../src/features/cardapio/dados/gruposEscolha.js";
import {
  precoDasEscolhas as precoDasEscolhasDoSistema,
  precoComEscolhas as precoComEscolhasDoSistema,
  montarItemProdutoEscolhas,
} from "../../src/features/cardapio/regras/combos.js";
import { montarVendaFiscal } from "../../src/features/fiscal/regras/nfceVenda.js";
import { resolverOpcoes, precoDasEscolhas, precoComEscolhas, conferirEscolhas, gruposDoProduto } from "./escolhas.js";
import { validarPedido } from "./pedidos.js";

const products = [
  { id: 1, name: "Pizza grande", price: 10, category: "Pizzas" },
  { id: 2, name: "Calabresa", price: 40, category: "Sabores" },
  { id: 3, name: "Portuguesa", price: 60, category: "Sabores" },
  { id: 4, name: "Bacon", price: 4, category: "Extras" },
  { id: 5, name: "Cheddar", price: 3, category: "Extras" },
  { id: 6, name: "Refrigerante", price: 6, category: "Bebidas" },
  { id: 7, name: "Coca", price: 8, category: "Bebidas" },
  { id: 8, name: "Fanta", price: 6, category: "Bebidas" },
  { id: 9, name: "Água", price: 4, category: "Bebidas" },
  { id: 10, name: "Sabor pausado", price: 50, category: "Sabores", active: false },
  { id: 11, name: "Pizza média", price: 0, category: "Pizzas" },
  { id: 12, name: "Frango", price: 55, category: "Sabores" },
];

const SABORES_MAIOR = { id: "g-sab", nome: "Sabores", minimo: 2, maximo: 2, origem: "categoria", categoria: "Sabores", regraPreco: "maior", ordem: 0, itens: [] };
const EXTRAS = {
  id: "g-ext", nome: "Extras", minimo: 0, maximo: 0, origem: "lista", categoria: null, regraPreco: "soma", ordem: 1,
  itens: [
    { id: "i1", produtoId: 4, preco: 4, ativo: true },
    { id: "i2", produtoId: 5, preco: 3, ativo: true },
    { id: "i3", produtoId: 9, preco: 2, ativo: false },
    { id: "i4", produtoId: 999, preco: 1, ativo: true },
  ],
};
const REFRI = {
  id: "g-ref", nome: "Qual refrigerante", minimo: 1, maximo: 1, origem: "lista", categoria: null, regraPreco: "soma", ordem: 0,
  itens: [{ id: "i5", produtoId: 7, preco: 2, ativo: true }, { id: "i6", produtoId: 8, preco: 0, ativo: true }],
};
const SABORES_MEDIA = { id: "g-med", nome: "Sabores", minimo: 1, maximo: 3, origem: "lista", categoria: null, regraPreco: "media", ordem: 0,
  itens: [{ id: "i7", produtoId: 2, preco: null, ativo: true }, { id: "i8", produtoId: 3, preco: 0, ativo: true }, { id: "i9", produtoId: 12, preco: 0, ativo: true }] };
const SEM_ID = { nome: "Ponto", minimo: 1, maximo: 1, origem: "lista", regraPreco: "soma", itens: [{ produtoId: 4, preco: 1 }] };

const gruposPorProduto = { 1: [SABORES_MAIOR, EXTRAS], 6: [REFRI], 11: [SABORES_MEDIA] };

describe("escolhas na Ponte, a mesma conta do sistema", () => {
  it("as opções de cada grupo saem iguais às do sistema", () => {
    for (const g of [SABORES_MAIOR, EXTRAS, REFRI, SABORES_MEDIA, SEM_ID, null]) {
      expect(resolverOpcoes(g, products)).toEqual(resolverOpcoesDoSistema(g, products));
    }
  });

  it("o preço das escolhas sai igual ao do sistema em soma, mais cara e média", () => {
    const casos = [
      [],
      [{ produtoId: 2, qtd: 1, preco: 40, grupoId: "a", regra: "maior" }, { produtoId: 3, qtd: 1, preco: 60, grupoId: "a", regra: "maior" }],
      [{ produtoId: 2, qtd: 2, preco: 40, grupoId: "m", regra: "media" }, { produtoId: 3, qtd: 1, preco: 60, grupoId: "m", regra: "media" }],
      [{ produtoId: 4, qtd: 2, preco: 4, grupoId: "e", regra: "soma" }, { produtoId: 5, qtd: 1, preco: 3, grupoId: "e", regra: "soma" }],
      [{ produtoId: 4, preco: 4 }, { produtoId: null, preco: 99 }, { produtoId: 5, qtd: "x", preco: "3", regra: "estranha" }],
    ];
    for (const escolhas of casos) {
      expect(precoDasEscolhas(escolhas)).toBe(precoDasEscolhasDoSistema(escolhas));
    }
  });

  it("as escolhas conferidas montam o item com o mesmo preço e a mesma forma do computador", () => {
    const r = conferirEscolhas({
      nomeProduto: "Pizza grande",
      grupos: gruposDoProduto(gruposPorProduto, 1),
      products,
      escolhas: [
        { grupoId: "g-sab", produtoId: 2, qtd: 1 },
        { grupoId: "g-sab", produtoId: 3, qtd: 1 },
        { grupoId: "g-ext", produtoId: 4, qtd: 2 },
      ],
    });
    expect(r.ok).toBe(true);
    const doComputador = montarItemProdutoEscolhas(products[0], r.escolhas);
    expect(10 + precoDasEscolhas(r.escolhas)).toBe(doComputador.price);
    expect(doComputador.price).toBe(78); // 10 + a mais cara (60) + 2 bacon (8)
    expect(r.escolhas).toEqual(doComputador.combo.escolhas);
  });

  it("a média que não fecha em centavos dá o mesmo número nos dois lados", () => {
    const r = conferirEscolhas({
      nomeProduto: "Pizza média",
      grupos: gruposDoProduto(gruposPorProduto, 11),
      products,
      escolhas: [{ grupoId: "g-med", produtoId: 2, qtd: 2 }, { grupoId: "g-med", produtoId: 3, qtd: 1 }],
    });
    expect(r.ok).toBe(true);
    expect(precoComEscolhas(0, r.escolhas)).toBe(montarItemProdutoEscolhas(products[10], r.escolhas).price);
    expect(precoComEscolhas(0, r.escolhas)).toBe(46.67); // (40 + 40 + 60) / 3, em centavos
  });

  // C44 e TD034: o preço do item com regra média é arredondado ao centavo no
  // mesmo lugar no computador, no celular e na Ponte. Antes a Ponte
  // arredondava o item e o computador só o total: três pizzas de três sabores
  // (40, 60, 55) davam R$ 155,01 pela Ponte e R$ 155,00 no caixa.
  it("o preço do item com escolhas sai igual ao do sistema, em centavos", () => {
    const g = (produtoId, preco, regra, qtd = 1, grupoId = "s") => ({ produtoId, preco, qtd, grupoId, regra });
    const casos = [
      [0, [g(2, 40, "media"), g(3, 60, "media"), g(12, 55, "media")]],
      [0, [g(2, 10.02, "media"), g(3, 10.03, "media")]],
      [0.1, [g(2, 40, "media"), g(3, 60, "media"), g(12, 55, "media"), g(4, 0.2, "soma", 1, "b")]],
      [5, [g(2, 40, "maior"), g(3, 60, "maior"), g(4, 4.5, "soma", 2, "e")]],
      [10, []],
      [7.5, [{ produtoId: 4, preco: 4 }, { produtoId: null, preco: 99 }, { produtoId: 5, qtd: "x", preco: "3", regra: "estranha" }]],
    ];
    for (const [base, escolhas] of casos) {
      expect(precoComEscolhas(base, escolhas)).toBe(precoComEscolhasDoSistema(base, escolhas));
      expect(precoComEscolhas(base, escolhas)).toBe(montarItemProdutoEscolhas({ id: 1, name: "Pizza", price: base }, escolhas).price);
    }
    expect(precoComEscolhas(0, casos[0][1])).toBe(51.67);
    expect(precoComEscolhas(0, casos[1][1])).toBe(10.03);
  });

  it("três sabores pela média (40, 60, 55), três pizzas: a Ponte, o sistema e a nota fecham no mesmo total", () => {
    const escolhas = [
      { grupoId: "g-med", produtoId: 2, qtd: 1 }, { grupoId: "g-med", produtoId: 3, qtd: 1 }, { grupoId: "g-med", produtoId: 12, qtd: 1 },
    ];
    const r = validarPedido(
      { comanda: "12", items: [{ id: 11, name: "Pizza média", price: 0, qty: 3, escolhas }] },
      { catalogo: products, grupos: gruposPorProduto },
    );
    expect(r.ok).toBe(true);
    const daPonte = r.pedido.items[0];
    const doSistema = { ...montarItemProdutoEscolhas(products[10], daPonte.combo.escolhas), qty: 3 };
    expect(daPonte.price).toBe(51.67);
    expect(daPonte.price).toBe(doSistema.price);
    expect(r.pedido.total).toBe(155.01);
    expect(montarVendaFiscal({ items: [doSistema] }).itens[0].vProd).toBe(r.pedido.total);
  });

  it("o grupo sem id usa o mesmo apelido do seletor do sistema (g e a posição)", () => {
    const r = conferirEscolhas({ nomeProduto: "Bife", grupos: [SEM_ID], products, escolhas: [{ grupoId: "g0", produtoId: 4, qtd: 1 }] });
    expect(r.ok).toBe(true);
    expect(r.escolhas).toEqual([{ produtoId: 4, nome: "Bacon", qtd: 1, preco: 1, grupoId: "g0", regra: "soma" }]);
  });
});

describe("conferirEscolhas, o que o celular manda é conferido pelo cardápio do caixa", () => {
  const grupos = gruposDoProduto(gruposPorProduto, 6);
  const conferir = (escolhas) => conferirEscolhas({ nomeProduto: "Refrigerante", grupos, products, escolhas });

  it("o preço e o nome da escolha vêm do cardápio, não do celular", () => {
    const r = conferir([{ grupoId: "g-ref", produtoId: 7, qtd: 1, preco: 0, nome: "Coca de graça" }]);
    expect(r).toEqual({ ok: true, escolhas: [{ produtoId: 7, nome: "Coca", qtd: 1, preco: 2, grupoId: "g-ref", regra: "soma" }] });
  });

  it("sem a escolha obrigatória, recusa dizendo o que falta", () => {
    expect(conferir([])).toEqual({ ok: false, erro: 'Falta escolher "Qual refrigerante" em "Refrigerante".' });
    expect(conferir(undefined).ok).toBe(false);
  });

  it("escolha que o grupo não oferece é recusada", () => {
    expect(conferir([{ grupoId: "g-ref", produtoId: 9, qtd: 1 }]).ok).toBe(false);
    expect(conferir([{ grupoId: "outro", produtoId: 7, qtd: 1 }]).ok).toBe(false);
    // Opção desligada ("acabou hoje") também não passa.
    const extras = gruposDoProduto(gruposPorProduto, 1);
    const r = conferirEscolhas({ nomeProduto: "Pizza grande", grupos: extras, products, escolhas: [
      { grupoId: "g-sab", produtoId: 2, qtd: 2 }, { grupoId: "g-ext", produtoId: 9, qtd: 1 },
    ] });
    expect(r).toEqual({ ok: false, erro: 'As escolhas de "Pizza grande" mudaram no caixa. Atualize a lista e tente de novo.' });
  });

  it("mais escolhas do que o grupo aceita é recusado", () => {
    const r = conferir([{ grupoId: "g-ref", produtoId: 7, qtd: 1 }, { grupoId: "g-ref", produtoId: 8, qtd: 1 }]);
    expect(r).toEqual({ ok: false, erro: 'Escolhas demais em "Qual refrigerante" de "Refrigerante".' });
  });

  it("quantidade que não é um número inteiro positivo é recusada", () => {
    for (const qtd of [0, -1, 1.5, "2", null]) {
      expect(conferir([{ grupoId: "g-ref", produtoId: 7, qtd }]).ok).toBe(false);
    }
  });

  it("a mesma opção mandada duas vezes soma as unidades", () => {
    const r = conferirEscolhas({
      nomeProduto: "Pizza grande", grupos: gruposDoProduto(gruposPorProduto, 1), products,
      escolhas: [
        { grupoId: "g-sab", produtoId: 2, qtd: 1 }, { grupoId: "g-sab", produtoId: 2, qtd: 1 },
        { grupoId: "g-ext", produtoId: 5, qtd: 1 }, { grupoId: "g-ext", produtoId: 5, qtd: 2 },
      ],
    });
    expect(r.ok).toBe(true);
    expect(r.escolhas.map((e) => [e.produtoId, e.qtd])).toEqual([[2, 2], [5, 3]]);
  });

  it("lista de escolhas sem tamanho de pedido de verdade é recusada", () => {
    const muitas = Array.from({ length: 101 }, () => ({ grupoId: "g-ext", produtoId: 4, qtd: 1 }));
    expect(conferirEscolhas({ nomeProduto: "Pizza grande", grupos: gruposDoProduto(gruposPorProduto, 1), products, escolhas: muitas }).ok).toBe(false);
  });

  it("gruposDoProduto acha pelo id em texto ou número, e produto sem grupo é lista vazia", () => {
    expect(gruposDoProduto(gruposPorProduto, 6)).toEqual([REFRI]);
    expect(gruposDoProduto(gruposPorProduto, "6")).toEqual([REFRI]);
    expect(gruposDoProduto(gruposPorProduto, 9)).toEqual([]);
    expect(gruposDoProduto({ 9: "lixo" }, 9)).toEqual([]);
    expect(gruposDoProduto(null, 6)).toEqual([]);
  });
});
