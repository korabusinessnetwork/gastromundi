// @vitest-environment jsdom
//
// Reteste 3 pela tela (rodada 299): a pergunta do Finalizar comanda dizia
// "1 item consumidos", com "consumidos" fixo no plural. A contagem concorda com
// o número: "1 item consumido" e "N itens consumidos".
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";

vi.mock("@/features/sessao/dados/adminAuth", () => ({ verificarSenhaAdmin: vi.fn() }));
vi.mock("./BotaoReimprimirVia", () => ({ default: () => null }));

import CartPanel from "./CartPanel";

const BATATA = { uid: "i1", name: "Batata Frita", price: 15, qty: 1 };
const SUCO_CANCELADO = {
  uid: "i2", name: "Suco de Laranja", price: 9, qty: 1,
  cancelado: true, motivoCancelamento: "cliente desistiu", autorizadoPor: "Ana Admin",
};

function abrirAPergunta({ lancados = [], novos = [] } = {}) {
  render(
    <CartPanel
      comanda={{ id: "c12", comanda: "12", items: lancados }}
      items={novos}
      onChangeQty={vi.fn()} onChangeObs={vi.fn()} onLancar={vi.fn()} onFinalizar={vi.fn()}
      onRemoveAcumulado={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /^Finalizar comanda/ }));
  return screen.getByText("Finalizar comanda?").parentElement;
}

// A linha da contagem, lida inteira, para o teste mostrar o que a tela diz.
const contagem = (pergunta) => within(pergunta).getByText(/consumid/).textContent;

describe("CartPanel, a pergunta do Finalizar comanda conta os itens no singular e no plural", () => {
  it("com 1 item diz 1 item consumido, no singular (o caso do reteste)", () => {
    const pergunta = abrirAPergunta({ lancados: [BATATA] });
    expect(contagem(pergunta)).toBe("1 item consumido");
    expect(pergunta).not.toHaveTextContent("consumidos");
    expect(pergunta).toHaveTextContent("R$ 15,00");
  });

  it("o item cancelado não conta: a Batata e o Suco cancelado dão 1 item consumido", () => {
    const pergunta = abrirAPergunta({ lancados: [BATATA, SUCO_CANCELADO] });
    expect(contagem(pergunta)).toBe("1 item consumido");
  });

  it("com mais de um, diz itens consumidos, somando a quantidade e o que ainda não foi lançado", () => {
    const pergunta = abrirAPergunta({
      lancados: [{ ...BATATA, qty: 2 }],
      novos: [{ uid: "n1", name: "Refrigerante", price: 6, qty: 1 }],
    });
    expect(contagem(pergunta)).toBe("3 itens consumidos");
  });

  it("uma linha com quantidade 1 e outra com 1 também viram 2 itens consumidos", () => {
    const pergunta = abrirAPergunta({ lancados: [BATATA, { ...BATATA, uid: "i3", name: "Pastel" }] });
    expect(contagem(pergunta)).toBe("2 itens consumidos");
  });
});
