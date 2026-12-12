// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import AvisoFalhaNaCarga from "./AvisoFalhaNaCarga";

// Rodada 1.3 da revisão (D-13).
describe("AvisoFalhaNaCarga", () => {
  it("diz o que não carregou e oferece recarregar", () => {
    const recarregar = vi.fn();
    render(<AvisoFalhaNaCarga partes={["o cardápio", "as comandas"]} aoRecarregar={recarregar} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Não conseguimos carregar o cardápio e as comandas.");
    fireEvent.click(screen.getByRole("button", { name: "Recarregar" }));
    expect(recarregar).toHaveBeenCalled();
  });

  it("três ou mais partes saem separadas por vírgula e o último com e", () => {
    render(<AvisoFalhaNaCarga partes={["a equipe", "o cardápio", "o estoque"]} aoRecarregar={() => {}} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Não conseguimos carregar a equipe, o cardápio e o estoque.");
  });

  it("sem nada que falhou, não aparece", () => {
    const { container } = render(<AvisoFalhaNaCarga partes={[]} aoRecarregar={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
