import { describe, it, expect } from "vitest";
import { aplicarFilaNasComandas, comOQueFaltaSubir, porSubirDaComanda, MOTIVO_ESPERA_O_CAIXA } from "./comandasDaFila";

// Rodada 196 (C10 da varredura de 2026-12-17): ao abrir sem internet, a tela
// mostra a cópia offline das comandas com o que ainda está na fila por cima,
// do jeito que a tela estava antes de recarregar.

const T1 = "t1";
const CAFE = { uid: "u-cafe", name: "Café", price: 6, qty: 1 };
const PAO = { uid: "u-pao", name: "Pão", price: 8, qty: 1 };
const COMANDA_12 = { id: "c12", comanda: "12", items: [CAFE], total: 6, status: "aberta" };
const COMANDA_15 = { id: "c15", comanda: "15", items: [], total: 0, status: "aberta" };

const op = (dados, tenant = T1) => ({ ...dados, __tenant: tenant, uid: Math.random().toString(36) });

describe("aplicarFilaNasComandas", () => {
  it("comanda aberta sem internet entra no topo da lista", () => {
    const nova = { id: "c20", comanda: "20", items: [PAO], total: 8, status: "aberta" };
    const ops = [op({ tipo: "insert", payload: nova })];

    const resultado = aplicarFilaNasComandas([COMANDA_12], ops, T1);

    expect(resultado.map((c) => c.id)).toEqual(["c20", "c12"]);
    expect(resultado[0]).toMatchObject({ comanda: "20", items: [PAO], total: 8 });
  });

  it("comanda que a cópia já tem não é duplicada nem volta à versão da abertura", () => {
    // A cópia foi gravada depois de a comanda nascer, então ela é mais nova
    // que o insert guardado: o insert não pode apagar o item lançado depois.
    const naCopia = { ...COMANDA_12, items: [CAFE, PAO], total: 14 };
    const ops = [op({ tipo: "insert", payload: COMANDA_12 })];

    const resultado = aplicarFilaNasComandas([naCopia], ops, T1);

    expect(resultado).toHaveLength(1);
    expect(resultado[0].items).toEqual([CAFE, PAO]);
  });

  it("item lançado sem internet aparece na comanda, com o total e o resto da mudança", () => {
    const ops = [op({
      tipo: "update_itens", id: "c12", items: [CAFE, PAO], baseUids: ["u-cafe"], total: 14, resto: { mesa: "4" },
    })];

    const [comanda] = aplicarFilaNasComandas([COMANDA_12], ops, T1);

    expect(comanda.items).toEqual([CAFE, PAO]);
    expect(comanda.total).toBe(14);
    expect(comanda.mesa).toBe("4");
  });

  it("mudança de itens sem total guardado mantém o total que a comanda tinha", () => {
    const ops = [op({ tipo: "update_itens", id: "c12", items: [CAFE, PAO], baseUids: ["u-cafe"], total: null, resto: {} })];

    const [comanda] = aplicarFilaNasComandas([COMANDA_12], ops, T1);

    expect(comanda.items).toEqual([CAFE, PAO]);
    expect(comanda.total).toBe(6);
  });

  it("mudança comum (mesa, apelido) é aplicada por cima da comanda", () => {
    const ops = [op({ tipo: "update", id: "c15", changes: { apelido: "Varanda", updated_at: "2026-12-17T20:00:00Z" } })];

    const resultado = aplicarFilaNasComandas([COMANDA_12, COMANDA_15], ops, T1);

    expect(resultado.find((c) => c.id === "c15").apelido).toBe("Varanda");
    expect(resultado.find((c) => c.id === "c12")).toEqual(COMANDA_12);
  });

  it("comanda cobrada sem internet sai da lista", () => {
    const ops = [op({ tipo: "delete", id: "c12" })];

    const resultado = aplicarFilaNasComandas([COMANDA_12, COMANDA_15], ops, T1);

    expect(resultado.map((c) => c.id)).toEqual(["c15"]);
  });

  it("aplica na ordem em que as coisas aconteceram: aberta, lançada e cobrada some", () => {
    const nova = { id: "c20", comanda: "20", items: [], total: 0 };
    const ops = [
      op({ tipo: "insert", payload: nova }),
      op({ tipo: "update_itens", id: "c20", items: [PAO], baseUids: [], total: 8, resto: {} }),
      op({ tipo: "delete", id: "c20" }),
    ];

    expect(aplicarFilaNasComandas([COMANDA_12], ops, T1).map((c) => c.id)).toEqual(["c12"]);
  });

  it("mudança numa comanda que já não está na lista não ressuscita a comanda", () => {
    const ops = [op({ tipo: "update_itens", id: "c99", items: [PAO], baseUids: [], total: 8, resto: {} })];

    expect(aplicarFilaNasComandas([COMANDA_12], ops, T1)).toEqual([COMANDA_12]);
  });

  it("operação de outro estabelecimento não entra na lista", () => {
    const deOutro = { id: "c-outro", comanda: "7", items: [PAO], total: 8 };
    const ops = [
      op({ tipo: "insert", payload: deOutro }, "t2"),
      op({ tipo: "delete", id: "c12" }, "t2"),
      op({ tipo: "update_itens", id: "c12", items: [], baseUids: [], total: 0, resto: {} }, "t2"),
    ];

    expect(aplicarFilaNasComandas([COMANDA_12], ops, T1)).toEqual([COMANDA_12]);
  });

  it("operação sem carimbo de estabelecimento não entra na lista", () => {
    const semCarimbo = { tipo: "insert", payload: { id: "c-x", comanda: "9" }, uid: "op-sem-carimbo" };

    expect(aplicarFilaNasComandas([COMANDA_12], [semCarimbo], T1)).toEqual([COMANDA_12]);
  });

  it("sem estabelecimento conhecido, nada da fila entra", () => {
    const ops = [op({ tipo: "insert", payload: { id: "c-x", comanda: "9" } }, null)];

    expect(aplicarFilaNasComandas([COMANDA_12], ops, null)).toEqual([COMANDA_12]);
    expect(aplicarFilaNasComandas([COMANDA_12], ops, undefined)).toEqual([COMANDA_12]);
  });

  it("venda, baixa de estoque e nota da fila não mexem nas comandas", () => {
    const ops = [
      op({ tipo: "insert_venda", payload: { data: { id: "v1" } } }),
      op({ tipo: "rpc_baixar_estoque", produtoId: 1, qtd: 2, opId: "x" }),
      op({ tipo: "emitir_nfce", venda: { id: "v1" } }),
      op({ tipo: "insert_lancamento", dados: {} }),
    ];

    expect(aplicarFilaNasComandas([COMANDA_12], ops, T1)).toEqual([COMANDA_12]);
  });

  it("não altera a lista nem as comandas recebidas", () => {
    const lista = [COMANDA_12];
    const copia = structuredClone(lista);
    const ops = [
      op({ tipo: "update_itens", id: "c12", items: [CAFE, PAO], baseUids: ["u-cafe"], total: 14, resto: {} }),
      op({ tipo: "delete", id: "c12" }),
    ];

    aplicarFilaNasComandas(lista, ops, T1);

    expect(lista).toEqual(copia);
  });

  // Rodada 342, ajuste 3 (R-2): a operação que espera o caixa fica horas na fila, e a cópia é mais nova do que
  // ela. Por cima da cópia, a exclusão escondia a comanda do cliente seguinte, e a lista velha, a Picanha dele.
  it("a operação parada, esperando o caixa, não entra: a lista sem internet é a mesma que ele via com internet", () => {
    const retida = { motivo: MOTIVO_ESPERA_O_CAIXA };
    const naCopia = { ...COMANDA_12, items: [CAFE, PAO], total: 14 };
    expect(aplicarFilaNasComandas([naCopia], [op({ tipo: "delete", id: "c12", linhas: [], retida })], T1)).toEqual([naCopia]);
    expect(aplicarFilaNasComandas([naCopia], [op({ tipo: "update_itens", id: "c12", items: [CAFE], baseUids: ["u-cafe"], total: 6, resto: {}, retida })], T1)).toEqual([naCopia]);
    // Solta, ela volta a valer: é a do caixa, que entrou.
    expect(aplicarFilaNasComandas([naCopia], [op({ tipo: "delete", id: "c12", linhas: [], retida: null })], T1)).toEqual([]);
  });

  // Rodada 348: a comanda já tinha fechado quando o pedido chegou. Ele está no aviso, e não na comanda.
  it("nem a que ficou guardada porque a comanda já tinha fechado", () => {
    const guardada = op({ tipo: "update_itens", id: "c12", items: [CAFE, PAO], baseUids: ["u-cafe"], total: 14, resto: {}, retida: { motivo: "comanda_fechada" } });
    expect(aplicarFilaNasComandas([COMANDA_12], [guardada], T1)).toEqual([COMANDA_12]);
    expect(comOQueFaltaSubir([COMANDA_12], [guardada], T1)).toEqual([COMANDA_12]);
    expect(porSubirDaComanda([guardada], ["c12"], T1)).toEqual([]);
  });

  it("entrada estranha não derruba a abertura", () => {
    expect(aplicarFilaNasComandas(null, [], T1)).toEqual([]);
    expect(aplicarFilaNasComandas([COMANDA_12], null, T1)).toEqual([COMANDA_12]);
    expect(aplicarFilaNasComandas([COMANDA_12], [null, { tipo: "insert", __tenant: T1 }], T1)).toEqual([COMANDA_12]);
  });
});

