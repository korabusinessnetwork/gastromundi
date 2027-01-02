import { describe, it, expect } from "vitest";
import {
  pertenceAoGarcom,
  totalLancamentosGarcom,
  gruposDaComanda,
  oportunidadesDaComanda,
  radarOportunidades,
  radarConfigurado,
} from "./painelGarcom";

describe("pertenceAoGarcom", () => {
  it("casa por nome (garcom)", () => {
    expect(pertenceAoGarcom({ garcom: "Ana" }, { nome: "Ana" })).toBe(true);
  });
  it("casa por login (created_by)", () => {
    expect(pertenceAoGarcom({ created_by: "ana" }, { username: "ana" })).toBe(true);
  });
  it("não casa outro garçom", () => {
    expect(pertenceAoGarcom({ garcom: "Bruno", created_by: "bruno" }, { nome: "Ana", username: "ana" })).toBe(false);
  });
});

describe("totalLancamentosGarcom", () => {
  const desde = "2026-07-15T10:00:00.000Z";
  const comandas = [
    {
      id: 1, garcom: "Ana", created_by: "ana",
      items: [
        { price: 10, qty: 2, launched_at: "2026-07-15T11:00:00.000Z" }, // conta = 20
        { price: 5,  qty: 1, launched_at: "2026-07-15T09:00:00.000Z" }, // antes do caixa → fora
      ],
    },
    {
      id: 2, garcom: "Bruno", created_by: "bruno",
      items: [{ price: 100, qty: 1, launched_at: "2026-07-15T12:00:00.000Z" }], // outro garçom
    },
    {
      id: 3, garcom: "Ana", created_by: "ana",
      items: [
        { price: 8, qty: 3, launched_at: "2026-07-15T13:00:00.000Z" }, // 24
        { price: 9, qty: 1, cancelado: true, launched_at: "2026-07-15T13:00:00.000Z" }, // cancelado
      ],
    },
  ];

  it("soma só os itens do garçom lançados após a abertura", () => {
    const r = totalLancamentosGarcom(comandas, { nome: "Ana", username: "ana", desde });
    expect(r.total).toBe(44); // 20 + 24
    expect(r.itens).toBe(5);  // 2 + 3
    expect(r.comandas).toBe(2);
  });

  // Rodada 342: o item transferido pelo celular leva a hora em `lancado_em`, com `launched_at` vazio.
  it("o item transferido conta pela hora em que foi lançado, e não some do painel", () => {
    const transferidos = [{
      id: 4, garcom: "Ana", created_by: "ana", created_at: "2026-07-15T14:00:00.000Z",
      items: [
        { price: 16, qty: 2, launched_at: "", lancado_em: "2026-07-15T11:00:00.000Z" }, // conta = 32
        { price: 7, qty: 1, launched_at: "", lancado_em: "2026-07-15T09:00:00.000Z" }, // antes do caixa → fora
      ],
    }];
    expect(totalLancamentosGarcom(transferidos, { nome: "Ana", username: "ana", desde })).toEqual({ total: 32, itens: 2, comandas: 1 });
  });

  it("ignora itens cancelados e de outros garçons", () => {
    const r = totalLancamentosGarcom(comandas, { nome: "Bruno", username: "bruno", desde });
    expect(r.total).toBe(100);
  });

  it("fallback para created_at quando o item não tem launched_at", () => {
    const c = [{ id: 9, garcom: "Ana", created_at: "2026-07-15T14:00:00.000Z", items: [{ price: 7, qty: 1 }] }];
    expect(totalLancamentosGarcom(c, { nome: "Ana", desde }).total).toBe(7);
  });

  it("lista vazia → zeros", () => {
    expect(totalLancamentosGarcom([], { nome: "Ana", desde })).toEqual({ total: 0, itens: 0, comandas: 0 });
  });
});

