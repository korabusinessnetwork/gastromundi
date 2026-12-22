// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import FaltamVendasModal from "./FaltamVendasModal";

// Rodada 235. Quando ela entra no lugar das janelas do caixa está em DesktopLayout.test.jsx.
describe("FaltamVendasModal", () => {
  it("diz o que falta e o que fazer, com o foco em Recarregar", () => {
    const recarregar = vi.fn();
    const fechar = vi.fn();
    render(<FaltamVendasModal antesDe="fechar o caixa" onRecarregar={recarregar} onClose={fechar} />);
    expect(screen.getByRole("alertdialog", { name: "Faltam as vendas de hoje nesta tela" }))
      .toHaveTextContent("Com a internet de volta, recarregue antes de fechar o caixa.");
    expect(screen.getByRole("button", { name: "Recarregar" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(fechar).toHaveBeenCalledTimes(1);
    expect(recarregar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Recarregar" }));
    expect(recarregar).toHaveBeenCalledTimes(1);
  });
});
