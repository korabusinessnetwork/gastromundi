import { describe, it, expect, vi } from "vitest";
import { AJUSTE_PERCENTUAL_MAX, ajusteExigeSenha, mapearVendaParaLinhas, montarVendaLegada, persistirVendaNormalizada, round2, validarAjuste, ticketMedio } from "./vendas";
import { estoqueDaVenda } from "@/features/pdv/regras/estoqueDaVenda";

describe("validarAjuste, desconto que zerava a conta calado", () => {
  const CONTA = 262.5;

  it("barra o percentual acima de 100 (era total R$ 0,00 sem aviso)", () => {
    // O caso real: modo Percentual é o PADRÃO do popup, e "150" é um valor
    // de R$ 150 plausível de quem esqueceu de trocar para Valor Fixo.
    const r = validarAjuste({ tipo: "desconto", mode: "percentual", valor: "150" }, CONTA);
    expect(r.valido).toBe(false);
    expect(r.erro).toContain("Valor Fixo");
  });

  it("barra o acréscimo acima de 100%, mesmo dedo, prejuízo do outro lado", () => {
    expect(validarAjuste({ tipo: "acrescimo", mode: "percentual", valor: "500" }, CONTA).valido).toBe(false);
  });

  it("aceita exatamente 100%, dar a conta de cortesia é decisão legítima", () => {
    const r = validarAjuste({ tipo: "desconto", mode: "percentual", valor: String(AJUSTE_PERCENTUAL_MAX) }, CONTA);
    expect(r).toEqual({ valido: true, erro: null });
  });

  it("barra desconto fixo maior que a conta e diz de quanto ela é", () => {
    const r = validarAjuste({ tipo: "desconto", mode: "fixo", valor: "300" }, CONTA);
    expect(r.valido).toBe(false);
    expect(r.erro).toContain("R$ 262,50");
  });

  it("aceita desconto fixo igual à conta, e acréscimo fixo sem teto", () => {
    expect(validarAjuste({ tipo: "desconto", mode: "fixo", valor: "262.50" }, CONTA).valido).toBe(true);
    expect(validarAjuste({ tipo: "acrescimo", mode: "fixo", valor: "1000" }, CONTA).valido).toBe(true);
  });

  it("centavo de ponto flutuante não vira 'desconto maior que a conta'", () => {
    expect(validarAjuste({ tipo: "desconto", mode: "fixo", valor: "0.3" }, 0.1 + 0.2).valido).toBe(true);
  });

  it("recusa valor vazio, zero, negativo ou não numérico", () => {
    for (const valor of ["", "0", "-10", "abc", null, undefined]) {
      const r = validarAjuste({ tipo: "desconto", mode: "percentual", valor }, CONTA);
      expect(r.valido).toBe(false);
      expect(r.erro).toBe("Informe um valor maior que zero.");
    }
  });
});

describe("ajusteExigeSenha, senha de gerente no desconto", () => {
  it("exige senha em TODO desconto, sem faixa de tolerância", () => {
    expect(ajusteExigeSenha({ tipo: "desconto", mode: "percentual", valor: "5" })).toBe(true);
    expect(ajusteExigeSenha({ tipo: "desconto", mode: "percentual", valor: "100" })).toBe(true);
    expect(ajusteExigeSenha({ tipo: "desconto", mode: "fixo", valor: "0.50" })).toBe(true);
  });

  it("acréscimo não passa pela senha, aumenta o total, não esvazia o caixa", () => {
    expect(ajusteExigeSenha({ tipo: "acrescimo", mode: "percentual", valor: "10" })).toBe(false);
    expect(ajusteExigeSenha({ tipo: "acrescimo", mode: "fixo", valor: "8" })).toBe(false);
  });

  // A tela calcula com a MESMA comparação (`tipo === "desconto" ? -val : val`),
  // então tipo malformado não vira desconto — soma. Dispensar a senha nesses
  // casos não abre buraco: não há valor saindo da conta para autorizar.
  it("tipo malformado não é desconto, nem no cálculo, nem aqui", () => {
    for (const ajuste of [null, undefined, {}, { tipo: "" }, { tipo: "DESCONTO" }]) {
      expect(ajusteExigeSenha(ajuste)).toBe(false);
    }
  });
});

