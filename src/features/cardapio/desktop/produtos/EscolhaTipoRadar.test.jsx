// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import EscolhaTipoRadar from "./EscolhaTipoRadar";

const opcoes = [{ valor: "1", rotulo: "Comida" }, { valor: "2", rotulo: "Bebida" }, { valor: "outro", rotulo: "Outro" }];

describe("EscolhaTipoRadar", () => {
  it("mostra a pergunta e uma opção por tipo, marcando a atual", () => {
    render(<EscolhaTipoRadar opcoes={opcoes} valor="2" onEscolher={() => {}} />);
    expect(screen.getByRole("radiogroup", { name: /tipo/i })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Bebida" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "Comida" }).getAttribute("aria-checked")).toBe("false");
  });

  it("tocar numa opção avisa o valor", () => {
    const onEscolher = vi.fn();
    render(<EscolhaTipoRadar opcoes={opcoes} valor={null} onEscolher={onEscolher} />);
    fireEvent.click(screen.getByRole("radio", { name: "Outro" }));
    expect(onEscolher).toHaveBeenCalledWith("outro");
  });
});
