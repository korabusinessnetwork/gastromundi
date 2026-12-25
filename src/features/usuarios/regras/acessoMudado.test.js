import { describe, it, expect } from "vitest";
import { avisoDoAcessoMudado, fraseDoCargoMudado, ACESSO_DESLIGADO } from "./acessoMudado";

// Rodada 300: a releitura do próprio cadastro (rodada 297, g21) troca o cargo e
// as telas de quem está logado. A tela seguinte diz por quê.

const ADMIN = { id: 1, name: "Ana", role: "admin", permissions: { pdv: true, configuracoes: true, produtos: true } };
const GERENTE = { id: 1, name: "Ana", role: "gerente", permissions: { pdv: true, configuracoes: false, produtos: true } };
const CAIXA = { id: 1, name: "Ana", role: "caixa", permissions: { pdv: true, configuracoes: false, produtos: false } };

describe("o aviso de acesso mudado (rodada 300)", () => {
  it("o cargo rebaixado diz o cargo novo e que telas saíram do menu", () => {
    expect(avisoDoAcessoMudado(ADMIN, GERENTE)).toBe("Seu cargo mudou para Gerente. Algumas telas saíram do seu menu.");
    expect(avisoDoAcessoMudado(GERENTE, CAIXA)).toBe("Seu cargo mudou para Caixa. Algumas telas saíram do seu menu.");
  });

  it("o cargo promovido diz o cargo novo e que telas entraram no menu", () => {
    expect(avisoDoAcessoMudado(CAIXA, GERENTE)).toBe("Seu cargo mudou para Gerente. Novas telas entraram no seu menu.");
  });

  it("o mesmo cargo com telas tiradas pela matriz ou pelo ajuste da pessoa também avisa", () => {
    const semProdutos = { ...GERENTE, permissions: { ...GERENTE.permissions, produtos: false } };
    expect(avisoDoAcessoMudado(GERENTE, semProdutos)).toBe("O administrador mudou o seu acesso. Algumas telas saíram do seu menu.");
  });

  it("telas que saíram e telas que entraram ao mesmo tempo", () => {
    const trocou = { ...GERENTE, permissions: { ...GERENTE.permissions, produtos: false, configuracoes: true } };
    expect(avisoDoAcessoMudado(GERENTE, trocou)).toBe("O administrador mudou o seu acesso. O seu menu mudou.");
  });

  it("sem mudança de cargo nem de telas não há aviso (o nome, por exemplo)", () => {
    expect(avisoDoAcessoMudado(GERENTE, { ...GERENTE, name: "Ana Maria" })).toBeNull();
    expect(avisoDoAcessoMudado(GERENTE, { ...GERENTE, permissions: { ...GERENTE.permissions } })).toBeNull();
  });

  it("a permissão que some da lista conta como tirada; a que vem sem valor, não como dada", () => {
    const { produtos: _sai, ...semChave } = GERENTE.permissions;
    expect(avisoDoAcessoMudado(GERENTE, { ...GERENTE, permissions: semChave })).toMatch(/saíram/);
    expect(avisoDoAcessoMudado({ ...GERENTE, permissions: semChave }, { ...GERENTE, permissions: { ...semChave, produtos: false } })).toBeNull();
  });

  it("sem ninguém antes ou depois, ou outra pessoa, não há aviso", () => {
    expect(avisoDoAcessoMudado(null, GERENTE)).toBeNull();
    expect(avisoDoAcessoMudado(GERENTE, null)).toBeNull();
    expect(avisoDoAcessoMudado(GERENTE, { ...CAIXA, id: 2 })).toBeNull();
  });

  it("cargo que o sistema não conhece não aparece cru na frase", () => {
    expect(avisoDoAcessoMudado(GERENTE, { ...CAIXA, role: "estagiario" })).toBe("Seu cargo mudou. Algumas telas saíram do seu menu.");
  });

  it("o cadastro desligado tem a frase de quem precisa falar com o administrador", () => {
    expect(ACESSO_DESLIGADO).toBe("Seu acesso a este estabelecimento foi desligado. Para voltar a entrar, fale com o administrador.");
  });

  it("as frases seguem as regras de escrita da tela", () => {
    const frases = [
      ACESSO_DESLIGADO,
      avisoDoAcessoMudado(ADMIN, GERENTE),
      avisoDoAcessoMudado(CAIXA, GERENTE),
      avisoDoAcessoMudado(GERENTE, { ...GERENTE, permissions: { ...GERENTE.permissions, produtos: false } }),
    ];
    for (const frase of frases) {
      expect(frase).not.toContain("—");
      expect(frase).toMatch(/\.$/);
    }
  });
});

// Segundo ajuste da revisão do reteste 3 (rodada 300): depois do F5, o aviso guardado
// volta só com a frase do cargo, montada pelo cargo guardado. A parte do menu vem da
// comparação com a tela de antes do F5, e só ela a confirmava (sonda R1).
describe("a frase do cargo mudado, sozinha (segundo ajuste da revisão do reteste 3)", () => {
  it("diz o cargo novo pelo nome que a tela usa", () => {
    expect(fraseDoCargoMudado("caixa")).toBe("Seu cargo mudou para Caixa.");
    expect(fraseDoCargoMudado("gerente")).toBe("Seu cargo mudou para Gerente.");
    expect(fraseDoCargoMudado("admin")).toBe("Seu cargo mudou para Administrador.");
    expect(fraseDoCargoMudado("garcom")).toBe("Seu cargo mudou para Garçom.");
  });

  it("cargo que o sistema não conhece não aparece cru: só diz que o cargo mudou", () => {
    for (const cargo of ["estagiario", "", undefined, null, "toString", "__proto__"]) {
      expect(fraseDoCargoMudado(cargo)).toBe("Seu cargo mudou.");
    }
  });

  it("é o começo do aviso da tela quando o cargo muda: as duas frases nunca divergem", () => {
    const casos = [
      [ADMIN, GERENTE],
      [GERENTE, CAIXA],
      [CAIXA, GERENTE],
      [GERENTE, { ...CAIXA, role: "estagiario" }],
      [GERENTE, { ...CAIXA, permissions: GERENTE.permissions }],
    ];
    for (const [antes, depois] of casos) {
      const frase = fraseDoCargoMudado(depois.role);
      const naTela = avisoDoAcessoMudado(antes, depois);
      expect(naTela === frase || naTela.startsWith(`${frase} `)).toBe(true);
    }
    // Sem telas mudadas, a frase da tela é só a do cargo.
    expect(avisoDoAcessoMudado(GERENTE, { ...CAIXA, permissions: GERENTE.permissions })).toBe(fraseDoCargoMudado("caixa"));
  });

  it("segue as regras de escrita da tela", () => {
    for (const cargo of ["caixa", "gerente", "admin", "garcom", "estagiario"]) {
      expect(fraseDoCargoMudado(cargo)).not.toContain("—");
      expect(fraseDoCargoMudado(cargo)).toMatch(/\.$/);
    }
  });
});
