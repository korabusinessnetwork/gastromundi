import { describe, it, expect } from "vitest";
import { filtrarCategorias } from "./buscaCategoria";

const CATS = ["Adega", "Cafés", "Cerveja", "Cozinha", "Cozinha Quente", "Drinks"];

describe("filtrarCategorias", () => {
  it("sem busca mostra todas, sem oferecer criar", () => {
    expect(filtrarCategorias(CATS, "")).toEqual({ lista: CATS, criar: null });
  });

  it("acha sem diferença de acento nem maiúscula", () => {
    expect(filtrarCategorias(CATS, "cafe").lista).toEqual(["Cafés"]);
    expect(filtrarCategorias(CATS, "COZ").lista).toEqual(["Cozinha", "Cozinha Quente"]);
  });

  it("o que bate no começo do nome vem antes do que bate no meio", () => {
    expect(filtrarCategorias(["Molho Salad", "Salgados"], "sal").lista).toEqual(["Salgados", "Molho Salad"]);
  });

  it("oferece criar o que foi digitado quando não existe igual", () => {
    expect(filtrarCategorias(CATS, "  Sobremesas ").criar).toBe("Sobremesas");
    expect(filtrarCategorias(CATS, "Coz").criar).toBe("Coz");
  });

  it("não oferece criar o que já existe, mesmo escrito de outro jeito", () => {
    expect(filtrarCategorias(CATS, "cafes").criar).toBeNull();
    expect(filtrarCategorias(CATS, "cozinha").criar).toBeNull();
  });
});
