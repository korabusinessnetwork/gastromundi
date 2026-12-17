// Testes da fila de pedidos da Ponte KORA (Leva 13).
import { describe, it, expect } from "vitest";
import {
  validarPedido,
  adicionarPedido,
  pedidosPendentes,
  confirmarPedidos,
  podarConfirmados,
  RETENCAO_CONFIRMADO_MS,
  MAX_ITENS,
  pedidoMaisAntigoEm,
} from "./pedidos.js";
import { catalogoParaEditor } from "./catalogoImpressao.js";
import { resolverOpcoes } from "./escolhas.js";
import { produtosParaPonte, gruposParaPonte } from "../../src/features/ponte/regras/catalogoDaPonte.js";

const itemValido = (extra = {}) => ({ name: "X-Salada", qty: 2, price: 18.5, ...extra });

const corpoValido = (extra = {}) => ({
  id: "palm-abc12345",
  comanda: "12",
  mesa: "5",
  garcom: "Ana",
  items: [itemValido()],
  ...extra,
});

describe("validarPedido", () => {
  it("aceita pedido válido e normaliza os campos", () => {
    const r = validarPedido(corpoValido({ note: "sem cebola" }));
    expect(r.ok).toBe(true);
    expect(r.pedido.comanda).toBe("12");
    expect(r.pedido.mesa).toBe("5");
    expect(r.pedido.garcom).toBe("Ana");
    expect(r.pedido.note).toBe("sem cebola");
    expect(r.pedido.items).toHaveLength(1);
    expect(r.pedido.items[0]).toMatchObject({ name: "X-Salada", qty: 2, price: 18.5, produzivel: true });
  });

  it("rejeita corpo que não é objeto", () => {
    expect(validarPedido(null).ok).toBe(false);
    expect(validarPedido([]).ok).toBe(false);
    expect(validarPedido("oi").ok).toBe(false);
  });

  it("exige comanda", () => {
    const r = validarPedido(corpoValido({ comanda: "  " }));
    expect(r.ok).toBe(false);
    expect(r.erro).toMatch(/comanda/i);
  });

  it("exige ao menos um item", () => {
    expect(validarPedido(corpoValido({ items: [] })).ok).toBe(false);
    expect(validarPedido(corpoValido({ items: undefined })).ok).toBe(false);
  });

  it("limita a quantidade de itens", () => {
    const items = Array.from({ length: MAX_ITENS + 1 }, () => itemValido());
    const r = validarPedido(corpoValido({ items }));
    expect(r.ok).toBe(false);
    expect(r.erro).toContain(String(MAX_ITENS));
  });

  it("rejeita item sem nome", () => {
    const r = validarPedido(corpoValido({ items: [itemValido({ name: "  " })] }));
    expect(r.ok).toBe(false);
  });

  it("rejeita quantidade fora dos limites", () => {
    expect(validarPedido(corpoValido({ items: [itemValido({ qty: 0 })] })).ok).toBe(false);
    expect(validarPedido(corpoValido({ items: [itemValido({ qty: -1 })] })).ok).toBe(false);
    expect(validarPedido(corpoValido({ items: [itemValido({ qty: 1000 })] })).ok).toBe(false);
    expect(validarPedido(corpoValido({ items: [itemValido({ qty: "abc" })] })).ok).toBe(false);
  });

  it("rejeita preço inválido", () => {
    expect(validarPedido(corpoValido({ items: [itemValido({ price: -1 })] })).ok).toBe(false);
    expect(validarPedido(corpoValido({ items: [itemValido({ price: Infinity })] })).ok).toBe(false);
    expect(validarPedido(corpoValido({ items: [itemValido({ price: "x" })] })).ok).toBe(false);
  });

  it("recalcula o total no servidor — nunca confia no total do cliente", () => {
    const r = validarPedido(corpoValido({
      total: 0.01,
      items: [itemValido({ qty: 3, price: 10 }), itemValido({ name: "Suco", qty: 1, price: 7.9 })],
    }));
    expect(r.ok).toBe(true);
    expect(r.pedido.total).toBe(37.9);
  });

  it("arredonda dinheiro em 2 casas", () => {
    const r = validarPedido(corpoValido({ items: [itemValido({ qty: 3, price: 0.1 })] }));
    expect(r.pedido.items[0].price).toBe(0.1);
    expect(r.pedido.total).toBe(0.3);
  });

  it("arredonda quantidade fracionada para inteiro", () => {
    const r = validarPedido(corpoValido({ items: [itemValido({ qty: 2.4 })] }));
    expect(r.pedido.items[0].qty).toBe(2);
  });

  it("remove < e > dos textos (defesa contra HTML injetado)", () => {
    const r = validarPedido(corpoValido({
      comanda: "<b>7</b>",
      note: "<script>alert(1)</script>",
      items: [itemValido({ name: "<img src=x>Pastel" })],
    }));
    expect(r.ok).toBe(true);
    expect(r.pedido.comanda).toBe("b7/b");
    expect(r.pedido.note).toBe("scriptalert(1)/script");
    expect(r.pedido.items[0].name).toBe("img src=xPastel");
  });

  it("id do cliente: aceita string ≥ 8 chars, corta em 64, senão null", () => {
    expect(validarPedido(corpoValido({ id: "palm-abc12345" })).pedido.id).toBe("palm-abc12345");
    expect(validarPedido(corpoValido({ id: "curto" })).pedido.id).toBe(null);
    expect(validarPedido(corpoValido({ id: 12345678 })).pedido.id).toBe(null);
    expect(validarPedido(corpoValido({ id: "a".repeat(100) })).pedido.id).toHaveLength(64);
  });

  it("preserva produzivel === false (item que não vai para a impressora)", () => {
    const r = validarPedido(corpoValido({ items: [itemValido({ produzivel: false })] }));
    expect(r.pedido.items[0].produzivel).toBe(false);
  });
});