describe("gruposDaComanda / radar", () => {
  const categoriaGrupo = {
    "Lanches": "comida",
    "Refrigerantes": "bebida",
    "Cafés": "cafe",
    "Doces": "sobremesa",
  };

  it("coleta grupos presentes pela categoria dos itens", () => {
    const comanda = { items: [{ category: "Lanches" }, { category: "Refrigerantes" }] };
    const g = gruposDaComanda(comanda, categoriaGrupo);
    expect([...g].sort()).toEqual(["bebida", "comida"]);
  });

  it("a categoria ATUAL do produto vale mais que a gravada no item quando foi lançado", () => {
    // O suco foi lançado quando estava em "Sem Categoria"; depois o dono o
    // moveu para "Refrigerantes". O Radar tem de reconhecer a bebida já.
    const comanda = { items: [{ id: 7, category: "Lanches" }, { id: 4, category: "Sem Categoria" }] };
    const produtos = { 7: { id: 7, category: "Lanches" }, 4: { id: 4, category: "Refrigerantes" } };
    expect([...gruposDaComanda(comanda, categoriaGrupo, produtos)].sort()).toEqual(["bebida", "comida"]);
  });

  it("produto que não existe mais no catálogo usa a categoria gravada no item", () => {
    const comanda = { items: [{ id: 99, category: "Refrigerantes" }] };
    expect([...gruposDaComanda(comanda, categoriaGrupo, {})]).toEqual(["bebida"]);
  });

  it("comida sozinha gera UM card juntando as duas lacunas", () => {
    const comanda = { id: 1, comanda: "5", mesa: "3", items: [{ category: "Lanches" }] };
    const cards = oportunidadesDaComanda(comanda, categoriaGrupo);
    expect(cards).toHaveLength(1);
    expect(cards[0].rotulo).toBe("pediu comida e não pediu bebida e sobremesa");
    expect(cards[0].faltas).toEqual(["bebida", "sobremesa"]);
    expect(cards[0].comanda).toBe("5");
    expect(cards[0].mesa).toBe("3");
  });

  it("com bebida some a lacuna de bebida, e o card fala só da sobremesa", () => {
    const comanda = { id: 1, items: [{ category: "Lanches" }, { category: "Refrigerantes" }] };
    const cards = oportunidadesDaComanda(comanda, categoriaGrupo);
    expect(cards.map((c) => c.regraId)).toEqual(["comida-sem-sobremesa"]);
    expect(cards[0].rotulo).toBe("pediu comida e não pediu sobremesa");
  });

  it("café cobre a lacuna de bebida (sobremesa ainda falta)", () => {
    const comanda = { id: 1, items: [{ category: "Lanches" }, { category: "Cafés" }] };
    const cards = oportunidadesDaComanda(comanda, categoriaGrupo);
    expect(cards.map((c) => c.regraId)).toEqual(["comida-sem-sobremesa"]);
  });

  it("comida com sobremesa (e bebida) não gera card", () => {
    const comanda = { id: 1, items: [{ category: "Lanches" }, { category: "Refrigerantes" }, { category: "Doces" }] };
    expect(oportunidadesDaComanda(comanda, categoriaGrupo)).toHaveLength(0);
  });

  it("sobremesa sozinha não dispara nada (a regra exige comida)", () => {
    const comanda = { id: 1, items: [{ category: "Doces" }] };
    expect(oportunidadesDaComanda(comanda, categoriaGrupo)).toHaveLength(0);
  });

  it("radar ignora comandas sem itens", () => {
    const comandas = [
      { id: 1, comanda: "1", items: [] },
      { id: 2, comanda: "2", items: [{ category: "Lanches" }, { category: "Refrigerantes" }] },
    ];
    const cards = radarOportunidades(comandas, categoriaGrupo);
    expect(cards).toHaveLength(1);
    expect(cards[0].comandaId).toBe(2);
    expect(cards[0].regraId).toBe("comida-sem-sobremesa");
  });

  it("usa lookup por produto quando o item não traz category", () => {
    const comanda = { id: 1, comanda: "7", items: [{ id: 42 }, { id: 43 }] };
    // o cardápio tem sobremesa (produto 44), então a lacuna de sobremesa vale
    const products = [{ id: 42, category: "Lanches" }, { id: 43, category: "Refrigerantes" }, { id: 44, category: "Doces" }];
    const cards = radarOportunidades([comanda], categoriaGrupo, products);
    expect(cards.map((c) => c.regraId)).toEqual(["comida-sem-sobremesa"]);
  });
});

