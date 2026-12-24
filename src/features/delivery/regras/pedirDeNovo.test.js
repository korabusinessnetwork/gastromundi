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

  it("o agendado espera a hora dele: as 6 horas contam do horário marcado, e não de quando foi pedido", () => {
    const agendado = (status, em) => ({ status, created_at: "2026-12-20T20:00:00Z", agendado: { dia: "2026-12-22", hora: "x", em } });
    expect(pedidoAntigo(agendado("agendado", "2026-12-23T14:30:00Z"), agora)).toBe(false);
    expect(pedidoAntigo(agendado("em_preparo", "2026-12-22T19:30:00Z"), agora)).toBe(false);
    expect(pedidoAntigo(agendado("agendado", "2026-12-22T14:00:00Z"), agora)).toBe(true);
    expect(pedidoAntigo(agendado("cancelado", "2026-12-23T14:30:00Z"), agora)).toBe(true);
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
    const meia = item({
      produto_id: 8, complementos: [{ id: "cat:31", qtd: 1 }, { id: "cat:32", qtd: 1 }], escolhas: "Sabores: Calabresa, Portuguesa",
    });
    const r = refazerItem(meia, soCalabresa);
    expect(r.situacao).toBe("revisar");
    expect(r.recado).toBe("Uma escolha deste item não está mais disponível. No pedido era: Sabores: Calabresa, Portuguesa.");
  });

  it("mais de uma escolha que saiu vai no plural", () => {
    const r = refazerItem(item({ complementos: [{ id: BACON, qtd: 1 }, { id: CHEDDAR, qtd: 1 }], escolhas: "Bacon, Cheddar" }), comGrupos());
    expect(r.recado).toBe("2 escolhas deste item não estão mais disponíveis. No pedido era: Bacon, Cheddar.");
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

  it("item que passou do teto de escolhas da leitura espera, e o resto do pedido entra", () => {
    // Acima de 200 escolhas no pedido, o servidor manda nulos a lista e o texto
    // dos itens que sobram. O item não entra na sacola sem as escolhas dele.
    const { linhas, revisar } = refazerPedido(
      { itens: [item({ complementos: [{ id: BACON, qtd: 1 }], escolhas: "Bacon" }), item({ qtd: 2, complementos: null, escolhas: null })] },
      cardapio()
    );
    expect(linhas).toHaveLength(1);
    expect(revisar).toMatchObject([
      { qtd: 2, selecoes: {}, recado: "Não conseguimos trazer as escolhas deste pedido antigo, confira o item." },
    ]);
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

// O app apaga e grava de novo os grupos de lista toda vez que o dono salva o
// produto ou o combo (salvarGrupos), mesmo quando ele mudou só o preço: os ids
// das opções são outros, e as opções são as mesmas.
describe("refazerItem, opção que voltou com outro id", () => {
  const HOJE_AO_PONTO = "b2000000-0000-0000-0000-000000000001";
  const HOJE_BEM_PASSADA = "b2000000-0000-0000-0000-000000000002";
  const HOJE_COCA = "f0000000-0000-0000-0000-000000000001";
  const HOJE_GUARANA = "f0000000-0000-0000-0000-000000000002";
  const PONTO_HOJE = {
    ...PONTO, id: "g-ponto-novo", regra: "soma",
    itens: [{ id: HOJE_AO_PONTO, nome: "Ao ponto", preco: 0 }, { id: HOJE_BEM_PASSADA, nome: "Bem passada", preco: 0 }],
  };
  const BEBIDA_HOJE = {
    id: "g-bebida-nova", nome: "Bebida", min: 1, max: 1, regra: "soma", subgrupos: [],
    itens: [{ id: HOJE_COCA, nome: "Coca", preco: 4 }, { id: HOJE_GUARANA, nome: "Guaraná", preco: 3 }],
  };
  const comboCom = (...grupos) => cardapio({ combos: [{ combo_id: COMBO, nome: "Combo da casa", preco: 40, grupos }] });
  const itemCombo = (extra = {}) =>
    item({ nome: "Combo da casa", produto_id: null, combo_id: COMBO, complementos: [{ id: COCA, qtd: 1 }], escolhas: "Bebida: Coca", ...extra });

  it("combo salvo de novo: a mesma bebida entra pronta, no preço de hoje", () => {
    const r = refazerItem(itemCombo(), comboCom(BEBIDA_HOJE));
    expect(r.situacao).toBe("pronto");
    expect(r.linha).toMatchObject({ combo_id: COMBO, preco: 40 });
    expect(r.linha.complementosEscolhidos).toEqual([
      { id: HOJE_COCA, nome: "Coca", preco: 4, qtd: 1, grupoId: "g-bebida-nova", regra: "soma" },
    ]);
  });

  it("produto com adicional e lista: o que manteve o id vale pelo id, e a lista pelo nome", () => {
    const r = refazerItem(
      item({
        qtd: 2, obs: "sem cebola",
        complementos: [{ id: BACON, qtd: 2 }, { id: AO_PONTO, qtd: 1 }],
        escolhas: "2x Bacon, Ponto da carne: Ao ponto",
      }),
      comGrupos(ADICIONAIS, PONTO_HOJE)
    );
    expect(r.situacao).toBe("pronto");
    expect(r.linha).toMatchObject({ qtd: 2, obs: "sem cebola" });
    expect(r.linha.complementosEscolhidos.map(({ id, qtd }) => ({ id, qtd }))).toEqual([
      { id: BACON, qtd: 2 },
      { id: HOJE_AO_PONTO, qtd: 1 },
    ]);
  });

  it("várias perguntas e quantidades voltam cada uma no seu lugar", () => {
    const molhos = {
      id: "g-molhos-novo", nome: "Molhos", min: 0, max: 3, regra: "soma", subgrupos: [],
      itens: [{ id: "m1", nome: "Maionese", preco: 1 }, { id: "m2", nome: "Barbecue", preco: 2 }],
    };
    const r = refazerItem(
      itemCombo({
        complementos: [{ id: COCA, qtd: 1 }, { id: "velho-1", qtd: 2 }, { id: "velho-2", qtd: 1 }],
        escolhas: "Bebida: Coca, Molhos: 2x Barbecue, Maionese",
      }),
      comboCom(BEBIDA_HOJE, molhos)
    );
    expect(r.situacao).toBe("pronto");
    expect(r.linha.complementosEscolhidos.map(({ id, qtd }) => [id, qtd])).toEqual([[HOJE_COCA, 1], ["m1", 1], ["m2", 2]]);
  });

  it("nome com vírgula, com número e com dois pontos é lido inteiro", () => {
    const bebida = {
      ...BEBIDA_HOJE, nome: "Bebida, uma por combo",
      itens: [
        { id: "b1", nome: "Coca-Cola, 2 litros", preco: 0 },
        { id: "b2", nome: "Coca-Cola", preco: 0 },
        { id: "b3", nome: "Promoção: 2x Suco", preco: 0 },
      ],
    };
    const refeito = (escolhas) => refazerItem(itemCombo({ escolhas }), comboCom(bebida));
    expect(refeito("Bebida, uma por combo: Coca-Cola, 2 litros").linha?.complementosEscolhidos[0].id).toBe("b1");
    expect(refeito("Bebida, uma por combo: Coca-Cola").linha?.complementosEscolhidos[0].id).toBe("b2");
    expect(refeito("Bebida, uma por combo: Promoção: 2x Suco").linha?.complementosEscolhidos[0].id).toBe("b3");
  });

  // "2x Promo: Suco" não é a pergunta "2x Promo" com a opção "Suco": são duas
  // porções da opção "Promo: Suco".
  it("opção com dois pontos no nome e quantidade maior que 1, depois de outra escolha", () => {
    const bebida = {
      ...BEBIDA_HOJE, max: 0,
      itens: [
        { id: "b1", nome: "Coca-Cola", preco: 0 },
        { id: "b2", nome: "Promoção: Suco", preco: 0 },
        { id: "b3", nome: "Suco", preco: 0 },
      ],
    };
    const r = refazerItem(
      itemCombo({
        complementos: [{ id: "v1", qtd: 1 }, { id: "v2", qtd: 2 }],
        escolhas: "Bebida: Coca-Cola, 2x Promoção: Suco",
      }),
      comboCom(bebida)
    );
    expect(r.situacao).toBe("pronto");
    expect(r.linha.complementosEscolhidos.map(({ id, qtd }) => [id, qtd])).toEqual([["b1", 1], ["b2", 2]]);
  });

  it("adicional com dois pontos no nome no começo do texto, pedido 2 vezes", () => {
    const adicionais = { ...ADICIONAIS, itens: [{ id: BACON, nome: "Promo: Suco", preco: 5 }] };
    const r = refazerItem(
      item({
        complementos: [{ id: BACON, qtd: 2 }, { id: AO_PONTO, qtd: 1 }],
        escolhas: "2x Promo: Suco, Ponto da carne: Ao ponto",
      }),
      comGrupos(adicionais, PONTO_HOJE)
    );
    expect(r.situacao).toBe("pronto");
    expect(r.linha.complementosEscolhidos.map(({ id, qtd }) => [id, qtd])).toEqual([[BACON, 2], [HOJE_AO_PONTO, 1]]);
  });

  it("pergunta que não existe mais continua reconhecida, mesmo quando a opção dela leva quantidade", () => {
    const bebida = { ...BEBIDA_HOJE, max: 0, itens: [...BEBIDA_HOJE.itens, { id: "ket", nome: "Ketchup", preco: 0 }] };
    const r = refazerItem(
      itemCombo({
        complementos: [{ id: "v1", qtd: 1 }, { id: "v2", qtd: 2 }],
        escolhas: "Bebida: Coca, Molhos: 2x Ketchup",
      }),
      comboCom(bebida)
    );
    expect(r.situacao).toBe("revisar");
    expect(r.selecoes).toEqual({ "g-bebida-nova": { [HOJE_COCA]: 1 } });
  });

  it("acento, maiúscula e espaço corrigidos no cadastro continuam a mesma opção", () => {
    const r = refazerItem(itemCombo({ escolhas: "BEBIDA : guarana " }), comboCom(BEBIDA_HOJE));
    expect(r.situacao).toBe("pronto");
    expect(r.linha.complementosEscolhidos[0].id).toBe(HOJE_GUARANA);
  });

  it("a opção que saiu de verdade é a única avisada, e as outras já vêm marcadas", () => {
    const semGuarana = { ...BEBIDA_HOJE, itens: [BEBIDA_HOJE.itens[0]] };
    const r = refazerItem(
      itemCombo({
        complementos: [{ id: AO_PONTO, qtd: 1 }, { id: COCA, qtd: 1 }],
        escolhas: "Bebida: Guaraná, Ponto da carne: Ao ponto",
      }),
      comboCom(semGuarana, PONTO_HOJE)
    );
    expect(r.situacao).toBe("revisar");
    expect(r.selecoes).toEqual({ "g-ponto-novo": { [HOJE_AO_PONTO]: 1 } });
    expect(r.recado).toBe(
      "Uma escolha deste item não está mais disponível. Falta escolher: Bebida. No pedido era: Bebida: Guaraná, Ponto da carne: Ao ponto."
    );
  });

  it("o máximo que diminuiu continua valendo para a opção achada pelo nome", () => {
    const ate2 = { ...BEBIDA_HOJE, min: 0, max: 2 };
    const r = refazerItem(itemCombo({ complementos: [{ id: COCA, qtd: 3 }], escolhas: "Bebida: 3x Coca" }), comboCom(ate2));
    expect(r).toMatchObject({ situacao: "revisar", selecoes: {} });
    expect(r.recado).toBe("As opções deste item mudaram desde o pedido. No pedido era: Bebida: 3x Coca.");
  });

  // Na dúvida a página pergunta, e não diz que saiu o que ela só não achou.
  describe("na dúvida, pergunta sem afirmar que saiu", () => {
    const MUDARAM = "As opções deste item mudaram desde o pedido.";
    const duvida = (r) => {
      expect(r.situacao).toBe("revisar");
      expect(r.recado).toContain(MUDARAM);
      expect(r.recado).not.toContain("disponível");
      expect(r.selecoes).toEqual({});
    };

    it("pedido sem o texto das escolhas", () => {
      duvida(refazerItem(itemCombo({ escolhas: null }), comboCom(BEBIDA_HOJE)));
    });

    it("a pergunta mudou de nome: a opção existe, mas responde a outra pergunta", () => {
      duvida(refazerItem(itemCombo(), comboCom({ ...BEBIDA_HOJE, nome: "Bebida extra" })));
    });

    it("duas perguntas com o mesmo nome", () => {
      duvida(refazerItem(
        itemCombo({ complementos: [{ id: COCA, qtd: 1 }, { id: "velho", qtd: 1 }], escolhas: "Bebida: Coca, Bebida: Guaraná" }),
        comboCom(BEBIDA_HOJE, { ...BEBIDA_HOJE, id: "g-bebida-2", itens: [{ id: "x1", nome: "Coca", preco: 0 }, { id: "x2", nome: "Guaraná", preco: 0 }] })
      ));
    });

    it("duas opções com o mesmo nome na mesma pergunta", () => {
      duvida(refazerItem(itemCombo(), comboCom({ ...BEBIDA_HOJE, itens: [...BEBIDA_HOJE.itens, { id: "outra", nome: "Coca", preco: 9 }] })));
    });

    it("o texto e a lista do pedido não contam a mesma coisa", () => {
      // Uma escolha a mais, a quantidade diferente e texto nenhum.
      for (const escolhas of ["Bebida: Coca, Guaraná", "Bebida: 2x Coca", "   "]) {
        duvida(refazerItem(itemCombo({ escolhas }), comboCom(BEBIDA_HOJE)));
      }
    });

    it("adicional apagado e criado de novo: o texto não diz de qual pergunta era", () => {
      const recriado = { ...ADICIONAIS, id: "g-novo", itens: [{ id: "novo-bacon", nome: "Bacon", preco: 6 }] };
      duvida(refazerItem(item({ complementos: [{ id: BACON, qtd: 1 }], escolhas: "Bacon" }), comGrupos(recriado)));
    });

    it("a opção do nome já foi achada pelo id: não conta duas vezes", () => {
      const r = refazerItem(
        item({ produto_id: 8, complementos: [{ id: "cat:31", qtd: 1 }, { id: "velho", qtd: 1 }], escolhas: "Sabores: Calabresa, Calabresa" }),
        cardapio()
      );
      expect(r.situacao).toBe("revisar");
      expect(r.selecoes).toEqual({ "g-sabores": { "cat:31": 1 } });
      expect(r.recado).toContain(MUDARAM);
    });
  });

  it("uma opção de pergunta que mudou de nome não cai na pergunta anterior", () => {
    // "Molhos" hoje se chama "Molho", e a Bebida também oferece Ketchup.
    const bebida = { ...BEBIDA_HOJE, max: 0, itens: [...BEBIDA_HOJE.itens, { id: "ket", nome: "Ketchup", preco: 0 }] };
    const r = refazerItem(
      itemCombo({
        complementos: [{ id: COCA, qtd: 1 }, { id: "v1", qtd: 1 }, { id: "v2", qtd: 1 }],
        escolhas: "Bebida: Coca, Molhos: Maionese, Ketchup",
      }),
      comboCom(bebida)
    );
    expect(r.situacao).toBe("revisar");
    expect(r.selecoes).toEqual({ "g-bebida-nova": { [HOJE_COCA]: 1 } });
  });
});
