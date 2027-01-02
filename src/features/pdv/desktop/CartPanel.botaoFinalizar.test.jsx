// @vitest-environment jsdom
//
// Reteste 4 pela tela (rodada 299, achado A1): no computador, o botão verde
// "Finalizar comanda" do rodapé partia o rótulo em duas linhas ("Finalizar" e
// "comanda") com R$ 15,00 ou mais, e com R$ 7,00 mostrava "Finalizar comanda·
// R$ 7,00", sem o espaço antes do ponto. O botão é flex: o texto solto e o
// valor viravam itens do flex, o texto encolhia e quebrava, e o espaço do
// começo do valor sumia, porque espaço no começo de um item de flex é
// descartado.
//
// O jsdom não desenha, então aqui fica o que a marcação e o CSS garantem: o
// rótulo num elemento próprio, que não quebra; o espaço antes do ponto como
// texto de verdade entre o rótulo e o valor, dentro de uma linha comum (não no
// começo de um item de flex); o F9 fora dessa linha; e as regras do CSS que
// seguram o rótulo e tiram o valor quando ele não cabe. O desenho foi medido
// pela tela no espelho (specs/comandas-e-avisos-que-batem.md, "Reteste 4 pela
// tela, o botão Finalizar comanda").
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("@/features/sessao/dados/adminAuth", () => ({ verificarSenhaAdmin: vi.fn() }));
vi.mock("./BotaoReimprimirVia", () => ({ default: () => null }));

import CartPanel from "./CartPanel";
import { formatarReais } from "@/lib/dinheiro";

function montar(itens, { balcao = false } = {}) {
  render(
    <CartPanel
      comanda={{ id: "c12", comanda: "12", items: itens }}
      items={[]}
      onChangeQty={vi.fn()} onChangeObs={vi.fn()} onLancar={vi.fn()} onFinalizar={vi.fn()}
      onRemoveAcumulado={vi.fn()} balcao={balcao}
    />,
  );
  return screen.getByRole("button", { name: /^Finalizar comanda/ });
}

const item = (price) => ({ uid: `i${price}`, name: "Batata Frita", price, qty: 1 });

// Os totais do reteste (R$ 7,00 a R$ 37,00) e os grandes que o caixa pode ver.
const TOTAIS = [7, 15, 24, 32, 37, 1234.56, 12345.67];

