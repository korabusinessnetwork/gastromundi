// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, fireEvent } from "@testing-library/react";
import BotaoDeObservacao from "./BotaoDeObservacao";
import ObservacoesDoItem from "./ObservacoesDoItem";

/**
 * Rodada 343: o Obs. é um só, na Frente de Caixa e no celular do garçom. O caminho inteiro está nos testes das duas
 * telas; aqui, o que elas não enxergam: o tamanho do toque e da letra, que o jsdom não desenha, e o teclado que abre.
 */
const CHOPE = { id: 1, name: "Chope", price: 13, qty: 1 };
const semComentarios = (caminho) => readFileSync(join(__dirname, caminho), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const css = semComentarios("ObservacoesDoItem.css");
const regra = (seletor) => css.slice(css.indexOf(`${seletor} {`)).match(/\{([^}]*)\}/)[1];

describe("os alvos do Obs. têm 44 px, nas duas telas", () => {
  it.each([".botao-de-observacao", ".observacao-do-item__tirar", ".observacao-do-item__confirmar"])("%s", (seletor) => {
    expect(regra(seletor)).toMatch(/min-width: var\(--tap-min\);/);
    expect(regra(seletor)).toMatch(/min-height: var\(--tap-min\);/);
  });

  // Confirmada no toque em outro botão, a etiqueta entra no lugar do campo: com outra altura, a lista andaria
  // embaixo do dedo, e o toque cairia ao lado.
  it("o campo e a etiqueta de uma linha têm a mesma altura", () => {
    expect(regra(".observacao-do-item,\n.observacao-do-item__campo")).toMatch(/min-height: calc\(var\(--tap-min\) \+ 2px\);/);
  });

  it("no celular a letra do campo tem 16 px, senão o Safari dá zoom", () => {
    expect(semComentarios("../../../pages/MobilePage.css")).toMatch(/\.mobile-page input,[^{]*\{\s*font-size: max\(16px, var\(--fs-base\)\);/);
    // A regra do campo não pode ganhar da do celular.
    expect(regra(".observacao-do-item__entrada")).not.toMatch(/!important/);
  });
});

describe("o teclado do celular não tapa o campo", () => {
  it("a tela encolhe quando ele abre, e a lista desce até o campo e o botão de confirmar", () => {
    const desceu = vi.fn();
    Element.prototype.scrollIntoView = desceu;
    try {
      const nada = () => {};
      const { rerender } = render(<ObservacoesDoItem item={CHOPE} escrevendo="" onEscrever={nada} onConfirmar={nada} onDesistir={nada} onTirar={nada} />);
      const linha = screen.getByRole("textbox").parentElement;
      expect(linha).toContainElement(screen.getByRole("button", { name: "Confirmar" }));
      expect(desceu.mock.contexts).toEqual([linha]);
      fireEvent(window, new Event("resize"));
      expect(desceu.mock.contexts).toEqual([linha, linha]);
      expect(desceu).toHaveBeenLastCalledWith({ block: "nearest" });
      rerender(<ObservacoesDoItem item={CHOPE} onEscrever={nada} onConfirmar={nada} onDesistir={nada} onTirar={nada} />);
      fireEvent(window, new Event("resize"));
      expect(desceu).toHaveBeenCalledTimes(2);
    } finally { delete Element.prototype.scrollIntoView; }
  });
});

describe("o botão", () => {
  it("fica aceso quando o item tem observação, ou está ganhando uma", () => {
    const { rerender } = render(<BotaoDeObservacao item={CHOPE} onAbrir={() => {}} />);
    const botao = screen.getByRole("button", { name: "Adicionar observação em Chope" });
    expect(botao).not.toHaveClass("botao-de-observacao--ativo");
    rerender(<BotaoDeObservacao item={{ ...CHOPE, obs: ["sem gelo"] }} onAbrir={() => {}} />);
    expect(botao).toHaveClass("botao-de-observacao--ativo");
    rerender(<BotaoDeObservacao item={CHOPE} escrevendo="" onAbrir={() => {}} />);
    expect(botao).toHaveClass("botao-de-observacao--ativo");
    // A cor do aceso não pode perder para a do botão, como acontecia na Frente de Caixa.
    expect(css.indexOf(".botao-de-observacao--ativo {")).toBeGreaterThan(css.indexOf(".botao-de-observacao {"));
  });
});
