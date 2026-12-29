import { describe, it, expect } from "vitest";
import {
  avisoDoCardapioMudado, comoDoAparelho, conferirPedido, fraseDaMudanca, fraseNaLinha,
  itemTravado, resumoDasMudancas, semMarcasDaTela, textoDoQueSaiuDoPedido,
} from "./pedidoConferido";

/** Rodada 315 (TD102): o pedido que voltou do aparelho, item a item, e o que a tela diz. */

const SUCO = { id: 1, name: "Suco", price: 12, category: "Bebidas", active: true };
const PAO = { id: 2, name: "Pão", price: 8, category: "Padaria", active: false };
const CALABRESA = { id: 21, name: "Calabresa", price: 0, category: "Sabor", active: false };
const PIZZA = { id: 3, name: "Pizza", price: 40, category: "Pizzas", active: true };
const SABOR = { id: "g", nome: "Sabor", minimo: 1, maximo: 1, origem: "categoria", categoria: "Sabor", regraPreco: "soma", itens: [] };
const CATALOGO = { products: [SUCO, PAO, CALABRESA, PIZZA], combos: [], gruposPorProduto: { 3: [SABOR] } };

const suco = comoDoAparelho({ id: 1, name: "Suco", price: 10, qty: 2 });
const pao = comoDoAparelho({ id: 2, name: "Pão", price: 8, qty: 1 });
const pizza = comoDoAparelho({
  id: 3, name: "Pizza", price: 40, qty: 1, combo: { escolhas: [{ produtoId: 21, nome: "Calabresa", qtd: 1, preco: 0, grupoId: "g", regra: "soma" }] },
});

describe("conferirPedido", () => {
  it("o preço de agora entra no pedido, e a mudança diz o item, o valor de antes e o de agora", () => {
    const r = conferirPedido([suco], CATALOGO);
    expect(r.itens).toEqual([{ ...suco, price: 12 }]);
    expect(r.mudancas).toEqual([expect.objectContaining({ indice: 0, situacao: "mudou", nome: "Suco", de: 10, para: 12, trava: false })]);
  });

  it("o que saiu da venda fica no pedido, marcado, e trava", () => {
    const r = conferirPedido([suco, pao, pizza], CATALOGO);
    expect(r.itens.map((i) => i.name)).toEqual(["Suco", "Pão", "Pizza"]);
    expect(r.mudancas.map((m) => [m.indice, m.situacao, m.trava])).toEqual([[0, "mudou", false], [1, "fora", true], [2, "remontar", true]]);
  });

  it("só confere o que voltou do aparelho: o item posto agora na tela segue como sempre", () => {
    const daTela = { id: 2, name: "Pão", price: 8, qty: 1 };
    const itens = [daTela];
    expect(conferirPedido(itens, CATALOGO)).toEqual({ itens: [daTela], mudancas: [] });
    expect(itemTravado(daTela, CATALOGO)).toBe(false);
    expect(itemTravado(pao, CATALOGO)).toBe(true);
    expect(itemTravado(suco, CATALOGO)).toBe(false);
  });

  it("sem catálogo confiável não confere nada, e nada do pedido se perde", () => {
    const itens = [suco, pao];
    const r = conferirPedido(itens, null);
    expect(r.itens).toBe(itens);
    expect(r.mudancas).toEqual([]);
    expect(itemTravado(pao, null)).toBe(false);
  });

  it("entrada estranha não lança", () => {
    expect(conferirPedido(undefined, CATALOGO)).toEqual({ itens: [], mudancas: [] });
    expect(conferirPedido(null, null)).toEqual({ itens: [], mudancas: [] });
  });

  it("as marcas da tela não vão para a comanda", () => {
    expect(semMarcasDaTela({ ...suco, _key: 1.5, levadoAoCaixa: true })).toEqual({ id: 1, name: "Suco", price: 10, qty: 2 });
  });
});

describe("o que a tela diz", () => {
  const { mudancas } = conferirPedido([suco, pao, pizza], CATALOGO);

  it("cada mudança pelo nome, com o que aconteceu", () => {
    expect(mudancas.map(fraseDaMudanca)).toEqual([
      "Suco mudou de preço: era R$ 10,00, agora é R$ 12,00.",
      "Pão não está mais à venda.",
      "Pizza (Calabresa): Calabresa não está mais à venda. Monte de novo com outra escolha.",
    ]);
  });

  it("na linha do item, sem repetir o nome dele", () => {
    expect(mudancas.map(fraseNaLinha)).toEqual([
      "Mudou de preço, era R$ 10,00.",
      "Pão não está mais à venda.",
      "Calabresa não está mais à venda. Monte de novo com outra escolha.",
    ]);
  });

  it("as escolhas que mudaram no cardápio pedem para montar de novo", () => {
    const [m] = conferirPedido([pizza], { ...CATALOGO, gruposPorProduto: {} }).mudancas;
    expect(fraseDaMudanca(m)).toBe("As escolhas de Pizza mudaram no cardápio. Monte de novo.");
  });

  it("o resumo diz o que fazer com o que trava, e que o total já é o de agora", () => {
    expect(resumoDasMudancas([])).toBeNull();
    expect(resumoDasMudancas(mudancas)).toBe("Para lançar, tire do pedido os 2 itens que não podem ir. 1 item mudou de preço, e o total já é o de agora.");
    expect(resumoDasMudancas([mudancas[1]])).toBe("Para lançar, tire do pedido o item que não pode ir.");
    expect(resumoDasMudancas([mudancas[0], mudancas[0]])).toBe("2 itens mudaram de preço, e o total já é o de agora.");
  });

  it("a linha da tela principal aponta o carrinho, e a espera pela comanda dela", () => {
    const espera = (comanda, m = mudancas) => ({ comanda, mudancas: m });
    expect(avisoDoCardapioMudado([], [espera("7", [])])).toBeNull();
    expect(avisoDoCardapioMudado(mudancas, [])).toBe("O cardápio mudou: confira o carrinho antes de lançar.");
    expect(avisoDoCardapioMudado([], [espera("7"), espera("9", [])])).toBe("O cardápio mudou: confira a Comanda 7 antes de enviar.");
    expect(avisoDoCardapioMudado([], [espera("7"), espera("Balcão")])).toBe("O cardápio mudou: confira a Comanda 7 e a comanda Balcão antes de enviar.");
    expect(avisoDoCardapioMudado([], [espera("7"), espera("8"), espera("9")])).toBe("O cardápio mudou: confira a Comanda 7, a Comanda 8 e a Comanda 9 antes de enviar.");
    expect(avisoDoCardapioMudado(mudancas, [espera("7")])).toBe("O cardápio mudou: confira o carrinho antes de lançar, e a Comanda 7 antes de enviar.");
  });

  it("ao tirar, diz o que saiu, e de onde quando é da espera", () => {
    expect(textoDoQueSaiuDoPedido([mudancas[1]])).toBe("Pão saiu do pedido.");
    expect(textoDoQueSaiuDoPedido([mudancas[1], mudancas[2]])).toBe("Pão e Pizza (Calabresa) saíram do pedido.");
    expect(textoDoQueSaiuDoPedido([mudancas[1]], { vazio: true })).toBe("Pão saiu do pedido, e não sobrou nada nele.");
    expect(textoDoQueSaiuDoPedido([mudancas[1]], { comanda: "7" })).toBe("Pão saiu do pedido da Comanda 7.");
    expect(textoDoQueSaiuDoPedido([mudancas[1]], { comanda: "Balcão", vazio: true })).toBe("Pão saiu do pedido da comanda Balcão, e não sobrou nada nele.");
  });
});