describe("CartPanel, o botão Finalizar comanda não parte o rótulo", () => {
  it.each(TOTAIS)("com %s, o rótulo fica inteiro num elemento só, e o F9 fica fora da linha do rótulo e do valor", (total) => {
    const botao = montar([item(total)]);
    const rotulo = botao.querySelector(".cart-panel__finalizar-rotulo");
    expect(rotulo, "o rótulo não tem elemento próprio").not.toBeNull();
    expect(rotulo.textContent).toBe("Finalizar comanda");
    const linha = botao.querySelector(".cart-panel__finalizar-linha");
    expect(linha).not.toBeNull();
    expect(linha.contains(rotulo)).toBe(true);
    const f9 = botao.querySelector("kbd.gm-atalho");
    expect(f9.textContent).toBe("F9");
    expect(linha.contains(f9)).toBe(false);
  });

  it.each(TOTAIS)("com %s, o espaço antes do ponto é texto entre o rótulo e o valor, e não o começo do valor", (total) => {
    const botao = montar([item(total)]);
    const valor = botao.querySelector(".cart-panel__valor-inteiro");
    // O valor começa pelo ponto: um espaço no começo dele some quando ele é item de flex.
    expect(valor.textContent).toBe(`· ${formatarReais(total)}`);
    const antes = valor.previousSibling;
    expect(antes?.nodeType, "falta o espaço entre o rótulo e o valor").toBe(Node.TEXT_NODE);
    expect(antes.textContent).toBe(" ");
    expect(antes.previousSibling).toBe(botao.querySelector(".cart-panel__finalizar-rotulo"));
    expect(valor.parentElement).toBe(botao.querySelector(".cart-panel__finalizar-linha"));
  });

  it.each(TOTAIS)("com %s, o nome do botão continua Finalizar comanda, com o ponto e o valor depois, sem o F9", (total) => {
    const botao = montar([item(total)]);
    expect(botao).toHaveAccessibleName(`Finalizar comanda · ${formatarReais(total)}`);
  });

  // Decisão do dono (26/12, rodada 330): no balcão o botão nunca mostra o total,
  // em tela nenhuma. Ele diz só "Finalizar comanda", com o ícone e o F9, e o
  // total fica no "Total da comanda", logo acima. Antes o valor aparecia só em
  // tela larga, e o rótulo mudava de lugar quando o valor entrava ou saía.
  it.each(TOTAIS)("no modo balcão, com %s, o botão diz só Finalizar comanda, com o ícone e o F9, sem o total", (total) => {
    const botao = montar([item(total)], { balcao: true });
    expect(document.querySelector(".cart-panel--balcao")).not.toBeNull();
    expect(botao.querySelector(".cart-panel__finalizar-rotulo").textContent).toBe("Finalizar comanda");
    expect(botao.querySelector(".cart-panel__finalizar-rotulo svg")).not.toBeNull();
    expect(botao.querySelector("kbd.gm-atalho").textContent).toBe("F9");
    expect(botao.querySelector(".cart-panel__valor-inteiro")).toBeNull();
    expect(botao.textContent).not.toContain("·");
    expect(botao).toHaveAccessibleName("Finalizar comanda");
    // O total continua à vista, no Total da comanda.
    expect(document.querySelector(".cart-panel__total-valor")).toHaveTextContent(formatarReais(total));
  });

  it("sem valor a cobrar, o botão diz só Finalizar comanda, sem ponto solto", () => {
    const botao = montar([{ ...item(0), name: "Água da casa" }]);
    expect(botao.querySelector(".cart-panel__valor-inteiro")).toBeNull();
    expect(botao).toHaveAccessibleName("Finalizar comanda");
    expect(botao.textContent).not.toContain("·");
  });
});

// O CSS não chega ao jsdom; a guarda lê o arquivo, como as outras guardas de CSS
// da suíte. Medido pela tela no espelho, no spec.
describe("CartPanel.css, o que segura o botão Finalizar comanda numa linha", () => {
  const css = readFileSync(join(__dirname, "CartPanel.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const regra = (seletor) => {
    const esc = seletor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = css.match(new RegExp(`(?:^|\\})\\s*${esc}\\s*\\{([^}]*)\\}`));
    return m ? m[1].replace(/\s+/g, " ").trim() : null;
  };

  it("o rótulo não quebra", () => {
    expect(regra(".cart-panel__finalizar-rotulo")).toMatch(/white-space: nowrap/);
  });

  it("a linha do rótulo e do valor tem a altura de uma linha, esconde o que passa dela e não fica mais estreita que o rótulo", () => {
    const linha = regra(".cart-panel__finalizar-linha");
    expect(linha).toMatch(/height: 1lh/);
    expect(linha).toMatch(/overflow: hidden/);
    expect(linha).toMatch(/min-width: min-content/);
  });

  it("o valor continua inteiro, e com o sino continua fora do botão", () => {
    expect(regra(".cart-panel__valor-inteiro")).toMatch(/white-space: nowrap/);
    expect(regra("body:has(.jarvas-bell) .cart-panel__btn-finalizar .cart-panel__valor-inteiro")).toMatch(/display: none/);
  });

  it("com o sino, no computador de 1024 a 1279 px, o ícone sai para o rótulo e o F9 caberem", () => {
    expect(css).toMatch(/@media \(min-width: 1024px\) and \(max-width: 1279px\)\s*\{\s*body:has\(\.jarvas-bell\) \.cart-panel__btn-finalizar \.cart-panel__icone-botao\s*\{\s*display: none;\s*\}/);
  });

  // Revisão do ajuste: sem o limite de baixo, a carteira saía também no tablet
  // (768 a 1023 px), onde o carrinho tem a largura toda e o botão sobra.
  it("abaixo de 1024 px (tablet) a carteira continua no botão com o sino", () => {
    expect(css).not.toMatch(/@media \(max-width: 1279px\)\s*\{\s*body:has\(\.jarvas-bell\) \.cart-panel__btn-finalizar \.cart-panel__icone-botao/);
  });
});
