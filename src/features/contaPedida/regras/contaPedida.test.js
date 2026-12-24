// Rodada 252: pedir a conta pelo celular do garçom. As contas puras.
import { describe, it, expect, afterEach } from "vitest";
import {
  pedidosDaLista, aplicarPedido, contasDasComandas, comandasQuePediram, pediramNaFrente,
  tempoDaConta, quandoPediu, itensDepoisDoPedido, textoItensDepois, textoDoAviso, recusaDaConta,
  ultimoDesfecho, textoDoDesfecho, textoDoJaEncerrado, pedidaPeloCliente, quemPediu,
} from "./contaPedida";
import { RECUSA_DA_MENSALIDADE_NO_BANCO } from "@/features/caixa/regras/avisosDoCancelamento";
import { definirFusoDoEstabelecimento } from "@/utils/datas";

const AGORA = Date.parse("2026-12-23T00:17:00Z"); // 21:17 em Brasília
const pedido = (campos = {}) => ({
  id: "p1", comanda_id: "c7", pedido_em: "2026-12-23T00:14:00+00:00", pedido_por: "Bruno",
  itens_no_pedido: { u1: 2 }, encerrado_em: null, ...campos,
});
const comanda = (id, campos = {}) => ({ id, comanda: id.slice(1), items: [], ...campos });

afterEach(() => definirFusoDoEstabelecimento(null));

describe("os pedidos que valem", () => {
  it("a comanda paga, cancelada ou juntada tira o pedido da tela sozinha: só conta o de comanda aberta", () => {
    const pedidos = pedidosDaLista([pedido(), pedido({ id: "p2", comanda_id: "c8" })]);
    expect(Object.keys(contasDasComandas(pedidos, [comanda("c7"), comanda("c9")]))).toEqual(["c7"]);
    expect(contasDasComandas(pedidos, [])).toEqual({});
    expect(contasDasComandas(pedidos, undefined)).toEqual({});
  });

  it("o pedido encerrado sai, e o aviso de aberto que chega atrasado não o traz de volta", () => {
    let pedidos = pedidosDaLista([pedido()]);
    pedidos = aplicarPedido(pedidos, pedido({ encerrado_em: "2026-12-23T00:15:00+00:00" }));
    expect(contasDasComandas(pedidos, [comanda("c7")])).toEqual({});
    pedidos = aplicarPedido(pedidos, pedido());
    expect(contasDasComandas(pedidos, [comanda("c7")])).toEqual({});
  });

  it("encerrado antes de este aparelho saber que ele existia também não aparece", () => {
    const pedidos = aplicarPedido(aplicarPedido({}, pedido({ encerrado_em: "2026-12-23T00:15:00+00:00" })), pedido());
    expect(contasDasComandas(pedidos, [comanda("c7")])).toEqual({});
  });

  it("pedida de novo vale o pedido mais novo, em qualquer ordem de chegada", () => {
    const novo = pedido({ id: "p9", pedido_em: "2026-12-23T00:16:00+00:00", pedido_por: "Gabi" });
    for (const ordem of [[pedido(), novo], [novo, pedido()]]) {
      expect(contasDasComandas(pedidosDaLista(ordem), [comanda("c7")]).c7.id).toBe("p9");
    }
  });

  it("linha sem id não quebra nem entra", () => {
    expect(aplicarPedido({}, null)).toEqual({});
    expect(aplicarPedido({}, {})).toEqual({});
    expect(pedidosDaLista(null)).toEqual({});
  });

  // Ajuste da rodada 291: o id da comanda é texto do banco. Num objeto comum,
  // contas["constructor"] é uma função, e a comanda aparecia como conta pedida.
  it.each(["constructor", "__proto__", "toString"])("a comanda de id %s só pediu a conta quando há pedido dela", (id) => {
    const abertas = [{ id }, comanda("c7")];
    const semPedido = contasDasComandas(pedidosDaLista([pedido()]), abertas);
    expect(comandasQuePediram(abertas, semPedido).map((c) => c.id)).toEqual(["c7"]);
    const comPedido = contasDasComandas(pedidosDaLista([pedido({ id: "p5", comanda_id: id }), pedido()]), abertas);
    expect(comandasQuePediram(abertas, comPedido).map((c) => c.id)).toEqual([id, "c7"]);
    expect(comPedido[id].id).toBe("p5");
  });
});

