// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CategoriasMenu from "./CategoriasMenu";

const CATS = ["Todos", "Adega", "Cafés", "Cerveja", "Cozinha Quente"];
const montar = (ativa = "Todos") => {
  const onEscolher = vi.fn();
  render(<CategoriasMenu categorias={CATS} ativa={ativa} onEscolher={onEscolher} />);
  return onEscolher;
};

describe("CategoriasMenu", () => {
  it("o botão abre todas as categorias de uma vez", async () => {
    montar();
    await userEvent.click(screen.getByRole("button", { name: /Categorias/ }));
    expect(screen.getByRole("dialog", { name: "Escolher categoria" })).toBeInTheDocument();
    for (const c of CATS) expect(screen.getByRole("button", { name: c })).toBeInTheDocument();
  });

  it("a busca encolhe a lista, sem diferença de acento", async () => {
    montar();
    await userEvent.click(screen.getByRole("button", { name: /Categorias/ }));
    await userEvent.type(screen.getByRole("textbox", { name: "Buscar categoria" }), "cafe");
    expect(screen.getByRole("button", { name: "Cafés" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Adega" })).not.toBeInTheDocument();
  });

  it("escolher filtra e fecha o menu", async () => {
    const onEscolher = montar();
    await userEvent.click(screen.getByRole("button", { name: /Categorias/ }));
    await userEvent.click(screen.getByRole("button", { name: "Cerveja" }));
    expect(onEscolher).toHaveBeenCalledWith("Cerveja");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Enter escolhe a primeira encontrada, e Esc fecha", async () => {
    const onEscolher = montar();
    await userEvent.click(screen.getByRole("button", { name: /Categorias/ }));
    await userEvent.type(screen.getByRole("textbox", { name: "Buscar categoria" }), "coz{Enter}");
    expect(onEscolher).toHaveBeenCalledWith("Cozinha Quente");
    await userEvent.click(screen.getByRole("button", { name: /Categorias/ }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("a categoria em uso aparece marcada", async () => {
    montar("Adega");
    await userEvent.click(screen.getByRole("button", { name: /Categorias/ }));
    expect(screen.getByRole("button", { name: "Adega" })).toHaveAttribute("aria-pressed", "true");
  });
});
