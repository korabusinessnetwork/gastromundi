import { describe, it, expect } from "vitest";
import { filtrarPorBusca, produtoDoEnter, normalizarBusca } from "./buscaProduto";

const COCA   = { id: 1, name: "Coca-Cola Lata", codigo_barras: "7894900011517" };
const PAO    = { id: 2, name: "Pão de Queijo", codigo_barras: null };
const PASTEL = { id: 3, name: "Pastel de Queijo" };

describe("busca de produto no PDV", () => {
  it("ignora acento e maiúscula", () => {
    expect(normalizarBusca("  PÃO ")).toBe("pao");
    expect(filtrarPorBusca([COCA, PAO], "pao")).toEqual([PAO]);
  });

  it("casa todas as palavras, em qualquer ordem", () => {
    expect(filtrarPorBusca([COCA, PAO, PASTEL], "queijo pao")).toEqual([PAO]);
    expect(filtrarPorBusca([COCA, PAO, PASTEL], "queijo")).toEqual([PAO, PASTEL]);
  });

  it("acha pelo código de barras exato", () => {
    expect(filtrarPorBusca([COCA, PAO], "7894900011517")).toEqual([COCA]);
  });

  it("sem termo devolve tudo", () => {
    expect(filtrarPorBusca([COCA, PAO], "  ")).toEqual([COCA, PAO]);
  });

  it("Enter adiciona o código exato ou o único resultado, e nada quando há dúvida", () => {
    expect(produtoDoEnter([COCA, PAO], "7894900011517")).toBe(COCA);
    expect(produtoDoEnter([COCA, PAO, PASTEL], "coca")).toBe(COCA);
    expect(produtoDoEnter([COCA, PAO, PASTEL], "queijo")).toBeNull();
    expect(produtoDoEnter([COCA], "")).toBeNull();
  });
});
