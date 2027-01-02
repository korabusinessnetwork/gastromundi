// @vitest-environment jsdom
// Rodada 340: a linha do carrinho que veio do pedido da mesa, dita à vista.
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import MarcaDoPedidoDaMesa from "./MarcaDoPedidoDaMesa";

const DA_MESA = { id: 1, name: "Chope", qty: 1, obs: ["sem gelo"], pedidoDaMesa: "ped1" };
const DA_PESSOA = { id: 1, name: "Chope", qty: 3 };
const texto = (item, itens) => render(<MarcaDoPedidoDaMesa item={item} itens={itens} />).container.textContent;

describe("a marca da linha que veio do pedido da mesa", () => {
  it("aparece só nela, e sozinha enquanto a pessoa não acrescentou nada", () => {
    expect(texto(DA_MESA, [DA_MESA])).toBe("Pedido da mesa");
    expect(texto(DA_PESSOA, [DA_MESA, DA_PESSOA])).toBe("");
  });

  it("diz quanto a pessoa pôs a mais em outra linha, e só fala da observação quando ela não foi junto", () => {
    expect(texto(DA_MESA, [DA_MESA, DA_PESSOA])).toBe("Pedido da mesa. Você pôs mais 3 em outra linha, sem esta observação.");
    expect(texto({ ...DA_MESA, obs: undefined }, [DA_PESSOA])).toBe("Pedido da mesa. Você pôs mais 3 em outra linha.");
    expect(texto(DA_MESA, [DA_MESA, { ...DA_PESSOA, obs: ["sem gelo"] }])).toBe("Pedido da mesa. Você pôs mais 3 em outra linha.");
  });

  // Rodada 349: o toque no cardápio não soma mais na linha com observação, e a pessoa pode ter duas do mesmo item.
  it("com mais de uma linha da pessoa, conta todas, e diz quantas foram sem a observação", () => {
    const COM = { ...DA_PESSOA, obs: ["Sem gelo"], qty: 2 };
    const DISSE = "Pedido da mesa. Você pôs mais ";
    expect(texto(DA_MESA, [DA_MESA, COM, { ...DA_PESSOA, qty: 1 }])).toBe(`${DISSE}3 em outras linhas, 1 sem esta observação.`);
    expect(texto(DA_MESA, [DA_MESA, { ...COM, obs: ["copo alto"] }, DA_PESSOA])).toBe(`${DISSE}5 em outras linhas, sem esta observação.`);
    expect(texto(DA_MESA, [DA_MESA, COM, COM])).toBe(`${DISSE}4 em outras linhas.`);
    expect(texto({ ...DA_MESA, obs: undefined }, [COM, DA_PESSOA])).toBe(`${DISSE}5 em outras linhas.`);
  });

  it("o leitor de tela lê a mudança sem ninguém sair do botão", () => {
    const { container } = render(<MarcaDoPedidoDaMesa item={DA_MESA} itens={[DA_MESA]} />);
    expect(container.querySelector("[aria-live='polite']")).not.toBeNull();
  });

  // Numa tela baixa o botão de mais aparece com a frase abaixo da dobra, e o toque pareceria não ter feito nada.
  it.each(["cart-panel__lista", "carrinho-sheet__corpo"])("cortada pelo fim da lista, a lista desce até ela a cada toque no mais: %s", (classe) => {
    const alturas = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function () { return { bottom: this.className === classe ? 300 : 340 }; });
    try {
      const tela = (itens) => <div className={classe}><MarcaDoPedidoDaMesa item={DA_MESA} itens={itens} /></div>;
      const { container, rerender } = render(tela([DA_MESA]));
      const lista = container.firstChild;
      expect(lista.scrollTop).toBe(0);
      rerender(tela([DA_MESA, { ...DA_PESSOA, qty: 2 }]));
      expect(lista.scrollTop).toBe(48);
      // Tirar, ou a frase já à vista, não mexe na lista.
      rerender(tela([DA_MESA, { ...DA_PESSOA, qty: 1 }]));
      expect(lista.scrollTop).toBe(48);
      alturas.mockImplementation(() => ({ bottom: 300 }));
      rerender(tela([DA_MESA, { ...DA_PESSOA, qty: 5 }]));
      expect(lista.scrollTop).toBe(56);
      alturas.mockImplementation(function () { return { bottom: this.className === classe ? 300 : 200 }; });
      rerender(tela([DA_MESA, { ...DA_PESSOA, qty: 6 }]));
      expect(lista.scrollTop).toBe(56);
    } finally { alturas.mockRestore(); }
  });
});
