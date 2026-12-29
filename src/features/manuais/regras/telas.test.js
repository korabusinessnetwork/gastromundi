import { describe, it, expect } from "vitest";
import MODULOS from "@/constants/modulos";
import { TELAS, telaNoPlano, podeAbrirTela, telaServeAoCargo } from "./telas";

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

describe("telaServeAoCargo, se alguém pode liberar a tela para quem lê (rodada 318)", () => {
  it("o Cadastro de produtos e o Delivery não são liberados para quem o cargo não deixa", () => {
    expect(telaServeAoCargo("/app/produtos", "caixa")).toBe(false);
    expect(telaServeAoCargo("/app/produtos", "garcom")).toBe(false);
    expect(telaServeAoCargo("/app/delivery", "garcom")).toBe(false);
  });

  it("para a gerência, e nas outras telas para qualquer cargo, há o que liberar", () => {
    expect(telaServeAoCargo("/app/produtos", "gerente")).toBe(true);
    expect(telaServeAoCargo("/app/produtos", "admin")).toBe(true);
    for (const rota of ["/app/pdv", "/app/admin", "/app/relatorio", "/app/estoque"]) {
      expect(telaServeAoCargo(rota, "caixa")).toBe(true);
      expect(telaServeAoCargo(rota, "garcom")).toBe(true);
    }
  });
});
