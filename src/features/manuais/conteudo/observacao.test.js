import { describe, it, expect } from "vitest";
import { MANUAIS as CELULAR } from "./celular";

/**
 * Rodada 343 (decisão do dono de 2026-12-30): o garçom escreve a observação do item no carrinho do celular. O manual
 * diz onde, e que ela não se perde nem passa para outro item.
 */
describe("o manual do celular diz como escrever a observação do item", () => {
  const secao = (id, titulo) => CELULAR.find((a) => a.id === id).secoes.find((s) => s.titulo === titulo);

  it("no Conferir e lançar, entre abrir o carrinho e tocar em Lançar pedido", () => {
    const { passos } = secao("celular-lancar-um-pedido", "Conferir e lançar");
    const doObs = passos.findIndex((p) => p.includes("“Obs.”"));
    expect(passos[doObs - 1]).toContain("“Seu pedido”");
    expect(passos[doObs + 1]).toContain("“Lançar pedido”");
    expect(passos[doObs]).toMatch(/sem cebola/);
    expect(passos[doObs]).toContain("O que você escreveu vale mesmo sem confirmar");
    expect(passos[doObs]).toContain("vale para todas as unidades da linha");
  });

  it("na espera, que a observação diferente fica em linha separada", () => {
    expect(secao("celular-pedidos-em-espera", "Enviar").passos.join("\n")).toContain("O item com observação diferente fica separado, com ela ao lado do nome");
  });

  it("nenhum artigo do celular diz mais que ele não tem onde escrever", () => {
    expect(JSON.stringify(CELULAR)).not.toMatch(/ao caixa para lançar com a observação|celular não tem onde escrever/);
  });
});
