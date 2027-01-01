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
    expect(tutorialFiscal("csc", "SC").passos.join(" ")).toMatch(/campo Número do CSC.*campo Senha do CSC/);
    expect(tutorialFiscal("csc", "RS").passos.join(" ")).toMatch(/campo Número do CSC.*campo Senha do CSC/);
    expect(tutorialFiscal("ie", "SC").passos.join(" ")).toMatch(/campo Inscrição Estadual/);
  });

  it("a empresa sem Inscrição Estadual é caso do contador, sem atalho de isenta (T-19)", () => {
    for (const uf of ["RS", "SP"]) {
      const dica = tutorialFiscal("ie", uf).dica;
      expect(dica).toMatch(/contador/);
      expect(dica).not.toMatch(/A empresa é isenta de IE/);
    }
  });
});
