import { describe, it, expect } from "vitest";
import { aplicarFilaNasComandas } from "./comandasDaFila";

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

  it("entrada estranha não derruba a abertura", () => {
    expect(aplicarFilaNasComandas(null, [], T1)).toEqual([]);
    expect(aplicarFilaNasComandas([COMANDA_12], null, T1)).toEqual([COMANDA_12]);
    expect(aplicarFilaNasComandas([COMANDA_12], [null, { tipo: "insert", __tenant: T1 }], T1)).toEqual([COMANDA_12]);
  });
});
