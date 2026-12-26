// @vitest-environment jsdom
//
// Ajuste da revisão do aviso do agendado (rodada 298), resíduo do reteste 3 da frente
// do caixa (specs/comandas-e-avisos-que-batem.md): a janela de importar do PDV dizia
// "{marcados} de {candidatos} marcados", com o "marcados" fixo no plural, e com um
// produto só saía "0 de 1 marcados". A palavra concorda com o total, como em "1 de 3
// itens vinculados" da nota pelo XML.
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ModalImportar from "./ModalImportar";

const produto = (id, name) => ({ id, name, category: "Lanches", price: 20 });
const contagem = () => screen.getByText(/ de [\d.]+ marcado/);

function abrir(candidatos) {
  render(<ModalImportar candidatos={candidatos} importando={false} onFechar={vi.fn()} onConfirmar={vi.fn()} />);
}

describe("a contagem do que vai ser importado concorda com o total", () => {
  it("com um produto só, diz 1 de 1 marcado e, desmarcado, 0 de 1 marcado", () => {
    abrir([produto(1, "Misto quente")]);
    expect(contagem()).toHaveTextContent(/^1 de 1 marcado$/);

    fireEvent.click(screen.getByRole("checkbox"));
    expect(contagem()).toHaveTextContent(/^0 de 1 marcado$/);
    expect(screen.getByRole("button", { name: "Importar 0" })).toBeDisabled();
  });

  it("com mais de um, diz N de M marcados", () => {
    abrir([produto(1, "Misto quente"), produto(2, "Bauru"), produto(3, "X-salada")]);
    expect(contagem()).toHaveTextContent(/^3 de 3 marcados$/);

    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    expect(contagem()).toHaveTextContent(/^2 de 3 marcados$/);
    fireEvent.click(screen.getByRole("button", { name: "Marcar estes" }));
    expect(contagem()).toHaveTextContent(/^3 de 3 marcados$/);
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    fireEvent.click(screen.getAllByRole("checkbox")[2]);
    expect(contagem()).toHaveTextContent(/^1 de 3 marcados$/);
  });

  it("com mil ou mais, os dois números e o botão usam o mesmo formato de milhar", () => {
    abrir(Array.from({ length: 1200 }, (_, i) => produto(i + 1, `Produto ${i + 1}`)));
    expect(contagem()).toHaveTextContent(/^1\.200 de 1\.200 marcados$/);
    expect(screen.getByRole("button", { name: "Importar 1.200" })).toBeEnabled();

    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    expect(contagem()).toHaveTextContent(/^1\.199 de 1\.200 marcados$/);
    expect(screen.getByRole("button", { name: "Importar 1.199" })).toBeEnabled();
  });
});
