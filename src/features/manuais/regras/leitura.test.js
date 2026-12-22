import { describe, it, expect } from "vitest";
import { minutosDeLeitura, partesComRotulos, PALAVRAS_POR_MINUTO } from "./leitura";

function artigoComPalavras(n) {
  return {
    titulo: "Um",
    resumo: "Dois",
    secoes: [{ titulo: "Tres", passos: [Array.from({ length: n - 3 }, () => "palavra").join(" ")] }],
  };
}

describe("minutosDeLeitura", () => {
  it("lê no ritmo de 200 palavras por minuto, contando título, resumo, seções, passos e dicas", () => {
    expect(PALAVRAS_POR_MINUTO).toBe(200);
    expect(minutosDeLeitura(artigoComPalavras(200))).toBe(1);
    expect(minutosDeLeitura(artigoComPalavras(201))).toBe(2);
    expect(minutosDeLeitura(artigoComPalavras(450))).toBe(3);
    const comDica = artigoComPalavras(200);
    comDica.secoes[0].dica = "mais uma";
    expect(minutosDeLeitura(comDica)).toBe(2);
  });

  it("artigo curto conta como 1 minuto, nunca zero", () => {
    expect(minutosDeLeitura({ titulo: "Oi", resumo: "", secoes: [] })).toBe(1);
  });
});

describe("partesComRotulos, o rótulo de tela entre aspas curvas", () => {
  it("separa o rótulo do resto do texto, sem perder nenhum caractere", () => {
    const texto = "Toque em “Abrir caixa” e depois em “Confirmar”.";
    const partes = partesComRotulos(texto);
    expect(partes).toEqual([
      { tipo: "texto", valor: "Toque em " },
      { tipo: "rotulo", valor: "Abrir caixa" },
      { tipo: "texto", valor: " e depois em " },
      { tipo: "rotulo", valor: "Confirmar" },
      { tipo: "texto", valor: "." },
    ]);
  });

  it("texto sem aspas curvas é uma parte só", () => {
    expect(partesComRotulos("Conte o troco.")).toEqual([{ tipo: "texto", valor: "Conte o troco." }]);
  });

  it("aspas sem fechar e aspas vazias ficam como texto", () => {
    expect(partesComRotulos("Toque em “Abrir caixa")).toEqual([{ tipo: "texto", valor: "Toque em “Abrir caixa" }]);
    expect(partesComRotulos("Nada em “”.")).toEqual([{ tipo: "texto", valor: "Nada em “”." }]);
  });

  it("rótulo logo no começo do texto", () => {
    expect(partesComRotulos("“Salvar” grava tudo.")).toEqual([
      { tipo: "rotulo", valor: "Salvar" },
      { tipo: "texto", valor: " grava tudo." },
    ]);
  });
});
