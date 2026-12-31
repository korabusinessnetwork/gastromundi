import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Rodada 347: o que o jsdom não desenha. Os números medidos no Chrome estão em specs/mudar-mesa-pelo-celular.md, seção 7.
 */
const ler = (...caminho) => readFileSync(join(__dirname, ...caminho), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** O que o CSS diz de uma classe fora de qualquer @media, ou dentro do que casa com `media`. */
function regras(css, classe, media = null) {
  const blocos = [...css.matchAll(/@media([^{]+)\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)];
  const texto = media ? blocos.filter(([, qual]) => media.test(qual)).map(([, , corpo]) => corpo).join("\n") : blocos.reduce((s, [tudo]) => s.replace(tudo, ""), css);
  return [...texto.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, seletor]) => new RegExp(`\\.${classe}(?![\\w-])`).test(seletor)).map(([, , corpo]) => corpo).join("\n");
}
const janela = ler("MudarMesaSheet.css");
const folha = ler("DetalheComandaSheet.css");
const guarda = ler("..", "..", "chrome", "Guarda.css");
const pagina = ler("..", "..", "..", "MobilePage.css");
const DEITADO = /max-height: 480px/;

describe("a janela de mudar a mesa", () => {
  it("fica presa no alto, onde o teclado do iPhone, que sobe por cima da página, não alcança", () => {
    expect(regras(janela, "mudar-mesa")).toMatch(/align-items: flex-start;/);
    expect(regras(janela, "mudar-mesa__painel")).not.toMatch(/bottom:/);
  });

  it("os alvos têm 44 px ou mais", () => {
    expect(regras(janela, "mudar-mesa__campo")).toMatch(/min-height: 48px;/);
    expect(regras(janela, "mudar-mesa__salvar")).toMatch(/min-height: 48px;/);
    expect(regras(janela, "mudar-mesa__fechar")).toMatch(/width: var\(--tap-min\);\s*height: var\(--tap-min\);/);
    expect(regras(folha, "detalhe-comanda-sheet__mesa")).toMatch(/min-height: var\(--tap-min\);/);
  });

  it("deitado, os campos vão lado a lado e o Salvar para a linha do título", () => {
    expect(regras(janela, "mudar-mesa__campos", DEITADO)).toMatch(/grid-template-columns: 1fr 1fr;/);
    expect(regras(janela, "mudar-mesa__salvar", DEITADO)).toMatch(/grid-area: 1 \/ 2;/);
  });

  it("a mesa comprida é cortada no botão da folha, e não empurra o Mudar mesa para fora", () => {
    expect(regras(folha, "detalhe-comanda-sheet__mesa")).toMatch(/max-width: 100%;/);
    expect(regras(folha, "detalhe-comanda-sheet__mesa-atual")).toMatch(/text-overflow: ellipsis;/);
    expect(regras(folha, "detalhe-comanda-sheet__mesa-mudar")).toMatch(/flex-shrink: 0;/);
  });
});

describe("o aviso Caixa fechado com os Manuais", () => {
  it("deitado, o Manuais fica ao lado do Sair, que continua à vista", () => {
    expect(regras(guarda, "guarda__discretos")).toMatch(/flex-direction: column;/);
    expect(regras(guarda, "guarda__discretos", DEITADO)).toMatch(/flex-direction: row;/);
  });

  // Descontada dos 52 px, a folga de 34 px do iPhone sem botão deixava 20 px para o texto.
  it("o Fechar os manuais soma a folga de baixo do aparelho, como a barra de abas", () => {
    expect(regras(pagina, "mobile-page__fechar-manuais")).toMatch(/min-height: calc\(52px \+ env\(safe-area-inset-bottom, 0px\)\);/);
  });
});
