// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import Toast from "./Toast";

/**
 * Ajuste 2 da revisão da rodada 281: o aviso que chega com outro ainda na tela
 * continuava mostrando o texto do anterior. O texto vinha de um ref atualizado
 * depois do desenho, e como o aviso já estava visível nada redesenhava. Assim,
 * "Espere terminar para sair" aparecia como "Comanda 7 em espera".
 */
describe("Toast, o aviso passageiro do celular", () => {
  it("o aviso que troca outro ainda visível aparece na hora", () => {
    const { rerender } = render(<Toast msg="Comanda 7 em espera, siga com a próxima" />);
    expect(screen.getByRole("status")).toHaveTextContent("Comanda 7 em espera, siga com a próxima");
    rerender(<Toast msg="Os pedidos estão sendo enviados. Espere terminar para sair." />);
    expect(screen.getByRole("status")).toHaveTextContent("Os pedidos estão sendo enviados. Espere terminar para sair.");
  });

  it("ao apagar, o último texto fica durante a saída do aviso", () => {
    const { rerender } = render(<Toast msg="Item excluído da comanda." />);
    rerender(<Toast msg="" />);
    expect(screen.getByRole("status")).toHaveTextContent("Item excluído da comanda.");
  });
});
