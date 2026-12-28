import { describe, it, expect } from "vitest";
import MODULOS from "@/constants/modulos";
import { TELAS, telaNoPlano, podeAbrirTela } from "./telas";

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
  it("só abre com a permissão da tela", () => {
    const gerente = { configuracoes: true, pdv: true, financeiro: false };
    expect(podeAbrirTela("/app/pdv", gerente)).toBe(true);
    expect(podeAbrirTela("/app/admin", gerente)).toBe(true);
    expect(podeAbrirTela("/app/financeiro", gerente)).toBe(false);
    expect(podeAbrirTela("/app/estoque", gerente)).toBe(false);
    expect(podeAbrirTela("/app/pdv", undefined)).toBe(false);
  });

  it("a Gestão abre por uma das permissões das seções dela (rodada 280)", () => {
    expect(podeAbrirTela("/app/admin", { financeiro: true })).toBe(true);
    expect(podeAbrirTela("/app/admin", { relatorio: true })).toBe(true);
    expect(podeAbrirTela("/app/admin", { pdv: true, clientes: true })).toBe(false);
    expect(podeAbrirTela("/app/admin", undefined)).toBe(false);
  });
});
