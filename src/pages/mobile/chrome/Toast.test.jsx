// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import Toast from "./Toast";

const css = (caminho) => readFileSync(join(__dirname, caminho), "utf8");
/** As declarações da regra cujo seletor é exatamente `seletor`, no começo da linha. */
function regra(texto, seletor) {
  const escapado = seletor.replace(/[.]/g, "\\.");
  const achada = texto.match(new RegExp(`(?:^|\\n)${escapado}\\s*\\{([^}]*)\\}`));
  return achada ? achada[1] : "";
}
const zIndex = (texto, seletor) => Number(regra(texto, seletor).match(/z-index:\s*(\d+)/)?.[1]);

/**
 * Segundo ajuste da revisão da rodada 281: o aviso de caixa fechado (Guarda)
 * passou a desenhar o aviso passageiro, mas os dois são fixos e irmãos, e a
 * Guarda (fundo opaco, tela inteira) tinha z-index maior: o "Espere terminar
 * para sair" ficava atrás dela. O jsdom não calcula empilhamento, então a regra
 * é cobrada no CSS. E com `white-space: nowrap` o aviso longo passava da largura
 * do celular e ficava cortado dos dois lados (medido no Chrome a 360px).
 */
describe("o aviso passageiro aparece inteiro, por cima do aviso de caixa fechado", () => {
  const toast = css("Toast.css");
  const guarda = css("Guarda.css");
  const sair = css("../sheets/comanda/SairComEsperas.css");

  it("fica acima da Guarda e abaixo da pergunta de sair", () => {
    expect(zIndex(guarda, ".guarda")).toBeGreaterThan(0);
    expect(zIndex(toast, ".toast")).toBeGreaterThan(zIndex(guarda, ".guarda"));
    expect(zIndex(toast, ".toast")).toBeLessThan(zIndex(sair, ".sair-com-esperas"));
  });

  // Integração das rodadas 280 e 281 (menor da revisão do ajuste b): o aviso
  // não tem botão, e com as frases longas ele fica em cima do Sair da aba
  // Pedido. Recebendo o toque, o Sair ficava sem responder por 6 segundos.
  it("visível, o aviso deixa o toque passar para o que está embaixo", () => {
    expect(regra(toast, ".toast--visible")).not.toMatch(/pointer-events:\s*auto/);
    expect(regra(toast, ".toast")).toMatch(/pointer-events:\s*none/);
  });

  it("quebra a linha dentro da largura da tela, em vez de passar dela", () => {
    const declaracoes = regra(toast, ".toast");
    expect(declaracoes).not.toMatch(/white-space:\s*nowrap/);
    expect(declaracoes).toMatch(/max-width:\s*calc\(100vw - \d+px\)/);
  });
});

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
