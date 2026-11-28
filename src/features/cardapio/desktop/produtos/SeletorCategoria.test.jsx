// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SeletorCategoria from "./SeletorCategoria";

const CATS = ["Adega", "Cafés", "Cerveja", "Cozinha"];
const montar = (valor = "") => {
  const onChange = vi.fn();
  render(<SeletorCategoria categorias={CATS} valor={valor} onChange={onChange} />);
  return onChange;
};
const busca = () => screen.getByRole("textbox", { name: "Buscar ou criar categoria" });

describe("SeletorCategoria", () => {
  it("mostra a lista inteira, uma categoria por linha", () => {
    montar();
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(CATS);
  });

  it("a busca encolhe a lista, sem diferença de acento", async () => {
    montar();
    await userEvent.type(busca(), "cafe");
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Cafés"]);
  });

  it("clicar escolhe a categoria", async () => {
    const onChange = montar();
    await userEvent.click(screen.getByRole("option", { name: "Cerveja" }));
    expect(onChange).toHaveBeenCalledWith("Cerveja");
  });

  it("categoria que não existe aparece para criar", async () => {
    const onChange = montar();
    await userEvent.type(busca(), "Sobremesas");
    await userEvent.click(screen.getByRole("button", { name: /Criar categoria "Sobremesas"/ }));
    expect(onChange).toHaveBeenCalledWith("Sobremesas");
  });

  it("Enter escolhe a primeira da lista", async () => {
    const onChange = montar();
    await userEvent.type(busca(), "coz{Enter}");
    expect(onChange).toHaveBeenCalledWith("Cozinha");
  });

  it("diz qual categoria está escolhida", () => {
    montar("Adega");
    expect(screen.getByText("Categoria escolhida:")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Adega" })).toHaveAttribute("aria-selected", "true");
  });
});