describe("round2 (P7)", () => {
  it("arredonda pra 2 casas sem viés de ponto flutuante", () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(19.999)).toBe(20);
    expect(round2(10.005)).toBe(10.01);
  });
  it("trata entrada inválida como 0", () => {
    expect(round2(null)).toBe(0);
    expect(round2(undefined)).toBe(0);
    expect(round2("abc")).toBe(0);
    expect(round2(NaN)).toBe(0);
  });
  it("preserva valor já redondo", () => {
    expect(round2(53)).toBe(53);
    expect(round2(-2)).toBe(-2);
  });
});

describe("mapearVendaParaLinhas", () => {
  it("P7, arredonda subtotal/total/taxa/ajuste com erro de centavo de ponto flutuante", () => {
    const sale = {
      id: "vfloat",
      subtotal: 0.1 + 0.2, // 0.30000000000000004
      taxaServico: false,
      valorTaxa: 1.005,
      valorAjuste: 0,
      total: 10.1 + 0.2, // erro clássico de ponto flutuante
      items: [{ id: 1, name: "Item", price: 4.1 + 0.2, qty: 1 }],
      pagamentos: [{ metodo: "pix", valor: 4.1 + 0.2 }],
    };

    const { venda, itens, pagamentos } = mapearVendaParaLinhas(sale);

    expect(venda.subtotal).toBe(0.3);
    expect(venda.total).toBe(10.3);
    expect(itens[0].preco).toBe(4.3);
    expect(pagamentos[0].valor).toBe(4.3);
  });

  it("mapeia uma venda completa (itens + split de pagamento)", () => {
    const sale = {
      id: "v1",
      comanda: "12",
      subtotal: 50,
      taxaServico: true,
      valorTaxa: 5,
      valorAjuste: -2,
      total: 53,
      cashier: "Maria",
      at: "2026-07-04T12:00:00.000Z",
      items: [
        { id: 1, name: "Hambúrguer", price: 30, qty: 1 },
        { id: 2, name: "Refrigerante", price: 20, qty: 1 },
      ],
      pagamentos: [
        { metodo: "dinheiro", valor: 30, recebido: 30, troco: 0 },
        { metodo: "pix", valor: 23, recebido: 23, troco: 0 },
      ],
    };

    const { venda, itens, pagamentos } = mapearVendaParaLinhas(sale);

    expect(venda).toEqual({
      id: "v1",
      comanda: "12",
      mesa: null,
      subtotal: 50,
      taxa_servico: true,
      valor_taxa: 5,
      valor_ajuste: -2,
      total: 53,
      cashier: "Maria",
      cliente_id: null,
      at: "2026-07-04T12:00:00.000Z",
    });

    expect(itens).toEqual([
      { venda_id: "v1", product_id: 1, nome: "Hambúrguer", preco: 30, qtd: 1, cancelado: false, motivo_cancelamento: null, cancelado_por: null, composicao: null },
      { venda_id: "v1", product_id: 2, nome: "Refrigerante", preco: 20, qtd: 1, cancelado: false, motivo_cancelamento: null, cancelado_por: null, composicao: null },
    ]);

    expect(pagamentos).toEqual([
      { venda_id: "v1", metodo: "dinheiro", valor: 30 },
      { venda_id: "v1", metodo: "pix", valor: 23 },
    ]);
  });

  it("venda sem pagamentos (array vazio) não gera linhas de pagamento", () => {
    const sale = { id: "v2", total: 10, items: [{ id: 1, name: "Água", price: 5, qty: 2 }], pagamentos: [] };
    const { pagamentos } = mapearVendaParaLinhas(sale);

    expect(pagamentos).toEqual([]);
  });

  it("item sem qty assume 1", () => {
    const sale = { id: "v3", total: 15, items: [{ id: 3, name: "Suco", price: 15 }], pagamentos: [{ metodo: "pix", valor: 15 }] };
    const { itens } = mapearVendaParaLinhas(sale);

    expect(itens[0].qtd).toBe(1);
  });

  it("item cancelado com motivo e responsável é preservado (não é ignorado)", () => {
    const sale = {
      id: "v4",
      total: 0,
      items: [{ id: 4, name: "Pizza", price: 40, qty: 1, cancelado: true, motivoCancelamento: "Pedido errado", canceladoPor: "joao" }],
      pagamentos: [],
    };
    const { itens } = mapearVendaParaLinhas(sale);

    expect(itens).toEqual([
      { venda_id: "v4", product_id: 4, nome: "Pizza", preco: 40, qtd: 1, cancelado: true, motivo_cancelamento: "Pedido errado", cancelado_por: "joao", composicao: null, cancelamento_autorizado_por: null },
    ]);
  });

  it("preserva valores decimais em preço, quantidade e pagamento", () => {
    const sale = {
      id: "v5",
      total: 26.25,
      items: [{ id: 5, name: "Carne (kg)", price: 45.9, qty: 0.5 }],
      pagamentos: [{ metodo: "credito", valor: 22.95 }],
    };
    const { itens, pagamentos } = mapearVendaParaLinhas(sale);

    expect(itens[0].preco).toBeCloseTo(45.9, 5);
    expect(itens[0].qtd).toBeCloseTo(0.5, 5);
    expect(pagamentos[0].valor).toBeCloseTo(22.95, 5);
  });

  // Ajuste da rodada 291. O banco passou a recusar valor e quantidade que não são
  // número (20270411), e venda paga não pode ser recusada. O item vem da comanda, que
  // é texto do banco: uma quantidade "NaN" gravada nela pela API saía daqui crua.
  const NAO_SAO_NUMERO = ["NaN", "Infinity", "-Infinity", "1e400", "9e131071", "abc", NaN, Infinity, -Infinity, {}];

  it.each(NAO_SAO_NUMERO)("nenhum valor nem quantidade sai do app sem ser número: %s", (lixo) => {
    const linhas = mapearVendaParaLinhas({
      id: "v6", subtotal: lixo, valorTaxa: lixo, valorAjuste: lixo, total: lixo,
      items: [{ id: 5, name: "Carne", price: lixo, qty: lixo }], pagamentos: [{ metodo: "dinheiro", valor: lixo }],
    });
    // Como o banco recebe: o JSON troca NaN e infinito por nulo.
    const { venda, itens: [item], pagamentos: [pagamento] } = JSON.parse(JSON.stringify(linhas));
    const numeros = [venda.subtotal, venda.valor_taxa, venda.valor_ajuste, venda.total, item.preco, item.qtd, pagamento.valor];
    expect(numeros).toEqual([0, 0, 0, 0, 0, 1, 0]);
  });

  it("quantidade em texto que é número continua valendo", () => {
    const { itens } = mapearVendaParaLinhas({ id: "v7", items: [{ name: "Carne", price: "45.9", qty: "0.5" }], pagamentos: [] });
    expect(itens[0]).toMatchObject({ preco: 45.9, qtd: 0.5 });
  });
});

