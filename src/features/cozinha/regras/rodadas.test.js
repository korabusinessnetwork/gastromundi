// Rodada 251: a cozinha por rodada. As contas puras: o que cada cartão mostra,
// em que coluna, e a soma do que há para fazer.
import { describe, it, expect } from "vitest";
import {
  chaveDoItem, quantidadeDoItem, rodadasDaComanda, comARespostaDoBanco, comAMudancaAoVivo, porSituacao, totalAFazer, escolhasNoTexto, horaDaChegada, nomeDaRodada,
} from "./rodadas";

const T = (hhmm) => `2026-12-22T${hhmm}:00.000Z`;
const HAMBURGUER = { uid: "a", id: 1, name: "Hambúrguer da casa", qty: 1, launched_at: T("20:00") };
const BATATA = { uid: "b", id: 7, name: "Batata frita", qty: 2, obs: ["sem sal"], launched_at: T("20:40") };
const comanda = (campos) => ({
  id: "c1", comanda: "5", mesa: "3", status_cozinha: "aguardando", created_at: T("19:50"), em_preparo_em: null, pronto_em: null,
  items: [HAMBURGUER, BATATA], ...campos,
});
const rodada = (n, situacao, itens, campos = {}) => ({ n, situacao, chegou_em: T("20:00"), itens, ...campos });

describe("a chave e a quantidade do item, como o banco lê (cozinha_itens_da_comanda)", () => {
  it("a chave é o uid; sem uid, a posição na lista inteira", () => {
    expect(chaveDoItem({ uid: "a" }, 3)).toBe("a");
    expect(chaveDoItem({ name: "Água" }, 3)).toBe("#3");
    expect(chaveDoItem({ uid: "" }, 0)).toBe("#0");
  });

  it("sem quantidade é 1; o zero não conta; peso continua peso", () => {
    expect([{}, { qty: null }, { qty: 2 }, { qty: "3" }, { qty: 0 }, { qty: 0.35 }, { qty: "x" }].map(quantidadeDoItem))
      .toEqual([1, 1, 2, 3, 0, 0.35, 1]);
    // Três casas, como no banco: o que ele não conta não vira um cartão sem saída.
    expect([{ qty: 0.1 + 0.2 }, { qty: 0.0004 }, { qty: `2.${"0".repeat(20000)}1` }].map(quantidadeDoItem)).toEqual([0.3, 0, 2]);
  });
});

