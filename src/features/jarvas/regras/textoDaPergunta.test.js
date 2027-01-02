import { describe, it, expect } from "vitest";
import { normalizarPergunta, distanciaDeEdicao, errosAceitos } from "./textoDaPergunta";

describe("normalizarPergunta (vindo do protótipo da rodada 217)", () => {
  it("tira acento, caixa, pontuação e letra repetida, e abre a abreviação", () => {
    expect(normalizarPergunta("Qto entrou HJ???")).toBe("quanto entrou hoje");
    expect(normalizarPergunta("Oiii, vc tá aí?")).toBe("oi voce esta ai");
    expect(normalizarPergunta("vendas 15/11")).toBe("vendas 15/11");
  });

  it("texto vazio, nulo ou só pontuação vira vazio", () => {
    expect(normalizarPergunta("")).toBe("");
    expect(normalizarPergunta(null)).toBe("");
    expect(normalizarPergunta("???")).toBe("");
  });

  it("caractere invisível não separa a palavra", () => {
    expect(normalizarPergunta("ven\u200bdas")).toBe("vendas");
  });
});

describe("distância de edição", () => {
  it("conta troca de letras vizinhas como um erro e para no teto", () => {
    expect(distanciaDeEdicao("fatuei", "faturei")).toBe(1);
    expect(distanciaDeEdicao("vnedas", "vendas")).toBe(1);
    expect(distanciaDeEdicao("abc", "xyzxyz", 2)).toBe(3);
  });

  it("palavra curta não aceita erro", () => {
    expect(errosAceitos("pix")).toBe(0);
    expect(errosAceitos("caixa")).toBe(1);
    expect(errosAceitos("faturamento")).toBe(2);
  });
});
