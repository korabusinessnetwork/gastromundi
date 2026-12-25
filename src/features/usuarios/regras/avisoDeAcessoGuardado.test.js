import { describe, it, expect, beforeEach } from "vitest";
import {
  CHAVE_AVISO_DE_ACESSO, guardarAvisoDeAcesso, avisoDeAcessoQueVolta, esquecerAvisoDeAcesso,
} from "./avisoDeAcessoGuardado";
import { fraseDoCargoMudado } from "./acessoMudado";

// Reteste 3 pela tela (rodada 300): o aviso de cargo mudado fica guardado na aba
// até o Entendi, e só volta para o mesmo login, no mesmo estabelecimento, com o
// mesmo cargo que a releitura do cadastro trouxer.
//
// Segundo ajuste da revisão do reteste 3: a aba guarda só a conta, o estabelecimento
// e o cargo, sem a frase, e o que volta é só a frase do cargo, montada pelo cargo
// guardado (fraseDoCargoMudado, a mesma do aviso da tela). A parte do menu ("Algumas
// telas saíram do seu menu.") só a tela de antes do F5 confirmava (sonda R1).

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

// A frase da tela antes do F5, e a que volta depois dele.
const FRASE = "Seu cargo mudou para Caixa. Algumas telas saíram do seu menu.";
const DO_CARGO = "Seu cargo mudou para Caixa.";
const DO_GIL = { conta: "auth-gil", estabelecimento: "tenant-a", cargo: "caixa" };

let aba;
beforeEach(() => { aba = armazenamento(); });