describe("rodadasDaComanda", () => {
  it("o defeito: a comanda pronta que pediu mais mostra o item novo em Aguardando, sozinho no cartão", () => {
    const [primeira, segunda] = rodadasDaComanda(comanda({
      status_cozinha: "aguardando",
      cozinha_rodadas: [
        rodada(1, "pronto", { a: 1 }, { em_preparo_em: T("20:05"), pronto_em: T("20:15") }),
        rodada(2, "aguardando", { b: 2 }, { chegou_em: T("20:41") }),
      ],
    }));
    expect(primeira).toMatchObject({ id: "c1", n: 1, status_cozinha: "pronto", created_at: T("20:00"), pronto_em: T("20:15") });
    expect(primeira.items).toEqual([HAMBURGUER]);
    expect(segunda).toMatchObject({ id: "c1", comanda: "5", mesa: "3", n: 2, status_cozinha: "aguardando", created_at: T("20:41"), em_preparo_em: null });
    expect(segunda.items).toEqual([BATATA]);
    expect(primeira.chave).not.toBe(segunda.chave);
  });

  it("o mesmo item em duas rodadas mostra em cada cartão só a parte dela", () => {
    const rodadas = rodadasDaComanda(comanda({
      items: [{ ...BATATA, qty: 5 }],
      cozinha_rodadas: [rodada(1, "pronto", { b: 2 }), rodada(2, "aguardando", { b: 3 })],
    }));
    expect(rodadas.map((r) => [r.status_cozinha, r.items[0].qty])).toEqual([["pronto", 2], ["aguardando", 3]]);
  });

  it("item cancelado sai do cartão, e a rodada sem item nenhum some", () => {
    const rodadas = rodadasDaComanda(comanda({
      items: [{ ...HAMBURGUER, cancelado: true }, BATATA],
      cozinha_rodadas: [rodada(1, "em_preparo", { a: 1 }), rodada(2, "aguardando", { b: 2 })],
    }));
    expect(rodadas).toHaveLength(1);
    expect(rodadas[0]).toMatchObject({ n: 2, items: [BATATA] });
  });

  it("item sem uid é achado pela posição, contando os cancelados", () => {
    const [r] = rodadasDaComanda(comanda({
      items: [{ name: "Água", qty: 1, cancelado: true }, { name: "Café", qty: 2 }],
      cozinha_rodadas: [rodada(1, "em_preparo", { "#1": 2 })],
    }));
    expect(r.items).toEqual([{ name: "Café", qty: 2 }]);
  });

  it("o que nenhuma rodada tem aparece em Aguardando, como a próxima", () => {
    const rodadas = rodadasDaComanda(comanda({
      items: [HAMBURGUER, { ...BATATA, qty: 3 }],
      cozinha_rodadas: [rodada(1, "pronto", { a: 1 }), rodada(2, "pronto", { b: 1 })],
    }));
    expect(rodadas).toHaveLength(3);
    expect(rodadas[2]).toMatchObject({ n: 3, status_cozinha: "aguardando", created_at: T("20:40") });
    expect(rodadas[2].items).toEqual([{ ...BATATA, qty: 2 }]);
  });

  it("a quantidade que sobrou numa rodada além do que a comanda tem não aparece", () => {
    const rodadas = rodadasDaComanda(comanda({
      items: [{ ...BATATA, qty: 2 }],
      cozinha_rodadas: [rodada(1, "aguardando", { b: 3 }), rodada(2, "pronto", { b: 1 })],
    }));
    expect(rodadas.map((r) => [r.n, r.items[0].qty])).toEqual([[1, 1], [2, 1]]);
  });

  it.each([undefined, null])("sem as rodadas no banco (%s) é um cartão por comanda, como antes", (cozinha_rodadas) => {
    const c = comanda({ status_cozinha: "em_preparo", em_preparo_em: T("20:10"), cozinha_rodadas });
    const rodadas = rodadasDaComanda(c);
    expect(rodadas).toHaveLength(1);
    expect(rodadas[0]).toMatchObject({ id: "c1", status_cozinha: "em_preparo", created_at: T("19:50"), em_preparo_em: T("20:10"), porRodada: false });
    expect(rodadas[0].items).toEqual([HAMBURGUER, BATATA]);
    // Sem situação gravada, está aguardando (refatoração 4.8).
    expect(rodadasDaComanda(comanda({ status_cozinha: null, cozinha_rodadas }))[0].status_cozinha).toBe("aguardando");
  });

  describe("o que o cadastro diz que não vai para a cozinha preparar", () => {
    const chopp = (uid, campos = {}) => ({ uid, id: 90, name: "Chopp", qty: 1, produzivel: false, ...campos });

    it("lançado depois, não vira cartão nem muda a coluna da comanda", () => {
      const rodadas = rodadasDaComanda(comanda({
        items: [HAMBURGUER, ...[1, 2, 3, 4].map((n) => chopp(`z${n}`, { launched_at: T(`21:0${n}`) }))],
        cozinha_rodadas: [rodada(1, "pronto", { a: 1 })],
      }));
      expect(rodadas.map((r) => [r.status_cozinha, r.items])).toEqual([["pronto", [HAMBURGUER]]]);
    });

    it("lançado junto com o prato, aparece no cartão dele, e só ali", () => {
      const junto = chopp("z1", { launched_at: BATATA.launched_at });
      const rodadas = rodadasDaComanda(comanda({
        items: [HAMBURGUER, junto, BATATA],
        cozinha_rodadas: [rodada(1, "pronto", { a: 1, b: 1 }), rodada(2, "aguardando", { b: 1 })],
      }));
      expect(rodadas.map((r) => r.items.map((i) => i.name))).toEqual([["Hambúrguer da casa", "Batata frita", "Chopp"], ["Batata frita"]]);
    });

    it("sem hora de lançamento em nenhum dos dois, vai no cartão do prato que também não tem", () => {
      const rodadas = rodadasDaComanda(comanda({
        items: [{ name: "Prato", qty: 1 }, chopp(undefined), { ...BATATA }],
        cozinha_rodadas: [rodada(1, "pronto", { b: 2 }), rodada(2, "aguardando", { "#0": 1 })],
      }));
      expect(rodadas.map((r) => r.items.map((i) => i.name))).toEqual([["Batata frita"], ["Prato", "Chopp"]]);
    });

    // Quem lança regravava o prato com a resposta desligada, e ele sumia da fila.
    it("o que já está numa rodada continua nela, e conta no total", () => {
      const rodadas = rodadasDaComanda(comanda({
        items: [HAMBURGUER, { ...BATATA, qty: 3, produzivel: false }],
        cozinha_rodadas: [rodada(1, "pronto", { a: 1 }), rodada(2, "aguardando", { b: 2 })],
      }));
      expect(rodadas.map((r) => [r.n, r.status_cozinha, r.items.map((i) => [i.name, i.qty])]))
        .toEqual([[1, "pronto", [["Hambúrguer da casa", 1]]], [2, "aguardando", [["Batata frita", 2]]], [3, "aguardando", [["Batata frita", 1]]]]);
      expect(totalAFazer(rodadas).map((p) => [p.nome, p.qtd])).toEqual([["Batata frita", 3]]);
      // A via de produção do cartão usa a mesma resposta.
      expect(rodadas[1].items[0].produzivel).toBe(true);
    });

    it("a comanda só de bebida não tem cartão; sem as rodadas no banco, tem, como antes", () => {
      expect(rodadasDaComanda(comanda({ items: [chopp("z1")], cozinha_rodadas: [] }))).toEqual([]);
      expect(rodadasDaComanda(comanda({ items: [chopp("z1")] }))).toHaveLength(1);
    });
  });

  it("comanda vazia, ou só com cancelados, não vira cartão", () => {
    expect(rodadasDaComanda(comanda({ items: [] }))).toEqual([]);
    expect(rodadasDaComanda(comanda({ items: [{ ...BATATA, cancelado: true }] }))).toEqual([]);
    expect(rodadasDaComanda(comanda({ items: null, cozinha_rodadas: [] }))).toEqual([]);
  });
});

