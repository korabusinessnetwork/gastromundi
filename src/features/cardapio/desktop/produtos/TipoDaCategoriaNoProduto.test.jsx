// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import TipoDaCategoriaNoProduto from "./TipoDaCategoriaNoProduto";

const opcoesTipo = [{ valor: "1", rotulo: "Comida" }, { valor: "2", rotulo: "Bebida" }, { valor: "outro", rotulo: "Outro" }];

function montar(categoria, mapa = {}) {
  const definirTipoCategoria = vi.fn(async () => ({ error: null }));
  const tipoDaCategoria = (c) => mapa[c] ?? null;
  render(<TipoDaCategoriaNoProduto categoria={categoria} opcoesTipo={opcoesTipo} tipoDaCategoria={tipoDaCategoria} definirTipoCategoria={definirTipoCategoria} />);
  return definirTipoCategoria;
}

describe("TipoDaCategoriaNoProduto", () => {
  it("categoria sem tipo pergunta, e a escolha grava e fica marcada", () => {
    const definir = montar("Drinks");
    fireEvent.click(screen.getByRole("radio", { name: "Outro" }));
    expect(definir).toHaveBeenCalledWith("Drinks", "outro");
    expect(screen.getByRole("radio", { name: "Outro" }).getAttribute("aria-checked")).toBe("true");
  });

  it("categoria que já tem tipo não pergunta", () => {
    montar("Bebidas", { Bebidas: "2" });
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("categoria de sistema ou vazia não pergunta", () => {
    montar("Sem Categoria");
    montar("");
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });
});
