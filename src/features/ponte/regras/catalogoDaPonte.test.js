import { describe, it, expect } from "vitest";
import { produtosParaPonte, gruposParaPonte } from "./catalogoDaPonte";
import { validarPedido } from "../../../../ponte/lib/pedidos.js";
import { resolverOpcoes } from "../../../../ponte/lib/escolhas.js";

// TD034, item 2. O caixa mandava para a Ponte o produto com todas as colunas e
// o grupo de escolha com todos os campos, contra o teto de 1 MB do corpo na
// Ponte (ponte/lib/corpo.js). Num cardápio grande a Ponte recusava o envio e a
// lista de comandas do Wi-Fi parava de atualizar, sem aviso. Agora vai só o
// que ponte/palm.html e ponte/lib/*.js leem.

const linhaDoBanco = (id) => ({
  id,
  name: `Pizza ${id}`,
  price: 49.9,
  category: "Pizzas",
  emoji: null,
  active: true,
  unidades_compra: [{ nome: "Caixa com 12", fator: 12, codigo_barras: "7891234567890" }],
  unidade_estoque: "un",
  unidade_consumo: null,
  fator_consumo_estoque: 1,
  produzivel: false,
  validade_dias: 3,
  proxima_validade: "2026-12-20",
  codigo_barras: "7890000000000",
  tenant_id: "5f0c7a2e-8b1d-4c3e-9a6f-2d4b8e1c7a90",
});

describe("produtosParaPonte", () => {
  it("o produto vai só com o que a página e a Ponte usam", () => {
    expect(produtosParaPonte([linhaDoBanco(7)])).toEqual([
      { id: 7, name: "Pizza 7", price: 49.9, category: "Pizzas", active: true, produzivel: false },
    ]);
  });

  it("campo que o produto não tem não vira campo vazio", () => {
    const [p] = produtosParaPonte([{ id: 8, name: "Suco", price: 9.5 }]);
    expect(Object.keys(p)).toEqual(["id", "name", "price"]);
  });

  it("o pausado vai junto: pode ser opção de um grupo, e a Ponte precisa saber que está pausado", () => {
    expect(produtosParaPonte([{ ...linhaDoBanco(9), active: false }])[0].active).toBe(false);
  });

  it("lista que não é lista vira lista vazia, e entrada vazia fica de fora", () => {
    expect(produtosParaPonte(null)).toEqual([]);
    expect(produtosParaPonte([null, linhaDoBanco(1)]).map((p) => p.id)).toEqual([1]);
  });

  it("num cardápio grande o catálogo enxuto cabe no teto de 1 MB da Ponte", () => {
    const cardapio = Array.from({ length: 4000 }, (_, i) => linhaDoBanco(i + 1));
    const bytes = (v) => Buffer.byteLength(JSON.stringify(v));
    expect(bytes({ products: cardapio })).toBeGreaterThan(1024 * 1024);
    expect(bytes({ products: produtosParaPonte(cardapio) })).toBeLessThan(512 * 1024);
  });
});

describe("gruposParaPonte", () => {
  const grupo = {
    id: "g1", nome: "Sabores", minimo: 1, maximo: 2, origem: "lista", categoria: null, regraPreco: "maior", ordem: 3,
    itens: [{ id: "i1", produtoId: 7, preco: 0, ativo: true }, { id: "i2", produtoId: 8, preco: 4.5, ativo: false }],
  };

  it("o grupo vai sem a ordem e sem o id das opções, que a página e a Ponte não leem", () => {
    expect(gruposParaPonte({ 7: [grupo] })).toEqual({
      7: [{
        id: "g1", nome: "Sabores", minimo: 1, maximo: 2, origem: "lista", categoria: null, regraPreco: "maior",
        itens: [{ produtoId: 7, preco: 0, ativo: true }, { produtoId: 8, preco: 4.5, ativo: false }],
      }],
    });
  });

  it("grupo de categoria vai com a categoria e a lista de opções vazia", () => {
    const cat = { id: "g2", nome: "Sabores", minimo: 2, maximo: 2, origem: "categoria", categoria: "Sabores", regraPreco: "media", ordem: 0, itens: [] };
    expect(gruposParaPonte({ 1: [cat] })[1][0]).toEqual({
      id: "g2", nome: "Sabores", minimo: 2, maximo: 2, origem: "categoria", categoria: "Sabores", regraPreco: "media", itens: [],
    });
  });

  it("mapa vazio ou estranho vira mapa vazio, e entrada que não é grupo fica de fora", () => {
    expect(gruposParaPonte(null)).toEqual({});
    expect(gruposParaPonte({ 1: "lixo", 2: [null, grupo] })).toEqual({ 1: [], 2: [expect.objectContaining({ id: "g1" })] });
  });
});

// Ajuste 1 da rodada 231: a página do Wi-Fi do caixa é o celular do garçom
// quando falta internet. O catálogo ia sem o aviso da cozinha, e ela vendia o
// prato que o caixa mostrava travado. Conferido com a Ponte de verdade.
describe("prato que a cozinha avisou que acabou, na página do Wi-Fi do caixa", () => {
  const aviso = { id: "a1", acabou_por: "Bea", acabou_em: "2026-12-22T22:00:00Z", volta_em: null };
  const produto = (id, name, category, acabou) => ({ ...linhaDoBanco(id), name, category, price: 12, ...(acabou ? { acabou: aviso } : {}) });
  const PIZZA = produto(1, "Pizza grande", "Pizzas");
  const daLista = { id: "g1", nome: "Sabor", minimo: 1, maximo: 1, origem: "lista", categoria: null, regraPreco: "maior", ordem: 0, itens: [{ id: "i1", produtoId: 2, preco: 0, ativo: true }, { id: "i2", produtoId: 3, preco: 0, ativo: true }] };
  const daCategoria = { ...daLista, id: "g2", origem: "categoria", categoria: "Sabores", itens: [] };
  const lancar = (products, grupos, items) =>
    validarPedido({ comanda: "5", items }, { catalogo: produtosParaPonte(products), grupos: gruposParaPonte(grupos) });

  it("a Ponte não vende o prato, e volta a vender depois do Voltou", () => {
    const pedido = [{ id: 7, name: "Batata frita", price: 12, qty: 1 }];
    const fora = lancar([PIZZA, produto(7, "Batata frita", "Porções", true)], {}, pedido);
    expect(fora).toEqual({ ok: false, erro: "O item \"Batata frita\" não está no cardápio. Atualize a lista e tente de novo." });
    expect(lancar([PIZZA, produto(7, "Batata frita", "Porções")], {}, pedido).ok).toBe(true);
  });

  it.each([["de lista", daLista], ["de categoria", daCategoria]])("a opção que acabou some do grupo %s, e as outras ficam", (_tipo, grupo) => {
    const products = [PIZZA, produto(2, "Calabresa", "Sabores", true), produto(3, "Portuguesa", "Sabores")];
    const [enviado] = gruposParaPonte({ 1: [grupo] })[1];
    expect(resolverOpcoes(enviado, produtosParaPonte(products)).map((o) => o.nome)).toEqual(["Portuguesa"]);
    const com = (produtoId) => [{ id: 1, name: "Pizza grande", price: 0, qty: 1, escolhas: [{ grupoId: grupo.id, produtoId, qtd: 1 }] }];
    expect(lancar(products, { 1: [grupo] }, com(2)).ok).toBe(false);
    expect(lancar(products, { 1: [grupo] }, com(3)).ok).toBe(true);
  });
});
