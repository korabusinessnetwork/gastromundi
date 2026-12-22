// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import AvisoInternetVoltou from "./AvisoInternetVoltou";

// Rodada 235. Quando ele aparece está em AppContext.trocaDeLogin.outrasAbas.test.jsx.
describe("AvisoInternetVoltou", () => {
  it("diz o que fazer, e deixa a pessoa terminar o que está fazendo", () => {
    const recarregar = vi.fn();
    const dispensar = vi.fn();
    render(<AvisoInternetVoltou aoRecarregar={recarregar} aoDispensar={dispensar} />);
    expect(screen.getByRole("status")).toHaveTextContent("A internet voltou. Recarregue para ver as vendas de hoje e o que mudou nos outros aparelhos.");
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(dispensar).toHaveBeenCalledTimes(1);
    expect(recarregar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Recarregar" }));
    expect(recarregar).toHaveBeenCalledTimes(1);
  });
});
