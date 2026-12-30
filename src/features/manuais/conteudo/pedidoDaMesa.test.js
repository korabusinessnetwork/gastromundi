import { describe, it, expect } from "vitest";
import { MANUAIS as CELULAR } from "./celular";
import { MANUAIS as VENDAS } from "./vendas";

/**
 * Rodada 340 (decisão do dono de 2026-12-30): o que o garçom ou o caixa acrescenta ao pedido da mesa
 * vai em linha separada, sem a observação do cliente. As duas telas têm a mesma regra, e os dois
 * manuais dizem o mesmo.
 */
describe("os manuais dizem para onde vai o que a pessoa acrescenta ao pedido da mesa", () => {
  const texto = (manuais, id) => {
    const secao = manuais.find((a) => a.id === id).secoes.find((s) => s.titulo === "Quando a mesa manda um pedido pelo celular");
    return [...secao.passos, secao.dica].join("\n");
  };

  it.each([
    ["celular", () => texto(CELULAR, "celular-comandas")],
    ["Frente de Caixa", () => texto(VENDAS, "vendas-receber")],
  ])("%s: em outra linha, sem a observação, e a marca que diz qual é do cliente", (_onde, manual) => {
    expect(manual()).toContain("vai em outra linha, sem a observação do cliente");
    expect(manual()).toContain("“Pedido da mesa”");
  });

  it("cada um diz como levar a observação, se o que ela acrescentou também precisa", () => {
    // Na Frente de Caixa há onde escrever; no celular do garçom, não.
    expect(texto(VENDAS, "vendas-receber")).toContain("escreva em “Obs.” na linha dele");
    expect(texto(CELULAR, "celular-comandas")).toContain("peça ao cliente para mandar outro pedido pelo celular dele, ou ao caixa para lançar com a observação");
  });
});