// TD038 (rodada 206): o item leva a parte do combo que a conta do estoque usa
// (venda_itens.composicao, 20270206). Antes a linha guardava só o produto, e a
// venda relida do banco devolvia no cancelamento só o principal do combo.
describe("composição do item na ida e na volta (TD038)", () => {
  const comCombo = {
    id: "vc", total: 50, at: "2026-12-18T12:00:00.000Z", pagamentos: [],
    items: [
      { id: 101, name: "Combo Casal", price: 50, qty: 2, combo: {
        comboId: "c1",
        subprodutos: [{ id: "s1", nome: "Batata", quantidade: 1, controla_estoque: true }],
        produtos: [{ id: 102, nome: "Refrigerante", quantidade: 2 }],
        escolhas: [{ produtoId: 103, nome: "Cheddar", qtd: 1, preco: 4, grupoId: "g1", regra: "soma" }],
      } },
      { id: 104, name: "Água", price: 5, qty: 1 },
    ],
  };

  it("a gravação manda a composição do combo e null no item sem combo", () => {
    const { itens } = mapearVendaParaLinhas(comCombo);
    expect(itens[0].composicao).toEqual({
      produtos: [{ id: 102, quantidade: 2, nome: "Refrigerante" }],
      escolhas: [{ produtoId: 103, qtd: 1, nome: "Cheddar" }],
    });
    expect(itens[1].composicao).toBeNull();
  });

  it("a leitura devolve o combo com produtos e escolhas, e a conta do estoque é a mesma da venda", () => {
    const relida = montarVendaLegada(mapearVendaParaLinhas(comCombo));
    expect(relida.items[0].combo).toEqual({
      produtos: [{ id: 102, quantidade: 2, nome: "Refrigerante" }],
      escolhas: [{ produtoId: 103, qtd: 1, nome: "Cheddar" }],
    });
    expect(estoqueDaVenda(relida.items)).toEqual(estoqueDaVenda(comCombo.items));
  });

  // Revisão da rodada 206: o spec cita combo cancelado dentro da comanda e
  // combo flexível (sem produto principal) como casos de borda; a ida e a
  // volta pelo JSON do banco precisa dar a mesma conta do estoque da venda.
  it("combo cancelado dentro da comanda e combo flexível dão a mesma conta do estoque depois de relidos", () => {
    const venda = {
      id: "vf", total: 80, at: "2026-12-18T12:00:00.000Z", pagamentos: [],
      items: [
        { id: 101, name: "Combo Casal", price: 50, qty: 3, combo: {
          produtos: [{ id: 102, nome: "Refrigerante", quantidade: 2 }],
          escolhas: [{ produtoId: 103, nome: "Cheddar", qtd: 1 }],
        } },
        { id: 101, name: "Combo Casal", price: 50, qty: 1, cancelado: true, motivoCancelamento: "pediu errado", combo: {
          produtos: [{ id: 102, nome: "Refrigerante", quantidade: 2 }],
          escolhas: [{ produtoId: 103, nome: "Cheddar", qtd: 1 }],
        } },
        { id: null, name: "Monte seu combo", price: 30, qty: 2, combo: {
          produtos: [{ id: 105, nome: "Suco", quantidade: 1 }],
          escolhas: [{ produtoId: 106, nome: "Pão de queijo", qtd: 2 }],
        } },
      ],
    };
    const relida = montarVendaLegada(JSON.parse(JSON.stringify(mapearVendaParaLinhas(venda))));
    expect(estoqueDaVenda(relida.items)).toEqual(estoqueDaVenda(venda.items));
    // No combo flexível (sem id), o produto fixo e as escolhas baixam, na venda
    // e na relida (rodada 331, TD088: até ela, só as escolhas baixavam).
    expect(estoqueDaVenda(relida.items)).toEqual({ 101: 3, 102: 6, 103: 3, 105: 2, 106: 4 });
  });

  it("item sem composição (venda antiga ou sem combo) volta sem combo, como antes", () => {
    const relida = montarVendaLegada({
      venda: { id: "va", total: 10, at: "2026-12-18T12:00:00.000Z" },
      itens: [
        { venda_id: "va", product_id: 1, nome: "X", preco: 10, qtd: 1, composicao: null },
        { venda_id: "va", product_id: 2, nome: "Y", preco: 5, qtd: 1 },
      ],
      pagamentos: [],
    });
    expect(relida.items[0]).not.toHaveProperty("combo");
    expect(relida.items[1]).not.toHaveProperty("combo");
  });
});

