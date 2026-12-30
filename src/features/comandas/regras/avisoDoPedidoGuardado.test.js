import { describe, it, expect, afterEach } from "vitest";
import {
  detalhesDaLinha, linhasPorLancar, pedidosGuardados, perguntaDeDescartar, qualComanda, quandoFoi, quantidadeDaLinha, seloDosGuardados, textoDaSituacao,
  textoDeQuemLancou, textoDoBotaoDeLancar, textoDoLancado, textoDoQueJaTinhaEntrado, tituloDosGuardados,
} from "./avisoDoPedidoGuardado";
import { definirFusoDoEstabelecimento, TZ_PADRAO } from "@/utils/datas";

const AGORA = Date.parse("2026-12-30T20:00:00.000Z");
const PICANHA = { uid: "p1", name: "Picanha", price: 120, qty: 1 };
const guardada = (uid, id, tenant, mais = {}) => ({
  uid, id, tipo: "update_itens", __tenant: tenant, enfileiradaEm: "2026-12-30T17:32:00.000Z", lancadoPor: "Gabi", retida: { motivo: "comanda_fechada" },
  naoEntrou: { comanda: "5", mesa: "3", linhas: [{ ...PICANHA, uid: `${uid}-p` }], naoSabe: false, fechadaEm: null }, ...mais,
});

afterEach(() => definirFusoDoEstabelecimento(TZ_PADRAO));

describe("os cartões", () => {
  it("um por comanda, com os pedidos na ordem, e só os do estabelecimento", () => {
    const ops = [guardada("a", "c5", "t1"), guardada("b", "c6", "t1"), guardada("c", "c5", "t1"), guardada("d", "c5", "t2"), { ...guardada("e", "c5", "t1"), retida: null }];
    const cartoes = pedidosGuardados(ops, "t1");
    expect(cartoes.map((c) => [c.chave, c.pedidos.map((p) => p.uid)])).toEqual([["c5", ["a", "c"]], ["c6", ["b"]]]);
    expect(pedidosGuardados(ops, "t2").map((c) => c.pedidos.length)).toEqual([1]);
    for (const semEstabelecimento of [null, undefined, ""]) expect(pedidosGuardados(ops, semEstabelecimento)).toEqual([]);
    expect(pedidosGuardados(null, "t1")).toEqual([]);
  });

  it("um pedido em dúvida deixa o cartão em dúvida, e a operação sem o resumo não derruba o aviso", () => {
    const [cartao] = pedidosGuardados([guardada("a", "c5", "t1"), guardada("b", "c5", "t1", { naoEntrou: { linhas: [], naoSabe: true } })], "t1");
    expect(cartao).toMatchObject({ comanda: "5", naoSabe: true });
    expect(pedidosGuardados([guardada("a", "c5", "t1", { naoEntrou: undefined })], "t1")[0]).toMatchObject({ comanda: null, pedidos: [{ linhas: [] }] });
  });

  // Ajuste 1 da revisão: qualquer uma das tentativas pode ter gravado antes de a página fechar.
  it("junta as comandas em que os pedidos dele já foram tentados", () => {
    const tentado = (uid, tentadas, abriu) => guardada(uid, "c5", "t1", { naoEntrou: { linhas: [], tentadas, ...(abriu ? { abriu } : {}) } });
    expect(pedidosGuardados([guardada("a", "c5", "t1")], "t1")[0]).toMatchObject({ tentadas: [], abriu: null });
    expect(pedidosGuardados([tentado("a", ["x"]), tentado("b", ["x", "y"], "y")], "t1")[0]).toMatchObject({ tentadas: ["x", "y"], abriu: "y" });
  });

  it("descartar diz a verdade sobre a cozinha: o papel de algum deles já pode ter ido", () => {
    const cartao = (...papeis) => pedidosGuardados(papeis.map((noPapel, i) => guardada(`o${i}`, "c5", "t1", { noPapel })), "t1")[0];
    expect(perguntaDeDescartar(cartao(false))).toBe("Descartar este pedido? Ele não vai para nenhuma comanda nem para a cozinha, e não dá para desfazer.");
    for (const papeis of [[true], [false, true]]) {
      expect(perguntaDeDescartar(cartao(...papeis))).toBe("Descartar este pedido? O papel dele já foi para a cozinha, e ele não vai entrar em conta nenhuma. Não dá para desfazer.");
    }
  });

  it("o que já está na comanda não vai de novo", () => {
    const [cartao] = pedidosGuardados([guardada("a", "c5", "t1"), guardada("b", "c5", "t1")], "t1");
    expect(linhasPorLancar(cartao).map((l) => l.uid)).toEqual(["a-p", "b-p"]);
    expect(linhasPorLancar(cartao, [null, { uid: "a-p" }]).map((l) => l.uid)).toEqual(["b-p"]);
    expect(linhasPorLancar(cartao, null)).toHaveLength(2);
  });
});