// Rodada 342, ajuste 3 (A-1): o que o banco devolve de uma transferência troca a comanda na tela, e o pedido
// que este aparelho lançou e ainda não subiu sumia dela. A pessoa lançava de novo.
describe("comOQueFaltaSubir, as comandas do banco com o que falta subir por cima", () => {
  const lancouPao = (mais = {}) => op({ tipo: "update_itens", id: "c12", items: [CAFE, PAO], baseUids: ["u-cafe"], total: 14, resto: {}, ...mais });

  it("o item lançado aqui continua na comanda, com a conta refeita", () => {
    expect(comOQueFaltaSubir([COMANDA_12, COMANDA_15], [lancouPao()], T1)).toEqual([{ ...COMANDA_12, items: [CAFE, PAO], total: 14 }, COMANDA_15]);
  });

  it("e não traz de volta o que foi transferido: vale a quantidade do banco, e só entra a linha nova", () => {
    const depois = { ...COMANDA_12, items: [], total: 0 };
    expect(comOQueFaltaSubir([depois], [lancouPao()], T1)).toEqual([{ ...depois, items: [PAO], total: 8 }]);
  });

  it("o que o banco já tem não entra duas vezes", () => {
    const jaSubiu = { ...COMANDA_12, items: [CAFE, PAO], total: 14 };
    expect(comOQueFaltaSubir([jaSubiu], [lancouPao()], T1)).toEqual([jaSubiu]);
  });

  it("a mesa e o apelido mudados aqui também ficam, e o resto é o do banco", () => {
    const ops = [op({ tipo: "update", id: "c12", changes: { mesa: "4", updated_at: "antes" } }), lancouPao({ resto: { apelido: "Ana" } })];
    expect(comOQueFaltaSubir([{ ...COMANDA_12, updated_at: "agora" }], ops, T1)[0]).toMatchObject({ mesa: "4", apelido: "Ana", updated_at: "agora", total: 14 });
  });

  it("a parada e a de outro estabelecimento não entram", () => {
    expect(comOQueFaltaSubir([COMANDA_12], [lancouPao({ retida: { motivo: MOTIVO_ESPERA_O_CAIXA } }), { ...lancouPao(), __tenant: "t2" }], T1)).toEqual([COMANDA_12]);
    expect(comOQueFaltaSubir([COMANDA_12], [lancouPao()], null)).toEqual([COMANDA_12]);
  });
});

