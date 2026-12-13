// S-03: a nota só sai se bater com a venda gravada no banco.
import { describe, it, expect } from "vitest";
import { totalDosItensFiscais, conferirNotaComVenda } from "./nfceConferencia";

describe("conferência da nota com a venda gravada", () => {
  const itens = [
    { vProd: 30, vDesc: 1.5, vOutro: 3 },
    { vProd: 9.99 },
  ];

  it("total dos itens é vProd − vDesc + vOutro, ao centavo", () => {
    expect(totalDosItensFiscais(itens)).toBe(41.49);
  });

  it("bate com a venda: segue", () => {
    expect(conferirNotaComVenda(itens, { total: 41.49, cancelada: false })).toEqual({ ok: true });
  });

  it("venda não gravada, cancelada ou com outro total: recusa com o motivo", () => {
    expect(conferirNotaComVenda(itens, null)).toMatchObject({ ok: false, motivo: "venda_nao_gravada" });
    expect(conferirNotaComVenda(itens, { total: 41.49, cancelada: true })).toMatchObject({ ok: false, motivo: "venda_cancelada" });
    expect(conferirNotaComVenda(itens, { total: 50, cancelada: false })).toMatchObject({ ok: false, motivo: "total_diferente" });
  });

  it("um centavo por item de arredondamento passa", () => {
    expect(conferirNotaComVenda(itens, { total: 41.51, cancelada: false })).toEqual({ ok: true });
    expect(conferirNotaComVenda(itens, { total: 41.52, cancelada: false })).toMatchObject({ ok: false });
  });
});

