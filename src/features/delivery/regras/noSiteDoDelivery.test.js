import { describe, it, expect } from "vitest";
import {
  idsDaVitrine,
  motivoProdutoForaDoSite,
  motivoComboForaDoSite,
  situacaoNoSite,
  contarNoSite,
} from "./noSiteDoDelivery";

// Rodada 291 (QA de 24/12/2026, g9): o painel do delivery dizia "Está no
// cardápio online" para combo com subproduto desativado e para produto
// desabilitado no PDV, e o cabeçalho contava todas as linhas de
// produto_delivery. A verdade é a vitrine (cardapio_publico); estas regras
// explicam o porquê, com as mesmas condições do banco.

const produto = (over = {}) => ({ id: 1, name: "Suco de Laranja", price: 9, category: "Bebidas", active: true, ...over });
const linha = (over = {}) => ({ id: "l1", produto_id: 1, disponivel: true, ...over });
const combo = (over = {}) => ({
  id: "c1", nome: "Combo Salada", preco_total: 45, ativo: true, disponivel_delivery: true,
  item_principal_id: 1, combo_produtos: [{ produto_id: 2 }],
  combo_subprodutos: [{ subproduto_id: "s1", subprodutos: { id: "s1", nome: "Molho QA Verif", ativo: true } }],
  ...over,
});
const PRODUTOS = new Map([
  ["1", produto()],
  ["2", produto({ id: 2, name: "Salada Verde", price: 20, category: "Pratos" })],
]);
const LINHAS = new Map([["1", linha()], ["2", linha({ id: "l2", produto_id: 2 })]]);

describe("idsDaVitrine", () => {
  it("lê os ids de produto e de combo que o cardapio_publico devolve", () => {
    const v = idsDaVitrine({ produtos: [{ produto_id: 1 }, { produto_id: 7 }], combos: [{ combo_id: "c1" }] });
    expect([...v.produtos]).toEqual(["1", "7"]);
    expect([...v.combos]).toEqual(["c1"]);
  });

  it("vitrine sem configuração (NULL) é vitrine vazia", () => {
    const v = idsDaVitrine(null);
    expect(v.produtos.size).toBe(0);
    expect(v.combos.size).toBe(0);
  });
});

describe("motivoProdutoForaDoSite", () => {
  it("produto no ar não tem motivo", () => {
    expect(motivoProdutoForaDoSite({ ...linha(), produto: produto() })).toBeNull();
  });

  it("desabilitado no PDV", () => {
    expect(motivoProdutoForaDoSite({ ...linha(), produto: produto({ active: false }) }))
      .toBe("Desabilitado no PDV, fora do cardápio online.");
  });

  it("acabou na cozinha", () => {
    expect(motivoProdutoForaDoSite({ ...linha(), produto: produto({ acabou: { acabou_por: "Bea" } }) }))
      .toBe("Acabou na cozinha, fora do cardápio online até voltar.");
  });

  it("removido do PDV, sem preço e de uso interno", () => {
    expect(motivoProdutoForaDoSite({ ...linha(), produto: null })).toBe("Removido do PDV, fora do cardápio online.");
    expect(motivoProdutoForaDoSite({ ...linha(), produto: produto({ price: 0 }) })).toBe("Sem preço no cadastro, não aparece no site.");
    expect(motivoProdutoForaDoSite({ ...linha(), produto: produto({ category: "Insumo" }) }))
      .toBe("Categoria de uso interno, não aparece no site.");
  });
});