describe("adicionarPedido", () => {
  const pedido = () => validarPedido(corpoValido()).pedido;

  it("acrescenta registro pendente e devolve nova fila (imutável)", () => {
    const fila = [];
    const r = adicionarPedido(fila, pedido(), { agora: "2026-07-17T10:00:00.000Z" });
    expect(r.duplicado).toBe(false);
    expect(r.fila).toHaveLength(1);
    expect(fila).toHaveLength(0);
    expect(r.registro.confirmado).toBe(false);
    expect(r.registro.recebidoEm).toBe("2026-07-17T10:00:00.000Z");
    expect(r.registro.pedido.id).toBe(r.registro.id);
  });

  it("deduplica pelo id — reenvio do Palm não duplica pedido", () => {
    const r1 = adicionarPedido([], pedido());
    const r2 = adicionarPedido(r1.fila, pedido());
    expect(r2.duplicado).toBe(true);
    expect(r2.fila).toHaveLength(1);
    expect(r2.registro.id).toBe(r1.registro.id);
  });

  it("gera id quando o pedido veio sem (gerarId injetável)", () => {
    const semId = { ...pedido(), id: null };
    const r = adicionarPedido([], semId, { gerarId: () => "uuid-gerado" });
    expect(r.registro.id).toBe("uuid-gerado");
    expect(r.registro.pedido.id).toBe("uuid-gerado");
  });
});

describe("pedidosPendentes / confirmarPedidos", () => {
  it("pendentes filtra confirmados; confirmação é idempotente e ignora ids desconhecidos", () => {
    const p = validarPedido(corpoValido()).pedido;
    let { fila } = adicionarPedido([], p);
    const id = fila[0].id;
    expect(pedidosPendentes(fila)).toHaveLength(1);

    const c1 = confirmarPedidos(fila, [id, "inexistente"], { agora: "2026-07-17T11:00:00.000Z" });
    expect(c1.confirmados).toBe(1);
    expect(pedidosPendentes(c1.fila)).toHaveLength(0);
    expect(c1.fila[0].confirmadoEm).toBe("2026-07-17T11:00:00.000Z");

    const c2 = confirmarPedidos(c1.fila, [id]);
    expect(c2.confirmados).toBe(0);
  });

  it("tolera fila/ids não-array", () => {
    expect(pedidosPendentes(null)).toEqual([]);
    expect(confirmarPedidos(null, null).confirmados).toBe(0);
  });
});