// TD041 (rodada 215): o item cancelado com a senha do gerente leva para a
// venda quem autorizou (venda_itens.cancelamento_autorizado_por, 20270217).
// Antes a venda guardava o motivo e quem cancelou, e o nome do gerente ficava
// só no arquivo da comanda.
describe("quem autorizou o item cancelado, na ida e na volta (TD041)", () => {
  const comCancelado = {
    id: "vq", total: 30, at: "2026-12-19T12:00:00.000Z", pagamentos: [],
    items: [
      { id: 1, name: "Cerveja", price: 10, qty: 3, uid: "u1" },
      { id: 2, name: "Batata", price: 20, qty: 1, uid: "u2", cancelado: true, motivoCancelamento: "cliente desistiu",
        canceladoPor: "Carla", autorizadoPor: "Gil Gerente", canceladoEm: "2026-12-19T11:50:00.000Z" },
    ],
  };

  it("a gravação manda quem autorizou no item cancelado", () => {
    const { itens } = mapearVendaParaLinhas(comCancelado);
    expect(itens[1]).toMatchObject({ cancelado: true, motivo_cancelamento: "cliente desistiu", cancelado_por: "Carla", cancelamento_autorizado_por: "Gil Gerente" });
  });

  it("o item ativo não leva a chave, nem se trouxer o nome por engano", () => {
    const { itens } = mapearVendaParaLinhas({ ...comCancelado, items: [{ ...comCancelado.items[0], autorizadoPor: "Gil Gerente" }] });
    expect(itens[0]).not.toHaveProperty("cancelamento_autorizado_por");
  });

  it("item cancelado pelo caminho de antes, sem quem autorizou, manda nulo", () => {
    const { itens } = mapearVendaParaLinhas({ ...comCancelado, items: [{ ...comCancelado.items[1], autorizadoPor: undefined }] });
    expect(itens[0].cancelamento_autorizado_por).toBeNull();
  });

  it("a leitura devolve quem autorizou no item cancelado, como a comanda guardava", () => {
    const relida = montarVendaLegada(JSON.parse(JSON.stringify(mapearVendaParaLinhas(comCancelado))));
    expect(relida.items[1]).toMatchObject({ cancelado: true, motivoCancelamento: "cliente desistiu", canceladoPor: "Carla", autorizadoPor: "Gil Gerente" });
    expect(relida.items[0]).not.toHaveProperty("autorizadoPor");
  });

  it("venda antiga, sem a coluna, volta sem quem autorizou, sem inventar ninguém", () => {
    const relida = montarVendaLegada({
      venda: { id: "va", total: 0, at: "2026-12-18T12:00:00.000Z" },
      itens: [{ venda_id: "va", product_id: 2, nome: "Batata", preco: 20, qtd: 1, cancelado: true, motivo_cancelamento: "x", cancelado_por: "Carla" }],
      pagamentos: [],
    });
    expect(relida.items[0]).not.toHaveProperty("autorizadoPor");
  });
});