describe("comARespostaDoBanco: a resposta de um avanço na comanda que está na tela", () => {
  const naTela = comanda({ cozinha_rodadas: [rodada(1, "aguardando", { a: 1 }), rodada(2, "em_preparo", { b: 2 })], lido_em: T("20:50") });
  const resposta = { moveu: true, situacao: "em_preparo", items: [HAMBURGUER], cozinha_rodadas: [rodada(1, "em_preparo", { a: 1 }), rodada(2, "em_preparo", {})], lido_em: T("20:51") };

  it("troca os itens e as rodadas juntos, e guarda a hora", () => {
    expect(comARespostaDoBanco(naTela, naTela, resposta)).toEqual({ ...naTela, items: resposta.items, cozinha_rodadas: resposta.cozinha_rodadas, lido_em: T("20:51") });
  });

  it("fica com a da tela quando o tempo real trouxe algo mais novo, com a hora escrita de outro jeito", () => {
    expect(comARespostaDoBanco(naTela, naTela, { ...resposta, lido_em: "2026-12-22T20:49:59.999123+00:00" })).toBe(naTela);
    expect(comARespostaDoBanco(naTela, naTela, { ...resposta, lido_em: "2026-12-22T17:50:00.000001-03:00" })).not.toBe(naTela);
  });

  it("sem a hora na tela, fica com a dela só se ela mudou depois do toque", () => {
    const semHora = { ...naTela, lido_em: undefined };
    expect(comARespostaDoBanco(semHora, semHora, resposta).items).toEqual([HAMBURGUER]);
    expect(comARespostaDoBanco(semHora, naTela, resposta)).toBe(semHora);
  });

  it("sem os itens na resposta, não troca nada: as rodadas sozinhas mostrariam item cancelado como novo", () => {
    expect(comARespostaDoBanco(naTela, naTela, { ...resposta, items: undefined })).toBe(naTela);
  });
});

