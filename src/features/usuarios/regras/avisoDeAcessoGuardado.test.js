import { describe, it, expect, beforeEach } from "vitest";
import {
  CHAVE_AVISO_DE_ACESSO, guardarAvisoDeAcesso, avisoDeAcessoQueVolta, esquecerAvisoDeAcesso,
} from "./avisoDeAcessoGuardado";

// Reteste 3 pela tela (rodada 300): o aviso de cargo mudado fica guardado na aba
// até o Entendi, e só volta para o mesmo login, no mesmo estabelecimento, com o
// mesmo cargo que a releitura do cadastro trouxer.

/** Um sessionStorage de mentira, com o mesmo jeito do de verdade. */
function armazenamento() {
  const dados = new Map();
  return {
    getItem: (chave) => (dados.has(chave) ? dados.get(chave) : null),
    setItem: (chave, valor) => { dados.set(chave, String(valor)); },
    removeItem: (chave) => { dados.delete(chave); },
    dados,
  };
}

const FRASE = "Seu cargo mudou para Caixa. Algumas telas saíram do seu menu.";
const DO_GIL = { conta: "auth-gil", estabelecimento: "tenant-a", cargo: "caixa" };

let aba;
beforeEach(() => { aba = armazenamento(); });

describe("o aviso de acesso guardado na aba (reteste 3 pela tela da rodada 300)", () => {
  it("guarda só a frase, o cargo novo, a conta e o estabelecimento", () => {
    guardarAvisoDeAcesso({ ...DO_GIL, mensagem: FRASE, token: "eyJ...", email: "gil@a.kora", permissions: { pdv: true } }, aba);

    expect(JSON.parse(aba.getItem(CHAVE_AVISO_DE_ACESSO))).toEqual({ ...DO_GIL, mensagem: FRASE });
    expect(aba.dados.size).toBe(1);
  });

  it("volta para o mesmo login, no mesmo estabelecimento, com o mesmo cargo", () => {
    guardarAvisoDeAcesso({ ...DO_GIL, mensagem: FRASE }, aba);

    expect(avisoDeAcessoQueVolta(DO_GIL, aba)).toBe(FRASE);
    // Continua guardado até o Entendi.
    expect(avisoDeAcessoQueVolta(DO_GIL, aba)).toBe(FRASE);
  });

  it.each([
    ["outro login", { conta: "auth-outro" }],
    ["outro estabelecimento", { estabelecimento: "tenant-b" }],
  ])("não volta para %s, e sai da aba", (_caso, diferente) => {
    guardarAvisoDeAcesso({ ...DO_GIL, mensagem: FRASE }, aba);

    expect(avisoDeAcessoQueVolta({ ...DO_GIL, ...diferente }, aba)).toBeNull();
    expect(aba.getItem(CHAVE_AVISO_DE_ACESSO)).toBeNull();
  });

  it("não volta quando a releitura traz outro cargo (o cargo mudou de novo), e sai da aba", () => {
    guardarAvisoDeAcesso({ ...DO_GIL, mensagem: FRASE }, aba);

    expect(avisoDeAcessoQueVolta({ ...DO_GIL, cargo: "garcom" }, aba)).toBeNull();
    expect(aba.getItem(CHAVE_AVISO_DE_ACESSO)).toBeNull();
    expect(avisoDeAcessoQueVolta(DO_GIL, aba)).toBeNull();
  });

  it("esquecer tira da aba", () => {
    guardarAvisoDeAcesso({ ...DO_GIL, mensagem: FRASE }, aba);
    esquecerAvisoDeAcesso(aba);

    expect(aba.getItem(CHAVE_AVISO_DE_ACESSO)).toBeNull();
    expect(avisoDeAcessoQueVolta(DO_GIL, aba)).toBeNull();
  });

  it("sem conta, sem cargo ou sem frase não guarda nada", () => {
    guardarAvisoDeAcesso({ ...DO_GIL, conta: null, mensagem: FRASE }, aba);
    guardarAvisoDeAcesso({ ...DO_GIL, cargo: undefined, mensagem: FRASE }, aba);
    guardarAvisoDeAcesso({ ...DO_GIL, mensagem: "" }, aba);

    expect(aba.dados.size).toBe(0);
  });

  it("o que não é um aviso guardado por aqui não aparece, e sai da aba", () => {
    for (const bruto of ["{quebrado", "null", "42", JSON.stringify({ ...DO_GIL, mensagem: 7 }), JSON.stringify({ ...DO_GIL })]) {
      aba.setItem(CHAVE_AVISO_DE_ACESSO, bruto);
      expect(avisoDeAcessoQueVolta(DO_GIL, aba)).toBeNull();
      expect(aba.getItem(CHAVE_AVISO_DE_ACESSO)).toBeNull();
    }
  });

  it("o navegador sem armazenamento não quebra a tela", () => {
    const quebrado = {
      getItem: () => { throw new Error("SecurityError"); },
      setItem: () => { throw new Error("QuotaExceededError"); },
      removeItem: () => { throw new Error("SecurityError"); },
    };

    expect(() => guardarAvisoDeAcesso({ ...DO_GIL, mensagem: FRASE }, quebrado)).not.toThrow();
    expect(avisoDeAcessoQueVolta(DO_GIL, quebrado)).toBeNull();
    expect(() => esquecerAvisoDeAcesso(quebrado)).not.toThrow();
    expect(() => guardarAvisoDeAcesso({ ...DO_GIL, mensagem: FRASE }, null)).not.toThrow();
    expect(avisoDeAcessoQueVolta(DO_GIL, null)).toBeNull();
  });
});
