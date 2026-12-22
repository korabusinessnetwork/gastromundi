// Rodada 232: "Pedir de novo" remonta a sacola a partir de um pedido antigo e
// do cardápio de HOJE. O que se prova aqui é que a sacola sai no mesmo formato
// que o ProdutoModal monta, com o preço de hoje, e que nenhuma dúvida vira item
// montado em silêncio: o que saiu é nomeado, e o que ficou incerto espera a
// pessoa conferir.
import { describe, it, expect } from "vitest";
import { pedidoAntigo, pedidoPodeSerRefeito, refazerItem, refazerPedido } from "./pedirDeNovo";
import { calcularSubtotal, QTD_MAXIMA_DO_ITEM } from "./carrinho";

const BACON = "a1000000-0000-0000-0000-000000000001";
const CHEDDAR = "a1000000-0000-0000-0000-000000000002";
const AO_PONTO = "a2000000-0000-0000-0000-000000000001";
const BEM_PASSADA = "a2000000-0000-0000-0000-000000000002";
const COMBO = "c0000000-0000-0000-0000-000000000001";
const COCA = "e0000000-0000-0000-0000-000000000001";

const ADICIONAIS = {
  id: "g-adicionais", nome: "Adicionais", min: 0, max: 0, subgrupos: [],
  itens: [{ id: BACON, nome: "Bacon", preco: 5 }, { id: CHEDDAR, nome: "Cheddar", preco: 3 }],
};
const PONTO = {
  id: "g-ponto", nome: "Ponto da carne", min: 1, max: 1, subgrupos: [],
  itens: [{ id: AO_PONTO, nome: "Ao ponto", preco: 0 }, { id: BEM_PASSADA, nome: "Bem passada", preco: 0 }],
};
const SABORES = {
  id: "g-sabores", nome: "Sabores", min: 1, max: 2, regra: "maior", subgrupos: [],
  itens: [{ id: "cat:31", nome: "Calabresa", preco: 40 }, { id: "cat:32", nome: "Portuguesa", preco: 60 }],
};

const cardapio = (extra = {}) => ({
  aberto: true,
  produtos: [
    { produto_id: 7, nome: "X-Burguer", preco: 30, grupos: [ADICIONAIS] },
    { produto_id: 8, nome: "Pizza Grande", preco: 10, grupos: [SABORES] },
    { produto_id: 9, nome: "Refrigerante", preco: 8, grupos: [] },
  ],
  combos: [
    {
      combo_id: COMBO, nome: "Combo da casa", preco: 36,
      grupos: [{ id: "g-bebida", nome: "Bebida", min: 1, max: 1, regra: "soma", subgrupos: [], itens: [{ id: COCA, nome: "Coca", preco: 2 }] }],
    },
  ],
  ...extra,
});

/** Um item como meus_pedidos_delivery devolve desde a 20270303. */
const item = (extra = {}) => ({
  nome: "X-Burguer", qtd: 1, produto_id: 7, combo_id: null, complementos: [], escolhas: null, obs: null, ...extra,
});

/** O cardápio de hoje com os grupos do X-Burguer trocados. */
const comGrupos = (...grupos) =>
  cardapio({ produtos: [{ produto_id: 7, nome: "X-Burguer", preco: 30, grupos }] });

describe("pedidoPodeSerRefeito", () => {
  it("pedido com os campos novos pode, mesmo com escolha que não deu para ler", () => {
    expect(pedidoPodeSerRefeito({ itens: [item(), item({ complementos: null })] })).toBe(true);
  });

  it("servidor de antes da migration só manda nome e quantidade: não pode", () => {
    expect(pedidoPodeSerRefeito({ itens: [{ nome: "X-Burguer", qtd: 1 }] })).toBe(false);
  });

  it("pedido sem itens ou estragado não pode, e não derruba a tela", () => {
    expect(pedidoPodeSerRefeito({ itens: [] })).toBe(false);
    expect(pedidoPodeSerRefeito({})).toBe(false);
    expect(pedidoPodeSerRefeito(null)).toBe(false);
    expect(pedidoPodeSerRefeito({ itens: [null] })).toBe(false);
  });
});