describe("comAMudancaAoVivo: o que o tempo real traz para a comanda que está na tela", () => {
  const naTela = comanda({ lido_em: T("20:50") });
  const nova = { id: naTela.id, mesa: "9", items: [HAMBURGUER], cozinha_rodadas: [rodada(1, "aguardando", { a: 1 })] };

  it("vale a mudança, e a coluna que não veio fica como estava", () => {
    expect(comAMudancaAoVivo(naTela, nova, T("20:51"))).toEqual({ ...naTela, ...nova, lido_em: T("20:51") });
    expect(comAMudancaAoVivo(naTela, { id: naTela.id, mesa: "9" }, T("20:51")).items).toBe(naTela.items);
    expect(comAMudancaAoVivo(undefined, nova, T("20:51"))).toEqual({ ...nova, lido_em: T("20:51") });
    expect(comAMudancaAoVivo(naTela, nova, undefined).items).toBe(nova.items);
  });

  it("a que se atrasou não desfaz os itens nem as rodadas de uma resposta mais nova", () => {
    expect(comAMudancaAoVivo(naTela, nova, T("20:49"))).toEqual({ ...naTela, mesa: "9" });
  });
});

describe("nomeDaRodada e horaDaChegada", () => {
  it("a primeira não precisa de nome; da segunda em diante, sim", () => {
    expect(nomeDaRodada({ n: 1 })).toBe("");
    expect(nomeDaRodada({ n: 2 })).toBe("2ª rodada");
  });

  it("diz a hora no fuso do estabelecimento, e a data quando foi em outro dia", () => {
    expect(horaDaChegada(T("23:14"), T("23:40"))).toBe("chegou às 20:14");
    expect(horaDaChegada(T("23:14"), "2026-12-23T15:00:00.000Z")).toBe("chegou em 22/12, às 20:14");
    expect(horaDaChegada(null)).toBe("");
  });
});

describe("porSituacao", () => {
  it("na fila e no preparo o mais antigo primeiro; prontos, o mais recente", () => {
    const r = (chave, status_cozinha, created_at, extra = {}) => ({ chave, status_cozinha, created_at, em_preparo_em: null, pronto_em: null, ...extra });
    const grupos = porSituacao([
      r("f2", "aguardando", T("20:30")), r("f1", "aguardando", T("20:10")),
      r("p2", "em_preparo", T("20:00"), { em_preparo_em: T("20:20") }), r("p1", "em_preparo", T("20:05"), { em_preparo_em: T("20:10") }),
      r("o1", "pronto", T("19:00"), { pronto_em: T("20:01") }), r("o2", "pronto", T("19:10"), { pronto_em: T("20:09") }),
    ]);
    expect(Object.values(grupos).map((g) => g.map((x) => x.chave))).toEqual([["f1", "f2"], ["p1", "p2"], ["o2", "o1"]]);
  });
});

describe("escolhasNoTexto", () => {
  it("lista as escolhas do item da casa, com a quantidade quando passa de uma", () => {
    expect(escolhasNoTexto({ combo: { escolhas: [{ nome: "Coxinha", qtd: 25 }, { nome: "Kibe", qtd: 1 }] } })).toBe("25x Coxinha, Kibe");
    expect(escolhasNoTexto({ name: "Prato" })).toBe("");
  });
});