describe("o que o aviso diz", () => {
  it("quantos", () => {
    expect([tituloDosGuardados(1), tituloDosGuardados(2)]).toEqual(["Um pedido não entrou na comanda", "2 pedidos não entraram na comanda"]);
    expect([seloDosGuardados(1), seloDosGuardados(3)]).toEqual(["1 pedido não lançado", "3 pedidos não lançados"]);
  });

  it("qual comanda, com a mesa e o apelido só quando existem", () => {
    expect(qualComanda({ comanda: "5", mesa: "3", apelido: "Ana" })).toBe("Comanda 5 · Mesa 3 · Ana");
    expect(qualComanda({ comanda: "Balcão", mesa: null, apelido: null })).toBe("Balcão");
    expect(qualComanda({ comanda: null })).toBe("Comanda sem número");
  });

  it("a hora, no fuso do estabelecimento, e o dia quando foi em outro", () => {
    expect(quandoFoi("2026-12-30T17:32:00.000Z", AGORA)).toBe("às 14:32");
    expect(quandoFoi("2026-12-29T17:32:00.000Z", AGORA)).toBe("em 29/12, às 14:32");
    definirFusoDoEstabelecimento("America/Manaus");
    expect(quandoFoi("2026-12-30T17:32:00.000Z", AGORA)).toBe("às 13:32");
    expect([quandoFoi(null), quandoFoi("lixo")]).toEqual(["", ""]);
    expect(textoDeQuemLancou({ em: "2026-12-30T17:32:00.000Z", por: null }, AGORA)).toBe("Lançado às 13:32");
    expect(textoDeQuemLancou({ em: null, por: "Gabi" }, AGORA)).toBe("Lançado por Gabi");
  });

  it("o item como a cozinha o leria: as escolhas, o que vem no combo e as observações, em lista ou em texto", () => {
    expect(detalhesDaLinha({ ...PICANHA, obs: ["mal passada", ""], combo: { produtos: [{ nome: "Fritas", quantidade: 2 }], escolhas: [{ nome: "Coca", qtd: 1 }] } })).toBe("2× Fritas, Coca, mal passada");
    expect(detalhesDaLinha({ ...PICANHA, obs: "sem sal" })).toBe("sem sal");
    expect(detalhesDaLinha(PICANHA)).toBe("");
    expect([quantidadeDaLinha({ qty: 0.35 }), quantidadeDaLinha({}), quantidadeDaLinha({ qty: "lixo" })]).toEqual(["0,35", "1", "1"]);
  });

  it("onde o pedido vai entrar, antes de a pessoa confirmar", () => {
    expect(textoDaSituacao("Balcão", null)).toBe("A comanda Balcão não está aberta agora. Lançar abre a comanda Balcão de novo, só com este pedido.");
    expect(textoDaSituacao("5", { items: [{ ...PICANHA }], mesa: "", apelido: null, garcom: "", created_at: null }))
      .toBe("A Comanda 5 está aberta agora: 1 item, aberta. Lançar põe este pedido nela. Se ela já é de outro cliente, toque em Voltar, lance os itens em outra comanda e descarte este pedido.");
    expect(textoDaSituacao("5", { items: [PICANHA, { ...PICANHA, cancelado: true }, { ...PICANHA, qty: 2 }], mesa: "8", apelido: "Rui", garcom: "Ana", created_at: "2026-12-30T17:32:00.000Z" }, AGORA))
      .toContain("mesa 8, Rui, 3 itens, aberta às 14:32 por Ana.");
    expect([textoDoBotaoDeLancar("5", null), textoDoBotaoDeLancar("5", {})]).toEqual(["Abrir a Comanda 5", "Pôr na Comanda 5"]);
  });

  it("e no fim, a verdade: foi para a comanda, ou espera a internet", () => {
    expect(textoDoLancado("5")).toBe("Pedido lançado na Comanda 5.");
    expect(textoDoLancado("5", { naFila: true })).toBe("A internet caiu. O pedido vai para a Comanda 5 assim que ela voltar.");
    expect(textoDoQueJaTinhaEntrado("Balcão", { inteiro: true })).toBe("Nada foi descartado: este pedido já tinha entrado na comanda Balcão. Se precisar, cancele os itens nela.");
  });
});
