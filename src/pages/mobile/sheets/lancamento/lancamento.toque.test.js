import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

/**
 * Rodada 293 (g22, QA de 24/12/2026): as chaves 123 e ABC do teclado da mesa,
 * no Lançar pedido do celular, tinham 32x24 e 38x24 px (toque de 31x23 e
 * 37x23), quando a regra do produto pede 44x44 em interface de toque
 * (docs/02_DESIGN_SYSTEM/ESPACAMENTOS.md). A tecla 7 do mesmo teclado tem
 * 109x64.
 *
 * O alvo cresce com a pílula na mesma altura, um pouco mais larga: cada chave
 * ganha a largura do alvo, e a altura vem de uma camada invisível (::before)
 * de 44 px centrada nela. A linha do rótulo passa a ter a mesma altura, para a
 * camada não ser cortada pelo corpo da folha (que rola) nem cobrir a telinha da
 * mesa logo abaixo, e por isso as telinhas descem 14 px. As duas colunas usam a
 * mesma linha, e as telinhas continuam alinhadas.
 *
 * jsdom não faz layout: o guard lê o CSS. A medida no navegador está no spec
 * (specs/caixa-sem-aviso-falso.md).
 */

const css = readFileSync(join(__dirname, "lancamento.css"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "");

/** As declarações da regra `seletor { ... }`, como mapa propriedade -> valor. */
function regra(seletor) {
  const escapado = seletor.replace(/[.*+?^${}()|[\]\\:]/g, "\\$&");
  const achou = css.match(new RegExp(`(?:^|\\})\\s*${escapado}\\s*\\{([^}]*)\\}`));
  if (!achou) return null;
  return Object.fromEntries(
    achou[1].split(";").map((d) => d.trim()).filter(Boolean).map((d) => {
      const i = d.indexOf(":");
      return [d.slice(0, i).trim(), d.slice(i + 1).trim()];
    }),
  );
}

const ALVO = /^(?:var\(--tap-min\)|44px)$/;

describe("o teclado da mesa no celular tem chaves 123 e ABC de 44 px de toque (g22)", () => {
  it("cada chave tem a largura do alvo e serve de base para a camada de toque", () => {
    const chave = regra(".lancar-sheet__toggle-opcao");
    expect(chave).not.toBeNull();
    expect(chave["min-width"]).toMatch(ALVO);
    expect(chave.position).toBe("relative");
  });

  it("a altura do toque vem de uma camada invisível de 44 px, centrada na chave", () => {
    const camada = regra(".lancar-sheet__toggle-opcao::before");
    expect(camada).not.toBeNull();
    expect(camada.content).toBe('""');
    expect(camada.position).toBe("absolute");
    expect(camada.height).toMatch(ALVO);
    expect(camada.top).toBe("50%");
    expect(camada.transform).toBe("translateY(-50%)");
    // Invisível: não pinta nada por cima da pílula.
    expect(camada.background).toBeUndefined();
    expect(camada["background-color"]).toBeUndefined();
  });

  it("o desenho da pílula não muda de altura: a chave continua baixa", () => {
    const chave = regra(".lancar-sheet__toggle-opcao");
    expect(chave["min-height"]).toBe("24px");
    expect(chave.height).toBeUndefined();
  });

  it("a linha do rótulo tem a altura do alvo, nas duas colunas", () => {
    const linha = regra(".lancar-sheet__rotulo-linha");
    expect(linha["min-height"]).toMatch(ALVO);
  });
});

// Ajuste 1 da revisão da rodada 340: o carrinho fecha sozinho quando a lixeira pede que a pessoa leia o
// aviso atrás dele. Medido no Chrome em 390x844, o segundo toque do mesmo gesto punha uma Água no pedido.
// Ajuste 2: quem tira dois itens em sequência toca até 600 ms depois, e 300 ms não bastavam. O tempo maior é só
// de quando a tela fecha o carrinho; no fechamento que a pessoa pediu, continua o de antes.
describe("o fundo do carrinho segura o toque enquanto a folha sai da tela", () => {
  const FUNDO = ".carrinho-sheet__backdrop";
  const ABERTO = ".carrinho-sheet--aberto .carrinho-sheet__backdrop";
  const daGuarda = css.slice(css.search(/\n\.carrinho-sheet__backdrop \{/));
  const bloco = (seletor, onde) => onde.slice(onde.indexOf(`${seletor} {`)).match(/\{([^}]*)\}/)[1];

  it("fechado ele some, para não travar a página, mas só depois da espera; aberto aparece na hora", () => {
    expect(bloco(FUNDO, daGuarda)).toMatch(/visibility: hidden;\s*pointer-events: auto;/);
    expect(bloco(FUNDO, daGuarda)).toMatch(/transition: opacity 300ms [^;]*, visibility 0s var\(--segura-o-toque\);/);
    expect(bloco(ABERTO, daGuarda)).toMatch(/visibility: visible;\s*transition-delay: 0s;/);
  });

  it("300 ms quando a pessoa fecha, 700 ms quando quem fecha é a tela", () => {
    expect(regra(".carrinho-sheet")["--segura-o-toque"]).toBe("300ms");
    expect(regra(".carrinho-sheet--fechou-sozinho")["--segura-o-toque"]).toBe("700ms");
  });

  it("também para quem pediu menos movimento", () => {
    const semMovimento = css.slice(css.lastIndexOf("@media (prefers-reduced-motion: reduce)"));
    expect(bloco(`transition: none;\n  }\n\n  \n  ${FUNDO}`, semMovimento)).toMatch(/transition: visibility 0s var\(--segura-o-toque\);/);
  });
});

// Ajuste 1 da revisão da rodada 347: a folha é presa embaixo, e em tela alta a altura de qualquer coisa abaixo do teclado o
// move também. A frase embaixo do nome troca com o número digitado, então ela tem sempre a altura da maior.
describe("a frase embaixo do nome não muda a altura da folha", () => {
  const LUGAR = ".lancar-sheet__ajuda--reservada";

  it("a frase da vez e a maior delas, invisível, ocupam a mesma célula: a altura é a da maior", () => {
    expect(regra(LUGAR).display).toBe("grid");
    const daVez = regra(`${LUGAR} > span`);
    const maior = regra(`${LUGAR}::after`);
    expect(daVez["grid-area"]).toBe("1 / 1");
    expect(maior["grid-area"]).toBe("1 / 1");
    expect(maior.content).toBe("attr(data-reserva)");
    expect(maior.visibility).toBe("hidden");
  });

  it("a tecla parada parece parada", () => {
    expect(Number(regra(".lancar-sheet__tecla:disabled").opacity)).toBeLessThan(0.7);
  });
});

// Rodada 350: o Montar de novo entra ao lado do Tirar do pedido. Em 360 px os dois cabem numa linha (medido no spec), e com a
// letra do celular aumentada um vai para baixo do outro, em vez de um passar por cima.
describe("as duas saídas do item que precisa ser montado de novo", () => {
  it("têm 44 px de toque, na largura toda do item, e quebram quando não cabem", () => {
    const linha = regra(".carrinho-sheet__saidas");
    expect(linha.flex).toBe("1 0 100%");
    expect(linha["flex-wrap"]).toBe("wrap");
    expect(regra(".carrinho-sheet__montar")["min-height"]).toMatch(ALVO);
    expect(regra(".carrinho-sheet__tirar")["min-height"]).toMatch(ALVO);
  });
});