describe("como terminou o último pedido", () => {
  const entregue = pedido({ encerrado_em: "2026-12-23T00:16:00+00:00", desfecho: "entregue" });
  const cancelado = pedido({ id: "p2", pedido_em: "2026-12-23T00:10:00+00:00", encerrado_em: "2026-12-23T00:11:00+00:00", desfecho: "cancelado" });

  it("vale o mais novo da comanda, em qualquer ordem de chegada, e nunca o de outra", () => {
    for (const ordem of [[entregue, cancelado], [cancelado, entregue]]) {
      expect(ultimoDesfecho(pedidosDaLista(ordem), "c7").id).toBe("p1");
      expect(ultimoDesfecho(pedidosDaLista(ordem), "c8")).toBe(null);
    }
    expect(ultimoDesfecho(pedidosDaLista([pedido()]), "c7")).toBe(null);
  });

  it("a lista relida só traz os abertos, e não apaga o que este aparelho já sabia encerrado", () => {
    const antes = pedidosDaLista([entregue, pedido({ id: "p5", comanda_id: "c5" })]);
    // O p5 sumiu da lista: foi encerrado sem este aparelho saber como.
    const depois = pedidosDaLista([pedido({ id: "p8", comanda_id: "c8" }), pedido()], antes);
    expect(Object.keys(depois).sort()).toEqual(["p1", "p8"]);
    expect(depois.p1.desfecho).toBe("entregue");
  });

  it("escreve o que houve e a hora do estabelecimento, com o dia quando foi em outro", () => {
    expect(textoDoDesfecho(entregue, AGORA)).toBe("Conta entregue às 21:16");
    expect(textoDoDesfecho(cancelado, AGORA)).toBe("Pedido de conta cancelado às 21:11");
    expect(textoDoDesfecho(entregue, AGORA + 24 * 60 * 60_000)).toBe("Conta entregue em 22/12, às 21:16");
  });

  it("sem desfecho que a pessoa entenda, não escreve nada", () => {
    expect(textoDoDesfecho(null, AGORA)).toBe(null);
    expect(textoDoDesfecho(pedido({ encerrado_em: "2026-12-23T00:16:00+00:00", desfecho: "comanda_fechada" }), AGORA)).toBe(null);
  });

  it("quem toca em Conta entregue num pedido que já tinha terminado lê como ele terminou", () => {
    expect(textoDoJaEncerrado("7", cancelado)).toBe("Comanda 7: o pedido de conta já tinha sido cancelado.");
    expect(textoDoJaEncerrado("Balcão", pedido({ desfecho: "comanda_fechada" }))).toBe("Balcão: o pedido de conta já tinha sido encerrado.");
    expect(textoDoJaEncerrado("7", entregue)).toBe(null);
    // A resposta de quem já saiu do sistema vem sem o pedido.
    expect(textoDoJaEncerrado("7", undefined)).toBe(null);
  });
});

describe("a ordem na lista", () => {
  const lista = [comanda("c1"), comanda("c7"), comanda("c3"), comanda("c8")];
  const contas = {
    c7: pedido(),
    c8: pedido({ id: "p8", comanda_id: "c8", pedido_em: "2026-12-23T00:05:00+00:00" }),
  };

  it("quem pediu a conta vai para a frente, quem espera há mais tempo primeiro, e o resto fica na ordem", () => {
    expect(comandasQuePediram(lista, contas).map((c) => c.id)).toEqual(["c8", "c7"]);
    expect(pediramNaFrente(lista, contas).map((c) => c.id)).toEqual(["c8", "c7", "c1", "c3"]);
  });

  it("sem pedido nenhum, a lista é a mesma", () => {
    expect(pediramNaFrente(lista, {})).toEqual(lista);
  });
});

describe("o que a tela escreve", () => {
  it.each([
    ["2026-12-23T00:16:40+00:00", "Pediu a conta agora"],
    ["2026-12-23T00:18:00+00:00", "Pediu a conta agora"], // relógio do aparelho atrasado
    ["2026-12-23T00:14:00+00:00", "Pediu a conta há 3 min"],
    ["2026-12-22T23:12:00+00:00", "Pediu a conta há 1h5min"],
    ["2026-12-20T23:12:00+00:00", "Pediu a conta há 2 dias"],
  ])("o tempo de espera de quem pediu em %s é \"%s\"", (pedido_em, texto) => {
    expect(tempoDaConta(pedido({ pedido_em }), AGORA)).toBe(texto);
  });

  it("a confirmação diz a hora do estabelecimento, com o dia quando foi em outro", () => {
    expect(quandoPediu(pedido(), AGORA)).toBe("Conta pedida às 21:14");
    definirFusoDoEstabelecimento("America/Manaus");
    expect(quandoPediu(pedido(), AGORA)).toBe("Conta pedida às 20:14");
    expect(quandoPediu(pedido({ pedido_em: "2026-12-21T23:14:00+00:00" }), AGORA)).toBe("Conta pedida em 21/12, às 19:14");
  });

  it("o aviso do caixa fala de uma comanda ou de várias, e de comanda com nome", () => {
    expect(textoDoAviso([comanda("c7")])).toBe("Comanda 7 pediu a conta.");
    expect(textoDoAviso([{ id: "x", comanda: "Mesa VIP" }])).toBe("Mesa VIP pediu a conta.");
    expect(textoDoAviso([comanda("c7"), comanda("c8")])).toBe("Comanda 7 e mais 1 pediram a conta.");
    expect(textoDoAviso([comanda("c7"), comanda("c8"), comanda("c9")])).toBe("Comanda 7 e mais 2 pediram a conta.");
  });
});

