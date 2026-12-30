import { describe, it, expect } from "vitest";
import MODULOS from "@/constants/modulos";
import { ROLES, PERMISSION_KEYS, mesclarPermissoes } from "@/constants/roles";
import { TELAS, abreComSenha, telaNoPlano, podeAbrirTela, telaServeAoCargo } from "./telas";

describe("TELAS, o que cada tela pede para abrir", () => {
  it("tem a permissão e o módulo das telas que os manuais mais usam", () => {
    expect(TELAS["/app/pdv"]).toEqual({ permissao: "pdv", modulo: null });
    expect(TELAS["/app/financeiro"]).toEqual({ permissao: "financeiro", modulo: MODULOS.FINANCEIRO });
    // Rodada 280: a Gestão abre por qualquer permissão das seções dela.
    expect(TELAS["/app/admin"]).toEqual({ permissao: ["configuracoes", "financeiro", "relatorio"], modulo: null });
    expect(TELAS["/palm"]).toEqual({ permissao: "palm", modulo: null });
  });
});

describe("telaNoPlano, se o plano do estabelecimento tem a tela", () => {
  it("tela de módulo só com o módulo no plano; tela sem módulo, sempre", () => {
    const soEstoque = (modulo) => modulo === MODULOS.ESTOQUE;
    expect(telaNoPlano("/app/estoque", soEstoque)).toBe(true);
    expect(telaNoPlano("/app/financeiro", soEstoque)).toBe(false);
    expect(telaNoPlano("/app/pdv", () => false)).toBe(true);
  });
});

describe("podeAbrirTela, a mesma conferência da rota protegida", () => {
  const gerente = (permissions) => ({ role: "gerente", permissions });

  it("só abre com a permissão da tela", () => {
    const quem = gerente({ configuracoes: true, pdv: true, financeiro: false });
    expect(podeAbrirTela("/app/pdv", quem)).toBe(true);
    expect(podeAbrirTela("/app/admin", quem)).toBe(true);
    expect(podeAbrirTela("/app/financeiro", quem)).toBe(false);
    expect(podeAbrirTela("/app/estoque", quem)).toBe(false);
    expect(podeAbrirTela("/app/pdv", { role: "gerente" })).toBe(false);
    expect(podeAbrirTela("/app/pdv", undefined)).toBe(false);
  });

  it("a Gestão abre por uma das permissões das seções dela (rodada 280)", () => {
    expect(podeAbrirTela("/app/admin", gerente({ financeiro: true }))).toBe(true);
    expect(podeAbrirTela("/app/admin", gerente({ relatorio: true }))).toBe(true);
    expect(podeAbrirTela("/app/admin", gerente({ pdv: true, clientes: true }))).toBe(false);
    expect(podeAbrirTela("/app/admin", undefined)).toBe(false);
  });

  // A rota do Delivery abre pelo cargo desde a rodada 291; a permissão de produtos
  // é só das abas de configuração (integração da rodada 318).
  it("o Delivery abre pela regra dele: o caixa pelo cargo, o garçom não", () => {
    expect(podeAbrirTela("/app/delivery", { role: "caixa", permissions: { produtos: false } })).toBe(true);
    expect(podeAbrirTela("/app/delivery", gerente({}))).toBe(true);
    expect(podeAbrirTela("/app/delivery", { role: "garcom", permissions: { palm: true } })).toBe(false);
    expect(podeAbrirTela("/app/delivery", undefined)).toBe(false);
  });
});

describe("abreComSenha, o cadeado do Relatório no menu (rodada 341)", () => {
  it("só o Relatório, para quem tem a Frente de Caixa e não tem Relatórios", () => {
    const caixa = (permissions) => ({ role: "caixa", permissions });
    expect(abreComSenha("/app/relatorio", caixa({ pdv: true }))).toBe(true);
    expect(abreComSenha("/app/relatorio", caixa({ pdv: true, relatorio: true }))).toBe(false);
    expect(abreComSenha("/app/relatorio", caixa({ palm: true }))).toBe(false);
    expect(abreComSenha("/app/relatorio", undefined)).toBe(false);
    for (const rota of Object.keys(TELAS).filter((r) => r !== "/app/relatorio")) expect(abreComSenha(rota, caixa({ pdv: true })), rota).toBe(false);
  });
});

describe("telaServeAoCargo, se alguém pode liberar a tela para quem lê (rodada 318)", () => {
  it("o Cadastro de produtos e o Delivery não são liberados para quem o cargo não deixa", () => {
    expect(telaServeAoCargo("/app/produtos", "caixa")).toBe(false);
    expect(telaServeAoCargo("/app/produtos", "garcom")).toBe(false);
    expect(telaServeAoCargo("/app/delivery", "garcom")).toBe(false);
  });

  it("para a gerência há o que liberar em toda tela", () => {
    for (const cargo of ["gerente", "admin"]) for (const rota of Object.keys(TELAS)) expect(telaServeAoCargo(rota, cargo), `${cargo} ${rota}`).toBe(true);
  });

  // Rodada 319: o que não funciona para o cargo não é mais liberado para ele.
  it("cada tela do caixa e do garçom, uma por uma (rodada 319)", () => {
    const servem = (cargo) => Object.keys(TELAS).filter((rota) => telaServeAoCargo(rota, cargo)).sort();
    expect(servem("garcom")).toEqual(["/app/clientes", "/app/cozinha", "/palm"]);
    expect(servem("caixa")).toEqual([
      "/app/admin", "/app/clientes", "/app/cozinha", "/app/dashboard", "/app/estoque", "/app/notas-fiscais", "/app/pdv", "/app/relatorio", "/palm",
    ]);
  });

  it("não é do seu cargo só para quem não abriria a tela nem com tudo ligado (rodada 319)", () => {
    const TUDO = Object.fromEntries(PERMISSION_KEYS.map((k) => [k, true]));
    for (const cargo of Object.keys(ROLES)) for (const rota of Object.keys(TELAS)) {
      const comTudo = { role: cargo, permissions: mesclarPermissoes(TUDO, TUDO, cargo) };
      const semNada = { role: cargo, permissions: {} };
      const naoEDoCargo = !podeAbrirTela(rota, semNada) && !telaServeAoCargo(rota, cargo);
      expect(naoEDoCargo, `${cargo} ${rota}`).toBe(!podeAbrirTela(rota, comTudo));
    }
  });

  // A Gestão abre para o caixa com Relatórios, e as seções dela que pedem
  // Configurações ou Financeiro ninguém consegue liberar para ele.
  it("a seção da Gestão pede também a permissão dela (rodada 319)", () => {
    for (const permissao of ["configuracoes", "financeiro"]) {
      expect(telaServeAoCargo("/app/admin", "caixa", permissao), permissao).toBe(false);
      expect(telaServeAoCargo("/app/admin", "gerente", permissao), permissao).toBe(true);
    }
    expect(telaServeAoCargo("/app/admin", "caixa", "relatorio")).toBe(true);
    expect(telaServeAoCargo("/app/admin", "caixa", null)).toBe(true);
  });
});