describe("pedidoAntigo", () => {
  const agora = new Date("2026-12-22T20:00:00Z").getTime();
  const pedido = (status, created_at) => ({ status, created_at });

  it("entregue ou cancelado já terminou, mesmo que de agora há pouco", () => {
    expect(pedidoAntigo(pedido("entregue", "2026-12-22T19:30:00Z"), agora)).toBe(true);
    expect(pedidoAntigo(pedido("cancelado", "2026-12-22T19:59:00Z"), agora)).toBe(true);
  });

  it("pedido a caminho não é antigo: o botão ali convidaria a mandar o mesmo pedido duas vezes", () => {
    for (const status of ["recebido", "em_preparo", "saiu_entrega", "etapa_nova"]) {
      expect(pedidoAntigo(pedido(status, "2026-12-22T19:00:00Z"), agora)).toBe(false);
    }
  });

  it("a loja que esquece de avançar a etapa não deixa o cliente sem o botão: vale depois de 6 horas", () => {
    expect(pedidoAntigo(pedido("recebido", "2026-12-22T14:00:01Z"), agora)).toBe(false);
    expect(pedidoAntigo(pedido("recebido", "2026-12-22T14:00:00Z"), agora)).toBe(true);
  });

  it("sem data legível, só a etapa decide", () => {
    expect(pedidoAntigo(pedido("recebido", "ontem"), agora)).toBe(false);
    expect(pedidoAntigo(pedido("entregue", null), agora)).toBe(true);
    expect(pedidoAntigo(null, agora)).toBe(false);
  });
});

describe("refazerPedido, o que volta para a sacola", () => {
  it("monta a linha no formato da sacola, com nome, preço, grupo e regra de hoje", () => {
    const { linhas, revisar, fora } = refazerPedido(
      {
        itens: [
          item({ nome: "X-Burguer antigo", qtd: 2, obs: "sem cebola", complementos: [{ id: BACON, qtd: 2 }, { id: CHEDDAR, qtd: 1 }] }),
        ],
      },
      cardapio()
    );
    expect(linhas).toEqual([
      {
        produto_id: 7,
        combo_id: null,
        nome: "X-Burguer",
        preco: 30,
        qtd: 2,
        complementosEscolhidos: [
          { id: BACON, nome: "Bacon", preco: 5, qtd: 2, grupoId: "g-adicionais", regra: "soma" },
          { id: CHEDDAR, nome: "Cheddar", preco: 3, qtd: 1, grupoId: "g-adicionais", regra: "soma" },
        ],
        obs: "sem cebola",
      },
    ]);
    expect(revisar).toEqual([]);
    expect(fora).toEqual([]);
    expect(calcularSubtotal(linhas)).toBe(86);
  });

  it("a regra do grupo viaja junto: meio a meio cobra o sabor mais caro, não a soma", () => {
    const { linhas } = refazerPedido(
      { itens: [item({ produto_id: 8, complementos: [{ id: "cat:31", qtd: 1 }, { id: "cat:32", qtd: 1 }] })] },
      cardapio()
    );
    expect(linhas[0].complementosEscolhidos.map((c) => c.regra)).toEqual(["maior", "maior"]);
    expect(calcularSubtotal(linhas)).toBe(70);
  });

  it("combo segue a mesma regra, pelo combo_id", () => {
    const { linhas } = refazerPedido(
      { itens: [item({ nome: "Combo", produto_id: null, combo_id: COMBO, complementos: [{ id: COCA, qtd: 1 }] })] },
      cardapio()
    );
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ combo_id: COMBO, nome: "Combo da casa", preco: 36, qtd: 1 });
    expect(linhas[0].complementosEscolhidos).toEqual([
      { id: COCA, nome: "Coca", preco: 2, qtd: 1, grupoId: "g-bebida", regra: "soma" },
    ]);
  });

  it("escolha feita em subgrupo volta no subgrupo", () => {
    const comSub = comGrupos({ ...ADICIONAIS, subgrupos: [PONTO] });
    const { linhas } = refazerPedido({ itens: [item({ complementos: [{ id: AO_PONTO, qtd: 1 }] })] }, comSub);
    expect(linhas[0].complementosEscolhidos).toEqual([
      { id: AO_PONTO, nome: "Ao ponto", preco: 0, qtd: 1, grupoId: "g-ponto", regra: "soma" },
    ]);
  });

  it("o mesmo subgrupo pendurado em dois grupos não dobra a escolha", () => {
    const duasVezes = comGrupos(
      { ...ADICIONAIS, subgrupos: [PONTO] },
      { id: "g-molhos", nome: "Molhos", min: 0, max: 0, itens: [], subgrupos: [PONTO] }
    );
    const { linhas, revisar } = refazerPedido({ itens: [item({ complementos: [{ id: AO_PONTO, qtd: 1 }] })] }, duasVezes);
    expect(revisar).toEqual([]);
    expect(linhas[0].complementosEscolhidos).toHaveLength(1);
  });

  it("a quantidade fica entre 1 e o teto do servidor", () => {
    const qtds = [0, null, "3", 9999].map(
      (qtd) => refazerPedido({ itens: [item({ qtd })] }, cardapio()).linhas[0].qtd
    );
    expect(qtds).toEqual([1, 1, 3, QTD_MAXIMA_DO_ITEM]);
  });

  it("não mexe no pedido nem no cardápio que recebeu", () => {
    const pedido = { itens: [item({ complementos: [{ id: BACON, qtd: 2 }] })] };
    const hoje = cardapio();
    const antes = JSON.stringify([pedido, hoje]);
    refazerPedido(pedido, hoje);
    expect(JSON.stringify([pedido, hoje])).toBe(antes);
  });
});

