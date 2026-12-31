import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Ajuste 1 da revisão da rodada 343: a lista diz a observação de cada item, e o CSS a cortava com reticências. Em
 * 360 px, "1× Pão na chapa “alergia a gergelim”, 2× Chope" aparecia como "1× Pão na chapa “alerg...". O jsdom não
 * desenha o corte, então o que se cobra aqui é o CSS; as medidas no Chrome estão em specs/observacao-no-celular.md.
 */
const css = readFileSync(join(__dirname, "EsperasSheet.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** Tudo o que o CSS diz de uma classe, em todas as regras em que ela aparece. */
const regras = (classe) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter(([, seletor]) => new RegExp(`\\.${classe}(?![\\w-])`).test(seletor)).map(([, , corpo]) => corpo).join("\n");

describe("a lista Pedidos em espera", () => {
  it("mostra os itens inteiros, com a observação: o texto quebra em linhas, e nada o corta", () => {
    const itens = regras("esperas-sheet__itens");
    expect(itens).toMatch(/overflow-wrap: anywhere;/);
    expect(itens).not.toMatch(/nowrap|ellipsis|line-clamp|overflow: hidden|(?<!line-)height:/);
  });

  it("com os pedidos mais altos, quem rola é a lista, e o Enviar todos continua à vista", () => {
    expect(regras("esperas-sheet__lista")).toMatch(/overflow-y: auto;/);
    expect(regras("esperas-sheet__lista")).toMatch(/min-height: 0;/);
    expect(regras("esperas-sheet__footer")).toMatch(/flex-shrink: 0;/);
  });
});