describe("totalAFazer", () => {
  const cartao = (status_cozinha, ...items) => ({ status_cozinha, items });
  const pizza = (qty, ...sabores) => ({ id: 30, name: "Pizza grande", qty, combo: { escolhas: sabores.map((nome) => ({ produtoId: nome, nome, qtd: 1 })) } });

  it("soma por produto o que está na fila e em preparo de todas as comandas, maior primeiro", () => {
    expect(totalAFazer([
      cartao("aguardando", { ...BATATA, qty: 2 }, { ...HAMBURGUER, qty: 3 }),
      cartao("em_preparo", { ...HAMBURGUER, qty: 5 }, { ...BATATA, qty: 3 }),
      cartao("pronto", { ...HAMBURGUER, qty: 9 }),
    ])).toEqual([
      { chave: "produto:1", nome: "Hambúrguer da casa", qtd: 8, detalhes: [] },
      { chave: "produto:7", nome: "Batata frita", qtd: 5, detalhes: [] },
    ]);
  });

  it("na mesma quantidade, em ordem alfabética, para a lista não pular de lugar", () => {
    expect(totalAFazer([cartao("aguardando", { id: 2, name: "Suco" }, { id: 3, name: "Água" })]).map((p) => p.nome)).toEqual(["Água", "Suco"]);
  });

  it("o produto com escolha soma no mesmo produto e diz quantos de cada escolha", () => {
    expect(totalAFazer([
      cartao("aguardando", pizza(1, "Calabresa"), pizza(2, "Marguerita")),
      cartao("em_preparo", pizza(2, "Calabresa"), pizza(1, "Quatro queijos", "Calabresa")),
      cartao("aguardando", pizza(1, "Calabresa", "Quatro queijos")),
    ])).toEqual([{
      chave: "produto:30", nome: "Pizza grande", qtd: 7,
      detalhes: [
        { texto: "Calabresa", qtd: 3 },
        { texto: "Calabresa, Quatro queijos", qtd: 2 },
        { texto: "Marguerita", qtd: 2 },
      ],
    }]);
  });

  it("combo não se mistura com o produto principal dele, nem com outro combo", () => {
    const combo = (comboId, nome, qty) => ({ id: 1, name: nome, qty, combo: { comboId, escolhas: [] } });
    const total = totalAFazer([cartao("aguardando", { ...HAMBURGUER, qty: 1 }, combo("k1", "Combo família", 2), combo("k2", "Combo casal", 4))]);
    expect(total.map((p) => [p.nome, p.qtd])).toEqual([["Combo casal", 4], ["Combo família", 2], ["Hambúrguer da casa", 1]]);
  });

  it("o mesmo produto e o mesmo combo pedidos no salão e no delivery somam juntos", () => {
    const comboId = "a1310000-0000-0000-0000-000000000001";
    const total = totalAFazer([
      cartao("aguardando", { id: 7, name: "Batata frita", qty: 1 }, { id: 1, name: "Combo família", qty: 1, combo: { comboId, escolhas: [] } }),
      cartao("aguardando", { id: "7", name: "Batata frita", qty: 2, obs: ["Molho: Verde · sem sal"] }, { id: comboId, name: "Combo família", qty: 1 }),
    ]);
    expect(total).toEqual([
      { chave: "produto:7", nome: "Batata frita", qtd: 3, detalhes: [{ texto: "Molho: Verde · sem sal", qtd: 2 }] },
      { chave: `combo:${comboId}`, nome: "Combo família", qtd: 2, detalhes: [] },
    ]);
  });

  it("observação digitada na casa não divide a soma nem aparece nela: ela está no cartão", () => {
    expect(totalAFazer([cartao("aguardando", BATATA, { ...BATATA, obs: [] })])).toEqual([
      { chave: "produto:7", nome: "Batata frita", qtd: 4, detalhes: [] },
    ]);
  });

  it("produto que o cadastro diz que não vai para a cozinha preparar fica fora da soma", () => {
    expect(totalAFazer([cartao("aguardando", { id: 9, name: "Coca", qty: 12, produzivel: false }, BATATA)]).map((p) => p.nome)).toEqual(["Batata frita"]);
  });

  it("produto que não é do cadastro soma pelo nome, e peso não ganha ruído de ponto flutuante", () => {
    expect(totalAFazer([cartao("aguardando", { name: "Picanha", qty: 0.1 }, { name: "Picanha", qty: 0.2 })]))
      .toEqual([{ chave: "nome:Picanha", nome: "Picanha", qtd: 0.3, detalhes: [] }]);
  });
});