describe("refazerPedido, o que saiu do cardápio", () => {
  it("é avisado pelo nome e não trava o resto", () => {
    const { linhas, revisar, fora } = refazerPedido(
      { itens: [item(), item({ nome: "Bolo do dia", produto_id: 99 }), item({ nome: "Combo antigo", produto_id: null, combo_id: "c0000000-0000-0000-0000-00000000dead" })] },
      cardapio()
    );
    expect(linhas.map((l) => l.nome)).toEqual(["X-Burguer"]);
    expect(revisar).toEqual([]);
    expect(fora).toEqual(["Bolo do dia", "Combo antigo"]);
  });

  it("produto apagado chega sem id nenhum e também é nomeado", () => {
    expect(refazerPedido({ itens: [item({ nome: "Suco de cajá", produto_id: null })] }, cardapio()).fora).toEqual([
      "Suco de cajá",
    ]);
  });

  it("obrigatório que ficou sem opção é o item indisponível, igual ao resto da vitrine", () => {
    const semOpcao = comGrupos({ ...PONTO, itens: [] });
    expect(refazerPedido({ itens: [item({ complementos: [{ id: AO_PONTO, qtd: 1 }] })] }, semOpcao)).toEqual({
      linhas: [], revisar: [], fora: ["X-Burguer"],
    });
  });

  it("o mesmo nome em duas linhas aparece uma vez só no aviso", () => {
    const pedido = { itens: [item({ nome: "Bolo", produto_id: 99 }), item({ nome: "Bolo", produto_id: 99, obs: "sem calda" })] };
    expect(refazerPedido(pedido, cardapio()).fora).toEqual(["Bolo"]);
  });

  it("cardápio vazio: tudo fora, nada na sacola", () => {
    expect(refazerPedido({ itens: [item()] }, { produtos: [], combos: [] })).toEqual({ linhas: [], revisar: [], fora: ["X-Burguer"] });
  });
});