describe("radarOportunidades, só sugere o que o cardápio oferece", () => {
  const categoriaGrupo = { Comidas: "comida", Drinks: "bebida", Doces: "sobremesa" };
  const comanda = { id: 1, comanda: "13", items: [{ id: 1 }] };

  it("sem nenhum produto de sobremesa no cardápio, o card fala só da bebida", () => {
    const produtos = [{ id: 1, category: "Comidas" }, { id: 2, category: "Drinks" }];
    const cards = radarOportunidades([comanda], categoriaGrupo, produtos);
    expect(cards.map((c) => c.rotulo)).toEqual(["pediu comida e não pediu bebida"]);
  });

  it("categoria de sobremesa ligada mas vazia também não conta como oferta", () => {
    const produtos = [{ id: 1, category: "Comidas" }];
    expect(radarOportunidades([comanda], { ...categoriaGrupo }, produtos)).toEqual([]);
  });

  it("com sobremesa e bebida no cardápio, sugere as duas", () => {
    const produtos = [{ id: 1, category: "Comidas" }, { id: 2, category: "Drinks" }, { id: 3, category: "Doces" }];
    expect(radarOportunidades([comanda], categoriaGrupo, produtos)[0].rotulo).toBe("pediu comida e não pediu bebida e sobremesa");
  });
});

describe("radar, bebida sem comida", () => {
  const categoriaGrupo = { Comidas: "comida", Drinks: "bebida", Cafes: "cafe" };
  const produtos = [{ id: 1, category: "Comidas" }, { id: 2, category: "Drinks" }, { id: 3, category: "Cafes" }];

  it("comanda só com bebida sugere comida", () => {
    const cards = radarOportunidades([{ id: 5, comanda: "5", items: [{ id: 2 }] }], categoriaGrupo, produtos);
    expect(cards.map((c) => c.rotulo)).toEqual(["pediu bebida e não pediu comida"]);
    expect(cards[0].regraId).toBe("bebida-sem-comida");
  });

  it("só café também conta como bebida", () => {
    const cards = radarOportunidades([{ id: 6, comanda: "6", items: [{ id: 3 }] }], categoriaGrupo, produtos);
    expect(cards.map((c) => c.rotulo)).toEqual(["pediu bebida e não pediu comida"]);
  });

  it("bebida com comida não sugere comida", () => {
    const cards = radarOportunidades([{ id: 7, comanda: "7", items: [{ id: 1 }, { id: 2 }] }], categoriaGrupo, produtos);
    expect(cards).toEqual([]);
  });

  it("cardápio sem comida à venda não sugere comida", () => {
    const cards = radarOportunidades([{ id: 8, comanda: "8", items: [{ id: 2 }] }], categoriaGrupo, [{ id: 2, category: "Drinks" }]);
    expect(cards).toEqual([]);
  });
});


describe("radarConfigurado, o radar sabe o que é comida e o que é bebida", () => {
  const produtos = [
    { id: 1, category: "Cafés" }, { id: 2, category: "Cozinha" }, { id: 3, category: "Drinks" },
  ];

  it("só com café ligado falta dizer o que é comida", () => {
    expect(radarConfigurado({ "Cafés": "cafe" }, produtos)).toEqual({ pronto: false, falta: ["comida"] });
  });

  it("sem nenhuma categoria ligada falta comida e bebida", () => {
    expect(radarConfigurado({}, produtos)).toEqual({ pronto: false, falta: ["comida", "bebida"] });
  });

  it("com comida e bebida (ou café) à venda, está pronto", () => {
    expect(radarConfigurado({ "Cozinha": "comida", "Drinks": "bebida" }, produtos)).toEqual({ pronto: true, falta: [] });
    expect(radarConfigurado({ "Cozinha": "comida", "Cafés": "cafe" }, produtos)).toEqual({ pronto: true, falta: [] });
  });

  it("categoria ligada sem produto ativo não conta", () => {
    const so = [{ id: 1, category: "Cozinha", active: false }, { id: 2, category: "Drinks" }];
    expect(radarConfigurado({ "Cozinha": "comida", "Drinks": "bebida" }, so).falta).toEqual(["comida"]);
  });

  it("sem lista de produtos olha só o mapa", () => {
    expect(radarConfigurado({ "Cozinha": "comida", "Drinks": "bebida" }).pronto).toBe(true);
  });
});