describe("porSubirDaComanda, o que segura uma transferência", () => {
  const ops = [
    op({ tipo: "insert", payload: { id: "c20" } }),
    op({ tipo: "update_itens", id: "c12", items: [], baseUids: [] }),
    op({ tipo: "update", id: "c12", changes: { mesa: "1" } }),
    op({ tipo: "delete", id: "c12" }),
    op({ tipo: "insert_venda", payload: { id: "c12" } }),
    op({ tipo: "update_itens", id: "c15", items: [], retida: { motivo: MOTIVO_ESPERA_O_CAIXA } }),
    { ...op({ tipo: "update_itens", id: "c12", items: [] }), __tenant: "t2" },
    null,
  ];
  const tipos = (ids, tenant = T1) => porSubirDaComanda(ops, ids, tenant).map((o) => o.tipo);

  it("a comanda aberta aqui, os itens e as mudanças dela, na ordem; nunca a exclusão, a parada nem a de outra loja", () => {
    expect(tipos(["c12"])).toEqual(["update_itens", "update"]);
    expect(tipos(["c20", "c12"])).toEqual(["insert", "update_itens", "update"]);
    expect(tipos(["c15"])).toEqual([]);
    expect(tipos(["c12"], null)).toEqual([]);
    expect(porSubirDaComanda(null, ["c12"], T1)).toEqual([]);
  });
});