describe("refazerItem, o que espera a pessoa conferir", () => {
  it("grupo obrigatório novo: não entra sozinho, e o recado diz o que falta", () => {
    const r = refazerItem(item({ qtd: 3, obs: "bem quente", complementos: [{ id: BACON, qtd: 2 }] }), comGrupos(ADICIONAIS, PONTO));
    expect(r.situacao).toBe("revisar");
    expect(r.recado).toBe("Falta escolher: Ponto da carne.");
    // O que já estava escolhido vai junto, para a pessoa só completar.
    expect(r.selecoes).toEqual({ "g-adicionais": { [BACON]: 2 } });
    expect(r).toMatchObject({ nome: "X-Burguer", qtd: 3, obs: "bem quente" });
    expect(r.produto.produto_id).toBe(7);
  });

  it("escolha obrigatória que saiu do cardápio: diz o que houve, o que falta e o que era", () => {
    const semAoPonto = comGrupos({ ...PONTO, itens: [PONTO.itens[1]] });
    const r = refazerItem(item({ complementos: [{ id: AO_PONTO, qtd: 1 }], escolhas: "Ponto da carne: Ao ponto" }), semAoPonto);
    expect(r.situacao).toBe("revisar");
    expect(r.recado).toBe(
      "Uma escolha deste item não está mais disponível. Falta escolher: Ponto da carne. No pedido era: Ponto da carne: Ao ponto."
    );
  });

  it("escolha opcional que saiu também não some calada", () => {
    const semBacon = comGrupos({ ...ADICIONAIS, itens: [ADICIONAIS.itens[1]] });
    const r = refazerItem(
      item({ complementos: [{ id: BACON, qtd: 1 }, { id: CHEDDAR, qtd: 1 }], escolhas: "Bacon, Cheddar" }),
      semBacon
    );
    expect(r.situacao).toBe("revisar");
    expect(r.recado).toBe("Uma escolha deste item não está mais disponível. No pedido era: Bacon, Cheddar.");
    expect(r.selecoes).toEqual({ "g-adicionais": { [CHEDDAR]: 1 } });
  });

  it("meia pizza que saiu não vira pizza inteira do outro sabor em silêncio", () => {
    const soCalabresa = cardapio({
      produtos: [{ produto_id: 8, nome: "Pizza Grande", preco: 10, grupos: [{ ...SABORES, itens: [SABORES.itens[0]] }] }],
    });
    const r = refazerItem(item({ produto_id: 8, complementos: [{ id: "cat:31", qtd: 1 }, { id: "cat:32", qtd: 1 }] }), soCalabresa);
    expect(r.situacao).toBe("revisar");
    expect(r.recado).toBe("Uma escolha deste item não está mais disponível.");
  });

  it("mais de uma escolha que saiu vai no plural", () => {
    const r = refazerItem(item({ complementos: [{ id: BACON, qtd: 1 }, { id: CHEDDAR, qtd: 1 }] }), comGrupos());
    expect(r.recado).toBe("2 escolhas deste item não estão mais disponíveis.");
  });

  it("máximo do grupo que diminuiu: o grupo volta em branco para a pessoa escolher", () => {
    const max1 = comGrupos({ ...ADICIONAIS, max: 1 });
    const r = refazerItem(item({ complementos: [{ id: BACON, qtd: 2 }] }), max1);
    expect(r.situacao).toBe("revisar");
    expect(r.selecoes).toEqual({});
    expect(r.recado).toBe("As opções deste item mudaram desde o pedido.");
  });

  it("a mesma opção em duas perguntas: não dá para saber de qual era, então pergunta", () => {
    const duas = comGrupos({ ...SABORES, id: "g-1", nome: "1ª metade", max: 1 }, { ...SABORES, id: "g-2", nome: "2ª metade", max: 1 });
    const r = refazerItem(item({ complementos: [{ id: "cat:31", qtd: 1 }] }), duas);
    expect(r.situacao).toBe("revisar");
    expect(r.selecoes).toEqual({});
    expect(r.recado).toContain("Falta escolher: 1ª metade, 2ª metade.");
  });

  it("escolhas de pedido antigo que o servidor não conseguiu ler nunca viram item sem escolha", () => {
    const r = refazerItem(item({ complementos: null }), cardapio());
    expect(r.situacao).toBe("revisar");
    expect(r.selecoes).toEqual({});
    expect(r.recado).toBe("Não conseguimos trazer as escolhas deste pedido antigo, confira o item.");
    // Vale até para o produto que hoje não tem pergunta nenhuma.
    expect(refazerItem(item({ produto_id: 9, complementos: null }), cardapio()).situacao).toBe("revisar");
    // E para lista fora da forma, se um dia chegar assim.
    for (const complementos of [["x"], [{ id: BACON }], [{ id: BACON, qtd: 0 }], [null], "bacon"]) {
      expect(refazerItem(item({ complementos }), cardapio()).situacao).toBe("revisar");
    }
  });
});
