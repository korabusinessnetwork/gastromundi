import { describe, it, expect } from "vitest";
import { MANUAIS } from "./celular";
import { HORAS_DE_VALIDADE } from "@/features/comandas/regras/esperasGuardadas";

/**
 * Ajuste 1 da revisão da rodada 281: o passo de "Sair mesmo assim" prometia que
 * os pedidos voltam quando a pessoa entra de novo, sem dizer que é por até 2
 * horas e só no mesmo estabelecimento, como diz a pergunta da tela. Fica num
 * arquivo próprio para não mexer no teste dos manuais de outras áreas.
 */
describe("manual do celular, sair com pedido em espera", () => {
  it("o passo de sair mesmo assim diz por quanto tempo e onde o pedido volta, como a pergunta da tela", () => {
    const artigo = MANUAIS.find((a) => a.id === "celular-pedidos-em-espera");
    const secao = artigo.secoes.find((s) => s.titulo === "Sair com pedido em espera");
    const passo = secao.passos.find((p) => p.includes("“Sair mesmo assim”"));
    expect(passo).toContain(`por até ${HORAS_DE_VALIDADE} horas`);
    expect(passo).toContain("no mesmo estabelecimento");
  });
});