describe("podarConfirmados", () => {
  const agoraMs = Date.parse("2026-07-17T12:00:00.000Z");
  const registro = (extra) => ({ id: "r1", recebidoEm: "2026-07-17T00:00:00.000Z", confirmado: false, confirmadoEm: null, pedido: {}, ...extra });

  it("nunca poda pendentes, mesmo antigos", () => {
    const fila = [registro({ recebidoEm: "2020-01-01T00:00:00.000Z" })];
    expect(podarConfirmados(fila, { agoraMs })).toHaveLength(1);
  });

  it("mantém confirmado recente e poda confirmado velho", () => {
    const recente = registro({ id: "a", confirmado: true, confirmadoEm: new Date(agoraMs - 1000).toISOString() });
    const velho = registro({ id: "b", confirmado: true, confirmadoEm: new Date(agoraMs - RETENCAO_CONFIRMADO_MS - 1000).toISOString() });
    const r = podarConfirmados([recente, velho], { agoraMs });
    expect(r.map((x) => x.id)).toEqual(["a"]);
  });

  it("poda confirmado com data ilegível (não deixa lixo acumular)", () => {
    const fila = [registro({ confirmado: true, confirmadoEm: "data-quebrada", recebidoEm: null })];
    expect(podarConfirmados(fila, { agoraMs })).toHaveLength(0);
  });
});

// Rodada 0.5 da revisão (P-03): o preço vinha do celular e o caixa gravava
// como veio. Um pedido com "Picanha" a R$ 0 era aceito.
describe("validarPedido com o cardápio da casa", () => {
  const catalogo = [
    { id: 7, name: "Picanha", price: 89.9, active: true },
    { id: 8, name: "Suco", price: 9.5 },
    { id: 9, name: "Antigo", price: 5, active: false },
  ];
  const pedido = (items) => ({ comanda: "12", items });

  // Integração das rodadas 200 a 204: com o cardápio da casa, a categoria e o
  // "vai para a cozinha" também vêm dele. Um celular pareado não marca um prato
  // para não sair na impressora da cozinha.
  it("categoria e produzível vêm do cardápio, não do celular", () => {
    const cardapio = [{ id: 7, name: "Picanha", price: 89.9, active: true, category: "Grelhados", produzivel: true }];
    const r = validarPedido(pedido([{ id: 7, name: "Picanha", price: 89.9, qty: 1, category: "Bebidas", produzivel: false }]), { catalogo: cardapio });
    expect(r.ok).toBe(true);
    expect(r.pedido.items[0]).toMatchObject({ category: "Grelhados", produzivel: true });
  });

  it("produto que o cardápio marca como fora da cozinha continua fora", () => {
    const cardapio = [{ id: 8, name: "Suco", price: 9.5, category: "Bebidas", produzivel: false }];
    const r = validarPedido(pedido([{ id: 8, name: "Suco", price: 9.5, qty: 1 }]), { catalogo: cardapio });
    expect(r.pedido.items[0].produzivel).toBe(false);
  });

  it("o preço e o nome vêm do cardápio, não do celular", () => {
    const r = validarPedido(pedido([{ id: 7, name: "Picanha barata", price: 0, qty: 2 }]), { catalogo });
    expect(r.ok).toBe(true);
    expect(r.pedido.items[0]).toMatchObject({ id: 7, name: "Picanha", price: 89.9, qty: 2 });
    expect(r.pedido.total).toBe(179.8);
  });

  it("item fora do cardápio é recusado com o nome dele", () => {
    const r = validarPedido(pedido([{ id: 999, name: "Lagosta", price: 1, qty: 1 }]), { catalogo });
    expect(r).toEqual({ ok: false, erro: 'O item "Lagosta" não está no cardápio. Atualize a lista e tente de novo.' });
  });

  it("item sem id também é recusado", () => {
    expect(validarPedido(pedido([{ name: "Água", price: 1, qty: 1 }]), { catalogo }).ok).toBe(false);
  });

  it("produto desligado no cardápio é recusado", () => {
    expect(validarPedido(pedido([{ id: 9, name: "Antigo", price: 5, qty: 1 }]), { catalogo }).ok).toBe(false);
  });

  // TD033: a Ponte recusa o que o sistema não vende (insumo e item de
  // produção), como já recusava o produto pausado. A página nem mostra.
  it("insumo e item de produção são recusados como fora do cardápio", () => {
    const comInterno = [...catalogo, { id: 10, name: "Farinha", price: 0, category: "Insumo" }, { id: 11, name: "Massa", price: 3, category: "produção" }];
    expect(validarPedido(pedido([{ id: 10, name: "Farinha", price: 0, qty: 1 }]), { catalogo: comInterno }))
      .toEqual({ ok: false, erro: 'O item "Farinha" não está no cardápio. Atualize a lista e tente de novo.' });
    expect(validarPedido(pedido([{ id: 11, name: "Massa", price: 3, qty: 1 }]), { catalogo: comInterno }).ok).toBe(false);
    expect(validarPedido(pedido([{ id: 7, name: "Picanha", price: 89.9, qty: 1 }]), { catalogo: comInterno }).ok).toBe(true);
  });

  it("sem cardápio recebido do caixa, não aceita pedido", () => {
    const r = validarPedido(pedido([{ id: 7, name: "Picanha", price: 89.9, qty: 1 }]), { catalogo: null });
    expect(r.ok).toBe(false);
    expect(r.erro).toMatch(/cardápio/);
  });
});

