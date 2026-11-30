import { describe, it, expect } from "vitest";
import { opcoesTipoRadar, precisaTipoRadar, TIPO_OUTRO } from "./tipoRadar";

describe("opcoesTipoRadar", () => {
  it("põe os grupos na ordem do dia a dia, com nome por extenso, e Outro no fim", () => {
    const grupos = [{ id: 11, nome: "sobremesa" }, { id: 3, nome: "cafe" }, { id: 1, nome: "comida" }, { id: 2, nome: "bebida" }];
    expect(opcoesTipoRadar(grupos)).toEqual([
      { valor: "1", rotulo: "Comida" },
      { valor: "2", rotulo: "Bebida" },
      { valor: "3", rotulo: "Café" },
      { valor: "11", rotulo: "Sobremesa" },
      { valor: TIPO_OUTRO, rotulo: "Outro" },
    ]);
  });

  it("grupo com nome desconhecido entra depois dos conhecidos, com a primeira letra maiúscula", () => {
    expect(opcoesTipoRadar([{ id: 9, nome: "petisco" }, { id: 1, nome: "comida" }]).map((o) => o.rotulo))
      .toEqual(["Comida", "Petisco", "Outro"]);
  });

  it("sem grupos, só Outro", () => {
    expect(opcoesTipoRadar(undefined)).toEqual([{ valor: TIPO_OUTRO, rotulo: "Outro" }]);
  });
});

describe("precisaTipoRadar", () => {
  it("categoria de cardápio precisa de tipo", () => {
    expect(precisaTipoRadar("Drinks")).toBe(true);
  });
  it("categorias de sistema, Sem Categoria e vazio não precisam", () => {
    for (const c of ["Insumo", "Produção", "producao", "Sem Categoria", "", "  ", null]) expect(precisaTipoRadar(c)).toBe(false);
  });
});