describe("montarVendaLegada (ida e volta com mapearVendaParaLinhas)", () => {
  // Nota: `ajuste` (descritor bruto do checkout) e `recebido`/`troco`
  // por pagamento não sobrevivem ao schema novo — nenhum consumidor
  // de `sales` os lê depois de finalizada a venda, então os objetos
  // originais aqui só incluem os campos que de fato persistem.
  //
  // `origem` (20261210) entra na volta e não na ida: quem grava por este
  // caminho é a frente de caixa, e o valor vem do DEFAULT da coluna. A
  // venda de delivery nasce por outro caminho (a RPC
  // registrar_venda_delivery), que marca 'delivery' no servidor.

  it("venda completa (itens + split de pagamento) volta equivalente ao original", () => {
    const original = {
      id: "vr1",
      comanda: "12",
      mesa: null,
      subtotal: 50,
      taxaServico: true,
      valorTaxa: 5,
      valorAjuste: -2,
      total: 53,
      cashier: "Maria",
      clienteId: null,
      origem: "pdv",
      at: "2026-07-04T12:00:00.000Z",
      items: [
        { id: 1, name: "Hambúrguer", price: 30, qty: 1, cancelado: false, motivoCancelamento: null, canceladoPor: null },
        { id: 2, name: "Refrigerante", price: 20, qty: 1, cancelado: false, motivoCancelamento: null, canceladoPor: null },
      ],
      pagamentos: [
        { metodo: "dinheiro", valor: 30 },
        { metodo: "pix", valor: 23 },
      ],
    };

    const reconstruida = montarVendaLegada(mapearVendaParaLinhas(original));

    expect(reconstruida).toEqual(original);
  });

  it("venda sem pagamentos volta com pagamentos: [] (equivalente ao original)", () => {
    const original = {
      id: "vr2",
      comanda: null,
      mesa: null,
      subtotal: 10,
      taxaServico: false,
      valorTaxa: 0,
      valorAjuste: 0,
      total: 10,
      cashier: null,
      clienteId: null,
      origem: "pdv",
      at: "2026-07-04T12:00:00.000Z",
      items: [
        { id: 1, name: "Água", price: 5, qty: 2, cancelado: false, motivoCancelamento: null, canceladoPor: null },
      ],
      pagamentos: [],
    };

    const reconstruida = montarVendaLegada(mapearVendaParaLinhas(original));

    expect(reconstruida).toEqual(original);
  });

  it("item cancelado com motivo e responsável volta equivalente ao original", () => {
    const original = {
      id: "vr3",
      comanda: "8",
      mesa: null,
      subtotal: 0,
      taxaServico: false,
      valorTaxa: 0,
      valorAjuste: 0,
      total: 0,
      cashier: "joao",
      clienteId: null,
      origem: "pdv",
      at: "2026-07-04T12:00:00.000Z",
      items: [
        { id: 4, name: "Pizza", price: 40, qty: 1, cancelado: true, motivoCancelamento: "Pedido errado", canceladoPor: "joao" },
      ],
      pagamentos: [],
    };

    const reconstruida = montarVendaLegada(mapearVendaParaLinhas(original));

    expect(reconstruida).toEqual(original);
  });

  it("venda de delivery lida do banco volta marcada como delivery", () => {
    // Quem grava esta linha é a RPC registrar_venda_delivery (20261210);
    // aqui só garantimos que a leitura não a transforma em venda de balcão,
    // que faria o relatório somar tudo do lado errado.
    const venda = { id: "vd1", total: 40, cashier: null, at: "2026-07-04T12:00:00.000Z", origem: "delivery" };
    expect(montarVendaLegada({ venda, itens: [], pagamentos: [] }).origem).toBe("delivery");
  });

  it("origem desconhecida não vira uma terceira categoria", () => {
    const venda = { id: "vd2", total: 40, at: "2026-07-04T12:00:00.000Z", origem: "ifood" };
    expect(montarVendaLegada({ venda, itens: [], pagamentos: [] }).origem).toBe("pdv");
  });

  it("preserva o vínculo com o cliente (F010) na ida e volta", () => {
    const original = {
      id: "vr4",
      comanda: "9",
      mesa: null,
      subtotal: 30,
      taxaServico: false,
      valorTaxa: 0,
      valorAjuste: 0,
      total: 30,
      cashier: "joao",
      clienteId: "cli-123",
      origem: "pdv",
      at: "2026-07-04T12:00:00.000Z",
      items: [
        { id: 1, name: "Suco", price: 30, qty: 1, cancelado: false, motivoCancelamento: null, canceladoPor: null },
      ],
      pagamentos: [{ metodo: "fiado", valor: 30 }],
    };

    const reconstruida = montarVendaLegada(mapearVendaParaLinhas(original));

    expect(reconstruida).toEqual(original);
  });

  // TD009 etapa 3 — o cancelamento saiu do blob de `sales` e virou coluna em
  // `vendas`. Sem estes campos na volta, a venda cancelada reaparecia no
  // relatório depois de um F5: as telas filtram `cancelada` no cliente, e o
  // filtro não tinha o que ler.
  it("venda cancelada volta com o cancelamento no shape legado", () => {
    const reconstruida = montarVendaLegada({
      venda: {
        id: "vc1",
        comanda: "9",
        subtotal: 40,
        total: 40,
        at: "2026-09-10T18:00:00.000Z",
        cancelada: true,
        motivo_cancelamento: "cliente desistiu",
        cancelada_por: "Maria",
        cancelada_em: "2026-09-10T18:05:00.000Z",
      },
      itens: [],
      pagamentos: [],
    });

    expect(reconstruida).toMatchObject({
      cancelada: true,
      motivoCancelamento: "cliente desistiu",
      canceladaPor: "Maria",
      canceladaEm: "2026-09-10T18:05:00.000Z",
    });
  });

  it("venda normal não ganha campos de cancelamento (shape legado intacto)", () => {
    const reconstruida = montarVendaLegada({
      venda: { id: "vn1", comanda: "9", subtotal: 40, total: 40, at: "2026-09-10T18:00:00.000Z", cancelada: false },
      itens: [],
      pagamentos: [],
    });

    expect(reconstruida).not.toHaveProperty("cancelada");
    expect(reconstruida).not.toHaveProperty("canceladaPor");
  });
});