describe("o aviso de acesso guardado na aba (reteste 3 pela tela da rodada 300)", () => {
  it("guarda só a conta, o estabelecimento e o cargo novo, sem a frase", () => {
    guardarAvisoDeAcesso({ ...DO_GIL, mensagem: FRASE, token: "eyJ...", email: "gil@a.kora", permissions: { pdv: true } }, aba);

    expect(JSON.parse(aba.getItem(CHAVE_AVISO_DE_ACESSO))).toEqual(DO_GIL);
    expect(aba.getItem(CHAVE_AVISO_DE_ACESSO)).not.toMatch(/mudou|menu/);
    expect(aba.dados.size).toBe(1);
  });

  it("volta para o mesmo login, no mesmo estabelecimento, com o mesmo cargo, só com a frase do cargo", () => {
    guardarAvisoDeAcesso(DO_GIL, aba);

    expect(avisoDeAcessoQueVolta(DO_GIL, aba)).toBe(DO_CARGO);
    // Continua guardado até o Entendi.
    expect(avisoDeAcessoQueVolta(DO_GIL, aba)).toBe(DO_CARGO);
  });

  it("a frase que volta é a do cargo guardado, montada como na tela", () => {
    guardarAvisoDeAcesso({ ...DO_GIL, cargo: "gerente" }, aba);
    expect(avisoDeAcessoQueVolta({ ...DO_GIL, cargo: "gerente" }, aba)).toBe(fraseDoCargoMudado("gerente"));

    // Cargo que o sistema não conhece: só diz que o cargo mudou, sem o nome cru.
    guardarAvisoDeAcesso({ ...DO_GIL, cargo: "estagiario" }, aba);
    expect(avisoDeAcessoQueVolta({ ...DO_GIL, cargo: "estagiario" }, aba)).toBe("Seu cargo mudou.");
  });

  it("o aviso guardado no formato de antes, com a frase inteira, continua valendo, mas volta só a frase do cargo", () => {
    aba.setItem(CHAVE_AVISO_DE_ACESSO, JSON.stringify({ ...DO_GIL, mensagem: FRASE }));

    expect(avisoDeAcessoQueVolta(DO_GIL, aba)).toBe(DO_CARGO);
    // E sai da aba como qualquer outro quando não bate.
    expect(avisoDeAcessoQueVolta({ ...DO_GIL, cargo: "garcom" }, aba)).toBeNull();
    expect(aba.getItem(CHAVE_AVISO_DE_ACESSO)).toBeNull();
  });

  // Revisão do segundo ajuste (sonda S5): o formato de antes não era um só. No
  // primeiro guardado (6214f8ec), a mesma chave guardava também o aviso de telas sem
  // mudança de cargo, com o cargo de sempre. Lido como aviso de cargo, ele diria
  // "Seu cargo mudou para Gerente." a quem nunca teve o cargo mudado.
  it("o aviso de telas guardado no primeiro formato, com o cargo de sempre, não volta como aviso de cargo, e sai da aba", () => {
    const DO_GERENTE = { conta: "auth-gerente", estabelecimento: "tenant-a", cargo: "gerente" };
    aba.setItem(CHAVE_AVISO_DE_ACESSO, JSON.stringify({
      ...DO_GERENTE, mensagem: "O administrador mudou o seu acesso. Algumas telas saíram do seu menu.",
    }));

    expect(avisoDeAcessoQueVolta(DO_GERENTE, aba)).toBeNull();
    expect(aba.getItem(CHAVE_AVISO_DE_ACESSO)).toBeNull();
  });

  it("o guardado com a frase que não é texto nunca foi escrito por aqui: não volta, e sai da aba", () => {
    aba.setItem(CHAVE_AVISO_DE_ACESSO, JSON.stringify({ ...DO_GIL, mensagem: 123 }));

    expect(avisoDeAcessoQueVolta(DO_GIL, aba)).toBeNull();
    expect(aba.getItem(CHAVE_AVISO_DE_ACESSO)).toBeNull();
  });

  it("o aviso de cargo sem rótulo conhecido, no formato de antes, continua valendo", () => {
    const SEM_ROTULO = { ...DO_GIL, cargo: "cargo-novo" };
    aba.setItem(CHAVE_AVISO_DE_ACESSO, JSON.stringify({ ...SEM_ROTULO, mensagem: "Seu cargo mudou. O seu menu mudou." }));

    expect(avisoDeAcessoQueVolta(SEM_ROTULO, aba)).toBe("Seu cargo mudou.");
  });

  it.each([
    ["outro login", { conta: "auth-outro" }],
    ["outro estabelecimento", { estabelecimento: "tenant-b" }],
  ])("não volta para %s, e sai da aba", (_caso, diferente) => {
    guardarAvisoDeAcesso(DO_GIL, aba);

    expect(avisoDeAcessoQueVolta({ ...DO_GIL, ...diferente }, aba)).toBeNull();
    expect(aba.getItem(CHAVE_AVISO_DE_ACESSO)).toBeNull();
  });

  it("não volta quando a releitura traz outro cargo (o cargo mudou de novo), e sai da aba", () => {
    guardarAvisoDeAcesso(DO_GIL, aba);

    expect(avisoDeAcessoQueVolta({ ...DO_GIL, cargo: "garcom" }, aba)).toBeNull();
    expect(aba.getItem(CHAVE_AVISO_DE_ACESSO)).toBeNull();
    expect(avisoDeAcessoQueVolta(DO_GIL, aba)).toBeNull();
  });

  it("esquecer tira da aba", () => {
    guardarAvisoDeAcesso(DO_GIL, aba);
    esquecerAvisoDeAcesso(aba);

    expect(aba.getItem(CHAVE_AVISO_DE_ACESSO)).toBeNull();
    expect(avisoDeAcessoQueVolta(DO_GIL, aba)).toBeNull();
  });

  it("sem conta ou sem cargo não guarda nada", () => {
    guardarAvisoDeAcesso({ ...DO_GIL, conta: null }, aba);
    guardarAvisoDeAcesso({ ...DO_GIL, cargo: undefined }, aba);
    guardarAvisoDeAcesso({ ...DO_GIL, cargo: "" }, aba);

    expect(aba.dados.size).toBe(0);
  });

  it("o que não é um aviso guardado por aqui não aparece, e sai da aba", () => {
    const { cargo: _semCargo, ...semCargo } = DO_GIL;
    const { conta: _semConta, ...semConta } = DO_GIL;
    for (const bruto of ["{quebrado", "null", "42", "[]", JSON.stringify({ ...DO_GIL, cargo: 7 }), JSON.stringify(semCargo), JSON.stringify(semConta)]) {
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

    expect(() => guardarAvisoDeAcesso(DO_GIL, quebrado)).not.toThrow();
    expect(avisoDeAcessoQueVolta(DO_GIL, quebrado)).toBeNull();
    expect(() => esquecerAvisoDeAcesso(quebrado)).not.toThrow();
    expect(() => guardarAvisoDeAcesso(DO_GIL, null)).not.toThrow();
    expect(avisoDeAcessoQueVolta(DO_GIL, null)).toBeNull();
  });
});