describe("motivoComboForaDoSite", () => {
  it("combo no ar não tem motivo", () => {
    expect(motivoComboForaDoSite(combo(), PRODUTOS, LINHAS)).toBeNull();
  });

  it("subproduto desativado diz qual", () => {
    const c = combo({ combo_subprodutos: [{ subproduto_id: "s1", subprodutos: { id: "s1", nome: "Molho QA Verif", ativo: false } }] });
    expect(motivoComboForaDoSite(c, PRODUTOS, LINHAS)).toBe("Fora do site: Molho QA Verif está desativado.");
  });

  it("subproduto excluído", () => {
    const c = combo({ combo_subprodutos: [{ subproduto_id: "s9", subprodutos: null }] });
    expect(motivoComboForaDoSite(c, PRODUTOS, LINHAS)).toBe("Fora do site: um subproduto do combo foi excluído.");
  });

  it("produto do combo desativado no PDV, fora do delivery ou que acabou", () => {
    const desativado = new Map(PRODUTOS).set("2", produto({ id: 2, name: "Salada Verde", active: false }));
    expect(motivoComboForaDoSite(combo(), desativado, LINHAS)).toBe("Fora do site: Salada Verde está desabilitado no PDV.");

    const foraDoDelivery = new Map(LINHAS).set("1", linha({ disponivel: false }));
    expect(motivoComboForaDoSite(combo(), PRODUTOS, foraDoDelivery)).toBe("Fora do site: Suco de Laranja está fora do cardápio online.");

    const acabou = new Map(PRODUTOS).set("1", produto({ acabou: { acabou_por: "Bea" } }));
    expect(motivoComboForaDoSite(combo(), acabou, LINHAS)).toBe("Fora do site: Suco de Laranja acabou na cozinha.");
  });

  it("produto do combo sem linha no delivery não tira o combo (o banco só olha a linha que existe)", () => {
    expect(motivoComboForaDoSite(combo(), PRODUTOS, new Map([["1", linha()]]))).toBeNull();
  });

  it("produto do combo removido do PDV", () => {
    expect(motivoComboForaDoSite(combo({ combo_produtos: [{ produto_id: 99 }] }), PRODUTOS, LINHAS))
      .toBe("Fora do site: um produto do combo foi removido do PDV.");
  });

  it("sem preço continua com o aviso de sempre", () => {
    expect(motivoComboForaDoSite(combo({ preco_total: 0 }), PRODUTOS, LINHAS)).toBe("Sem preço no cadastro, não aparece no site.");
  });
});

describe("situacaoNoSite", () => {
  const vitrine = { produtos: new Set(["1"]), combos: new Set(["c1"]) };

  it("chave desligada: fora do site, sem aviso a mais (a chave já diz)", () => {
    expect(situacaoNoSite({ chave: false, motivo: null, vitrine, tipo: "combos", id: "c1" })).toEqual({ noSite: false, aviso: null });
  });

  it("chave ligada e na vitrine: no site", () => {
    expect(situacaoNoSite({ chave: true, motivo: null, vitrine, tipo: "combos", id: "c1" })).toEqual({ noSite: true, aviso: null });
  });

  it("a vitrine manda: chave ligada e fora dela é fora do site, com o motivo", () => {
    expect(situacaoNoSite({ chave: true, motivo: "Fora do site: X está desativado.", vitrine, tipo: "combos", id: "c2" }))
      .toEqual({ noSite: false, aviso: "Fora do site: X está desativado." });
  });

  it("fora da vitrine sem motivo conhecido: aviso genérico, nunca 'no ar'", () => {
    const r = situacaoNoSite({ chave: true, motivo: null, vitrine, tipo: "produtos", id: "5" });
    expect(r.noSite).toBe(false);
    expect(r.aviso).toBe("Fora do site agora. Confira o cadastro e o que acabou na cozinha.");
  });

  it("na vitrine, o motivo calculado aqui não desmente o banco", () => {
    expect(situacaoNoSite({ chave: true, motivo: "Fora do site: Y está desativado.", vitrine, tipo: "combos", id: "c1" }))
      .toEqual({ noSite: true, aviso: null });
  });

  it("sem a vitrine (falha ao ler), decide pelo motivo", () => {
    expect(situacaoNoSite({ chave: true, motivo: "Desabilitado no PDV, fora do cardápio online.", vitrine: null, tipo: "produtos", id: "1" }))
      .toEqual({ noSite: false, aviso: "Desabilitado no PDV, fora do cardápio online." });
    expect(situacaoNoSite({ chave: true, motivo: null, vitrine: null, tipo: "produtos", id: "1" })).toEqual({ noSite: true, aviso: null });
  });
});

describe("contarNoSite", () => {
  it("com a vitrine, conta o que ela mostra: produtos e combos", () => {
    expect(contarNoSite({ vitrine: { produtos: new Set(["1", "2", "3"]), combos: new Set(["c1"]) }, itens: [] })).toBe(4);
  });

  it("sem a vitrine, conta os produtos com a chave ligada e sem motivo", () => {
    const itens = [
      { ...linha(), produto: produto() },
      { ...linha({ id: "l2", produto_id: 2 }), produto: produto({ id: 2, active: false }) },
      { ...linha({ id: "l3", produto_id: 3, disponivel: false }), produto: produto({ id: 3 }) },
    ];
    expect(contarNoSite({ vitrine: null, itens })).toBe(1);
  });
});