// Rodada 200 (TD031): o produto com escolha (sabor, ponto, tamanho) entrava
// pelo Wi-Fi do caixa sem a escolha e pelo preço base. Agora a escolha vem no
// item, é conferida pelos grupos que o caixa mandou junto com o cardápio, e o
// preço é o base mais as escolhas, pela regra do grupo.
describe("validarPedido com as escolhas do produto", () => {
  const catalogo = [
    { id: 6, name: "Refrigerante", price: 6, category: "Bebidas" },
    { id: 7, name: "Coca", price: 8, category: "Bebidas" },
    { id: 8, name: "Fanta", price: 6, category: "Bebidas" },
    { id: 9, name: "Água", price: 4, category: "Bebidas" },
    { id: 20, name: "Hambúrguer", price: 25, category: "Lanches" },
    { id: 21, name: "Bacon", price: 4, category: "Extras" },
  ];
  const grupos = {
    6: [{ id: "g-ref", nome: "Qual refrigerante", minimo: 1, maximo: 1, origem: "lista", regraPreco: "soma",
      itens: [{ produtoId: 7, preco: 2, ativo: true }, { produtoId: 8, preco: 0, ativo: true }] }],
    20: [{ id: "g-ext", nome: "Adicionais", minimo: 0, maximo: 0, origem: "lista", regraPreco: "soma",
      itens: [{ produtoId: 21, preco: 4, ativo: true }] }],
  };
  const pedido = (items) => ({ comanda: "12", items });

  it("o preço é o base mais a escolha, e a escolha vai no item como no computador", () => {
    const r = validarPedido(pedido([
      { id: 6, name: "Refrigerante", price: 6, qty: 2, escolhas: [{ grupoId: "g-ref", produtoId: 7, qtd: 1, preco: 0 }] },
    ]), { catalogo, grupos });
    expect(r.ok).toBe(true);
    expect(r.pedido.items[0]).toMatchObject({
      id: 6, name: "Refrigerante", qty: 2, price: 8,
      combo: { escolhas: [{ produtoId: 7, nome: "Coca", qtd: 1, preco: 2, grupoId: "g-ref", regra: "soma" }] },
    });
    expect(r.pedido.total).toBe(16);
  });

  it("produto com escolha obrigatória sem a escolha é recusado, dizendo o que falta", () => {
    const r = validarPedido(pedido([{ id: 6, name: "Refrigerante", price: 6, qty: 1 }]), { catalogo, grupos });
    expect(r).toEqual({ ok: false, erro: 'Falta escolher "Qual refrigerante" em "Refrigerante".' });
  });

  it("escolha que o grupo não oferece é recusada", () => {
    const r = validarPedido(pedido([
      { id: 6, name: "Refrigerante", price: 6, qty: 1, escolhas: [{ grupoId: "g-ref", produtoId: 9, qtd: 1 }] },
    ]), { catalogo, grupos });
    expect(r.ok).toBe(false);
  });

  it("grupo opcional sem escolha entra pelo preço base, com a lista de escolhas vazia", () => {
    const r = validarPedido(pedido([{ id: 20, name: "Hambúrguer", price: 25, qty: 1, escolhas: [] }]), { catalogo, grupos });
    expect(r.ok).toBe(true);
    expect(r.pedido.items[0]).toMatchObject({ price: 25, combo: { escolhas: [] } });
  });

  it("produto sem grupo continua como antes, sem escolha no item", () => {
    const r = validarPedido(pedido([{ id: 9, name: "Água", price: 4, qty: 1 }]), { catalogo, grupos });
    expect(r.ok).toBe(true);
    expect(r.pedido.items[0].price).toBe(4);
    expect(r.pedido.items[0]).not.toHaveProperty("combo");
  });

  it("escolha mandada para produto que não tem grupo é recusada (o cardápio mudou)", () => {
    const r = validarPedido(pedido([
      { id: 9, name: "Água", price: 4, qty: 1, escolhas: [{ grupoId: "g-ref", produtoId: 7, qtd: 1 }] },
    ]), { catalogo, grupos });
    expect(r).toEqual({ ok: false, erro: 'As escolhas de "Água" mudaram no caixa. Atualize a lista e tente de novo.' });
  });

  it("cardápio antigo, sem os grupos de escolha, não aceita pedido e manda lançar pelo app", () => {
    for (const semGrupos of [null, undefined, [], "x"]) {
      const r = validarPedido(pedido([{ id: 9, name: "Água", price: 4, qty: 1 }]), { catalogo, grupos: semGrupos });
      expect(r.ok).toBe(false);
      expect(r.erro).toMatch(/pelo app/);
    }
  });
});