describe("persistirVendaNormalizada (venda inteira ou nada, rodada 0.3)", () => {
  // Fake client: registra cada chamada de RPC e devolve o { data, error }
  // configurado. Espelha o supabase-js: NÃO lança em erro de RLS/constraint,
  // resolve com { error }. Um valor-função simula o client lançando (rede).
  const fakeClient = (resposta = { data: "gravada", error: null }) => {
    const calls = [];
    return {
      calls,
      rpc(nome, args) {
        calls.push({ nome, args });
        if (typeof resposta === "function") return resposta(args);
        return Promise.resolve(resposta);
      },
      from() { throw new Error("a venda não pode mais ser gravada em inserts soltos"); },
    };
  };

  const saleBase = {
    id: "vp1",
    comanda: "5",
    total: 30,
    items: [{ id: 1, name: "Café", price: 15, qty: 2 }],
    pagamentos: [{ metodo: "pix", valor: 30 }],
  };

  it("sucesso: uma chamada só, com cabeçalho, itens e pagamentos juntos", async () => {
    const client = fakeClient();
    const onFalha = vi.fn();

    const res = await persistirVendaNormalizada(client, saleBase, { onFalha });

    expect(res).toEqual({ ok: true, jaExistia: false, cabecalhoGravado: true, falhas: [] });
    expect(onFalha).not.toHaveBeenCalled();
    expect(client.calls).toHaveLength(1);
    const { nome, args } = client.calls[0];
    expect(nome).toBe("registrar_venda_completa");
    expect(args.p_venda).toMatchObject({ id: "vp1", comanda: "5", total: 30 });
    expect(args.p_itens).toEqual([expect.objectContaining({ product_id: 1, nome: "Café", preco: 15, qtd: 2 })]);
    expect(args.p_pagamentos).toEqual([expect.objectContaining({ metodo: "pix", valor: 30 })]);
  });

  it("venda que já existe é idempotente: ok, sem alarme", async () => {
    // reenvio da fila, StrictMode, clique duplo, resposta perdida
    const client = fakeClient({ data: "ja_existia", error: null });
    const onFalha = vi.fn();

    const res = await persistirVendaNormalizada(client, saleBase, { onFalha });

    // jaExistia impede o reenvio offline de reemitir venda.finalizada (ADR-013)
    expect(res).toEqual({ ok: true, jaExistia: true, cabecalhoGravado: true, falhas: [] });
    expect(onFalha).not.toHaveBeenCalled();
  });

  it("qualquer erro do banco: nada foi gravado, então cabecalhoGravado é false", async () => {
    // A transação desfaz tudo, inclusive o cabeçalho. É isso que deixa o
    // addSale desfazer o otimista ou mandar para a fila sem medo de duplicar.
    const erro = { code: "42501", message: "RLS: new row violates policy" };
    const client = fakeClient({ data: null, error: erro });
    const onFalha = vi.fn();

    const res = await persistirVendaNormalizada(client, saleBase, { onFalha });

    expect(res.ok).toBe(false);
    expect(res.cabecalhoGravado).toBe(false);
    expect(res.falhas).toEqual([{ etapa: "vendas", error: erro }]);
    expect(onFalha).toHaveBeenCalledWith({ etapa: "vendas", error: erro, venda_id: "vp1" });
  });

  it("client lançando de fato (rede) vira falha excecao, sem cabeçalho, e NUNCA propaga", async () => {
    const client = fakeClient(() => Promise.reject(new Error("network down")));
    const onFalha = vi.fn();

    let lancou = false;
    let res;
    try {
      res = await persistirVendaNormalizada(client, saleBase, { onFalha });
    } catch {
      lancou = true;
    }

    expect(lancou).toBe(false);
    expect(res.ok).toBe(false);
    expect(res.cabecalhoGravado).toBe(false);
    expect(res.falhas[0].etapa).toBe("excecao");
    expect(onFalha).toHaveBeenCalled();
  });

  it("onFalha que lança não quebra a persistência (trilha é isolada)", async () => {
    const client = fakeClient({ data: null, error: { code: "42501" } });

    const res = await persistirVendaNormalizada(client, saleBase, {
      onFalha: () => { throw new Error("trilha quebrou"); },
    });

    expect(res.ok).toBe(false);
    expect(res.falhas).toHaveLength(1);
  });

  it("venda sem itens nem pagamentos vai com listas vazias", async () => {
    const client = fakeClient();

    const res = await persistirVendaNormalizada(client, { id: "vp9", total: 0, items: [], pagamentos: [] });

    expect(res.ok).toBe(true);
    expect(client.calls[0].args.p_itens).toEqual([]);
    expect(client.calls[0].args.p_pagamentos).toEqual([]);
  });
});

// Refatoração 4.7: a mesma conta nos relatórios do computador, no resumo do
// celular e na tela do garçom.
describe("ticketMedio", () => {
  it("divide o total pelo número de vendas", () => {
    expect(ticketMedio(150, 3)).toBe(50);
  });

  it("sem venda no período é zero, nunca NaN na tela", () => {
    expect(ticketMedio(0, 0)).toBe(0);
    expect(ticketMedio(100, undefined)).toBe(0);
  });
});
