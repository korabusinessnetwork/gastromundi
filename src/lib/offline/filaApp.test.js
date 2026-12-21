import { describe, it, expect } from "vitest";
import { criarFila } from "./fila";
import { tirarNotaDaVendaDaFila, contarPendenciasFiscais } from "./filaApp";

const criarStorage = () => {
  const mapa = new Map();
  return { getItem: (k) => (mapa.has(k) ? mapa.get(k) : null), setItem: (k, v) => mapa.set(k, String(v)) };
};

// C-4 do raio-x da nota fiscal: cancelar a venda tira da fila o pedido da nota
// dela, que a função recusaria a cada minuto para sempre.
describe("tirarNotaDaVendaDaFila", () => {
  it("tira só os pedidos de nota da venda, e deixa a venda e as outras notas", () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "emitir_nfce", vendaId: "v1", venda: { id: "v1" } });
    fila.enfileirar({ tipo: "emitir_nfce", venda: { id: "v1" } }); // pedido antigo, sem vendaId
    fila.enfileirar({ tipo: "emitir_nfce", vendaId: "v2", venda: { id: "v2" } });
    fila.enfileirar({ tipo: "insert_venda", payload: { id: "v1" } });

    expect(tirarNotaDaVendaDaFila("v1", fila)).toBe(2);
    expect(fila.listar().map((op) => [op.tipo, op.vendaId ?? op.payload?.id])).toEqual([
      ["emitir_nfce", "v2"],
      ["insert_venda", "v1"],
    ]);
    expect(contarPendenciasFiscais(fila)).toBe(1);
  });

  it("sem venda ou sem pedido não mexe na fila", () => {
    const fila = criarFila({ storage: criarStorage() });
    fila.enfileirar({ tipo: "emitir_nfce", vendaId: "v2" });
    expect(tirarNotaDaVendaDaFila(null, fila)).toBe(0);
    expect(tirarNotaDaVendaDaFila("v9", fila)).toBe(0);
    expect(fila.tamanho()).toBe(1);
  });
});