describe("o que entrou depois do pedido", () => {
  it("conta as unidades de item novo e as que somaram na linha que já existia", () => {
    const items = [{ uid: "u1", qty: 3 }, { uid: "u2", qty: 1 }, { uid: "u3" }];
    expect(itensDepoisDoPedido(items, pedido())).toBe(3);
  });

  it("item cancelado, item que saiu e item antigo sem identificação não contam", () => {
    expect(itensDepoisDoPedido([{ uid: "u1", qty: 1 }, { uid: "u5", qty: 4, cancelado: true }, { qty: 2 }], pedido())).toBe(0);
    expect(itensDepoisDoPedido([], pedido())).toBe(0);
    expect(itensDepoisDoPedido(undefined, pedido({ itens_no_pedido: null }))).toBe(0);
  });

  it("cancelar parte de uma linha e lançar outra: só a nova conta", () => {
    const items = [{ uid: "u1", qty: 1 }, { uid: "x", qty: 1, cancelado: true }, { uid: "u2", qty: 1 }];
    expect(itensDepoisDoPedido(items, pedido())).toBe(1);
  });

  it("quantidade com lixo não vira NaN na tela", () => {
    expect(itensDepoisDoPedido([{ uid: "u1", qty: "dois" }, { uid: "u2", qty: 1 }], pedido({ itens_no_pedido: { u1: "dois" } }))).toBe(1);
  });

  it("escreve no singular e no plural", () => {
    expect(textoItensDepois(1)).toBe("+1 item depois do pedido");
    expect(textoItensDepois(2)).toBe("+2 itens depois do pedido");
  });
});

describe("a recusa como a tela mostra", () => {
  it("sem internet, quem pediu lê que tem de ir ao caixa", () => {
    expect(recusaDaConta({ message: "TypeError: Failed to fetch" }, "pedir"))
      .toBe("Sem internet, o aviso não chega ao caixa. Vá até o caixa pedir a conta.");
    expect(recusaDaConta({ message: "TypeError: Failed to fetch" }, "encerrar")).toMatch(/^Sem internet, .*toque de novo\.$/);
  });

  it("a frase do banco aparece quando é nossa", () => {
    for (const [code, message] of [
      ["P0002", "Esta comanda não está mais aberta no caixa."],
      ["22023", "Esta comanda ainda não tem itens. Lance o pedido antes de pedir a conta."],
      ["42501", "Seu usuário não pode pedir a conta."],
    ]) expect(recusaDaConta({ code, message }, "pedir")).toBe(message);
  });

  it("a mensalidade tem a frase que diz o que fazer", () => {
    expect(recusaDaConta({ code: "42501", message: RECUSA_DA_MENSALIDADE_NO_BANCO }, "pedir")).toMatch(/Minha assinatura/);
  });

  it("texto técnico do banco nunca chega à tela", () => {
    for (const erro of [
      { code: "42501", message: "permission denied for table pedidos_de_conta" },
      { code: "XX000", message: "internal error" }, null, {},
    ]) expect(recusaDaConta(erro, "pedir")).toBe("Não deu para avisar o caixa agora. Toque de novo ou vá até o caixa.");
  });
});

// Rodada 301: a conta que o cliente pediu pelo QR Code da mesa entra na mesma lista.
describe("quem pediu a conta", () => {
  it("o nome da equipe só quando foi a equipe", () => {
    expect(quemPediu({ origem: "equipe", pedido_por: "Bruno" }, "avisou")).toBe("Bruno avisou");
    expect(quemPediu({ pedido_por: "Bruno" }, "avisou o caixa")).toBe("Bruno avisou o caixa"); // o banco antes da 20270421
    expect(quemPediu({ origem: "cliente", pedido_por: "O cliente" }, "avisou")).toBe("O cliente pediu pelo celular");
  });

  it("um funcionário chamado O cliente não vira cliente", () => {
    expect(pedidaPeloCliente({ origem: "equipe", pedido_por: "O cliente" })).toBe(false);
    expect(pedidaPeloCliente(undefined)).toBe(false);
  });
});
