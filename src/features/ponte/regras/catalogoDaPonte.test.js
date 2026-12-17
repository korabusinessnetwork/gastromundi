import { describe, it, expect } from "vitest";
import { produtosParaPonte, gruposParaPonte } from "./catalogoDaPonte";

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
