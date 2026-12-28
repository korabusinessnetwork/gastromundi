// Guarda da rodada 301, ajuste 1: `@page` sem nome vale para o documento inteiro.
//
// O app é uma página só, e o CSS de uma tela aberta uma vez fica carregado até recarregar.
// Um `@page { size: A4 }` solto na folha dos QR Codes mudava o papel de tudo que aquele
// computador imprimisse depois, e o cupom fiscal, que usa o papel da impressora de 80 mm,
// saía em A4. Aqui a página de impressão tem nome (`@page folha-qr`), e só o elemento que
// a pede (`page: folha-qr`) sai nela.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative } from "path";

const RAIZ = join(__dirname, "..");

function folhasDeEstilo(dir) {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return folhasDeEstilo(caminho);
    return nome.endsWith(".css") ? [caminho] : [];
  });
}

/** O nome de cada `@page` do texto; vazio quando não tem ("@page {" e "@page :first {"). */
function paginas(css) {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/@page\b\s*([^\s:{]*)/gi)].map((m) => m[1]);
}

const FOLHAS = folhasDeEstilo(RAIZ).map((caminho) => ({ onde: relative(RAIZ, caminho), css: readFileSync(caminho, "utf8") }));

describe("página de impressão", () => {
  it("nenhum CSS do app muda o papel do documento inteiro", () => {
    expect(FOLHAS.length).toBeGreaterThan(50);
    expect(FOLHAS.filter(({ css }) => paginas(css).includes("")).map(({ onde }) => onde)).toEqual([]);
  });

  it("toda página com nome é pedida por alguém no mesmo arquivo, senão o papel dela não vale", () => {
    const semUso = FOLHAS.flatMap(({ onde, css }) => paginas(css).filter((nome) => nome && !new RegExp(`[;{\\s]page:\\s*${nome}\\s*;`).test(css)).map((nome) => `${onde}: ${nome}`));
    expect(semUso).toEqual([]);
  });

  it("a guarda reconhece as formas sem nome", () => {
    expect(paginas("@media print { @page { size: A4 } }")).toEqual([""]);
    expect(paginas("@page{margin:0} @page :first { margin: 0 } @page:left{}")).toEqual(["", "", ""]);
    expect(paginas("/* @page { } */ @page folha-qr { size: A4 }\n@page folha-qr:first { margin: 0 }")).toEqual(["folha-qr", "folha-qr"]);
  });
});