// TD034, item 2: o caixa passou a mandar o catálogo enxuto, só com os campos
// que a página e a Ponte leem. Este teste é o que prova que nenhum campo usado
// ficou de fora: com o catálogo completo e com o enxuto, a Ponte confere o
// pedido, monta as opções e o cardápio da janela do Kora Printer igual.
describe("o catálogo enxuto que o caixa manda dá o mesmo resultado que o completo", () => {
  const colunas = { emoji: null, unidades_compra: [{ nome: "Caixa", fator: 12 }], unidade_estoque: "un", unidade_consumo: null,
    fator_consumo_estoque: 1, validade_dias: null, proxima_validade: null, codigo_barras: "789", tenant_id: "t-1" };
  const completo = [
    { id: 6, name: "Refrigerante", price: 6, category: "Bebidas", active: true, produzivel: false, ...colunas },
    { id: 7, name: "Coca", price: 8, category: "Bebidas", active: true, produzivel: false, ...colunas },
    { id: 9, name: "Água", price: 4, category: "Bebidas", active: true, produzivel: false, ...colunas },
    { id: 11, name: "Pizza", price: 0, category: "Pizzas", active: true, produzivel: true, ...colunas },
    { id: 12, name: "Calabresa", price: 40, category: "Sabores", active: true, produzivel: true, ...colunas },
    { id: 13, name: "Portuguesa", price: 60, category: "Sabores", active: true, produzivel: true, ...colunas },
    { id: 14, name: "Frango", price: 55, category: "Sabores", active: false, produzivel: true, ...colunas },
    { id: 15, name: "Bacon", price: 4, category: "Insumo", active: true, produzivel: true, ...colunas },
  ];
  const gruposCompletos = {
    6: [{ id: "g-ref", nome: "Qual", minimo: 1, maximo: 1, origem: "lista", categoria: null, regraPreco: "soma", ordem: 0,
      itens: [{ id: "i1", produtoId: 7, preco: 2, ativo: true }, { id: "i2", produtoId: 9, preco: 0, ativo: false }] }],
    11: [
      { id: "g-sab", nome: "Sabores", minimo: 1, maximo: 3, origem: "categoria", categoria: "Sabores", regraPreco: "media", ordem: 0, itens: [] },
      { id: "g-ext", nome: "Extras", minimo: 0, maximo: 0, origem: "lista", categoria: null, regraPreco: "soma", ordem: 1,
        itens: [{ id: "i3", produtoId: 15, preco: 4, ativo: true }] },
    ],
  };
  const enxuto = produtosParaPonte(completo);
  const gruposEnxutos = gruposParaPonte(gruposCompletos);
  const pedidos = [
    [{ id: 6, name: "Refri", price: 0, qty: 2, escolhas: [{ grupoId: "g-ref", produtoId: 7, qtd: 1 }] }],
    [{ id: 6, name: "Refri", price: 0, qty: 1, escolhas: [{ grupoId: "g-ref", produtoId: 9, qtd: 1 }] }],
    [{ id: 11, name: "Pizza", price: 0, qty: 3, escolhas: [
      { grupoId: "g-sab", produtoId: 12, qtd: 1 }, { grupoId: "g-sab", produtoId: 13, qtd: 2 }, { grupoId: "g-ext", produtoId: 15, qtd: 1 },
    ] }],
    [{ id: 11, name: "Pizza", price: 0, qty: 1, escolhas: [{ grupoId: "g-sab", produtoId: 14, qtd: 1 }] }],
    [{ id: 9, name: "Água", price: 4, qty: 1, produzivel: false }],
    [{ id: 15, name: "Bacon", price: 4, qty: 1 }],
  ];

  it("a Ponte confere cada pedido igual", () => {
    for (const items of pedidos) {
      const corpo = { comanda: "5", items };
      expect(validarPedido(corpo, { catalogo: enxuto, grupos: gruposEnxutos }))
        .toEqual(validarPedido(corpo, { catalogo: completo, grupos: gruposCompletos }));
    }
  });

  it("as opções de cada grupo e o cardápio da janela do Kora Printer saem iguais", () => {
    for (const id of Object.keys(gruposCompletos)) {
      gruposCompletos[id].forEach((g, i) => {
        expect(resolverOpcoes(gruposEnxutos[id][i], enxuto)).toEqual(resolverOpcoes(g, completo));
      });
    }
    expect(catalogoParaEditor({ products: enxuto })).toEqual(catalogoParaEditor({ products: completo }));
  });
});

describe("pedidoMaisAntigoEm (P-05)", () => {
  it("é a chegada do pedido não confirmado mais antigo", () => {
    const fila = [
      { id: "a", recebidoEm: "2026-12-12T10:05:00Z", confirmado: false },
      { id: "b", recebidoEm: "2026-12-12T10:01:00Z", confirmado: true },
      { id: "c", recebidoEm: "2026-12-12T10:03:00Z", confirmado: false },
    ];
    expect(pedidoMaisAntigoEm(fila)).toBe("2026-12-12T10:03:00Z");
  });
  it("sem pedido parado é null", () => {
    expect(pedidoMaisAntigoEm([])).toBe(null);
    expect(pedidoMaisAntigoEm([{ id: "b", recebidoEm: "2026-12-12T10:01:00Z", confirmado: true }])).toBe(null);
  });
});
