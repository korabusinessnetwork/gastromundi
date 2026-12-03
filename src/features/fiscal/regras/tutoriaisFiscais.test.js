import { describe, it, expect } from "vitest";
import { tutorialFiscal } from "./tutoriaisFiscais";

describe("tutorialFiscal", () => {
  it("RS tem o passo a passo do próprio estado", () => {
    expect(tutorialFiscal("ie", "rs").passos.join(" ")).toMatch(/sefaz\.rs\.gov\.br/);
    expect(tutorialFiscal("csc", "RS").passos[0]).toMatch(/Receita Estadual do RS/);
  });

  it("outro estado, ou estado desconhecido, recebe o caminho geral", () => {
    expect(tutorialFiscal("ie", "SP").passos.join(" ")).toMatch(/Sintegra/);
    expect(tutorialFiscal("csc", "").titulo).toBe("Não sei como gerar o CSC");
  });

  it("os dois tutoriais dizem em qual campo vai cada informação", () => {
    expect(tutorialFiscal("csc", "SC").passos.join(" ")).toMatch(/campo ID do CSC.*campo Senha do CSC/);
    expect(tutorialFiscal("ie", "SC").passos.join(" ")).toMatch(/campo Inscrição Estadual/);
  });
});
