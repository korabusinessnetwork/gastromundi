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
    // Desde a rodada 343 as duas telas têm onde escrever, e a saída é a mesma.
    expect(texto(VENDAS, "vendas-receber")).toContain("escreva em “Obs.” na linha dele");
    expect(texto(CELULAR, "celular-comandas")).toContain("escreva em “Obs.” na linha dele");
    expect(texto(CELULAR, "celular-comandas")).not.toMatch(/peça ao cliente para mandar outro pedido|ao caixa para lançar com a observação/);
  });

  // Ajuste 2 da revisão: onde se tira ou se leva um item já lançado, as duas linhas do mesmo produto existem.
  it.each([
    ["celular, excluir um item", CELULAR, "celular-comandas", "Excluir um item"],
    ["celular, transferir", CELULAR, "celular-transferir-itens", "Transferir"],
    ["Frente de Caixa, transferir", VENDAS, "vendas-transferir", "Transferir itens"],
    ["Frente de Caixa, na tela de pagamento", VENDAS, "vendas-cancelar-item", "Na tela de pagamento"],
  ])("%s: manda conferir a observação e a marca antes de tocar", (_onde, manuais, id, titulo) => {
    const secao = manuais.find((a) => a.id === id).secoes.find((s) => s.titulo === titulo);
    expect(secao.passos.join("\n")).toMatch(/duas linhas do mesmo item, confira a observação e a marca “Pedido da mesa”/);
  });

  // Segundo ajuste da revisão: a tela de pagamento separa também os sabores, e diz qual é cada um.
  it("Frente de Caixa, na tela de pagamento: diz que a linha mostra o sabor", () => {
    const secao = VENDAS.find((a) => a.id === "vendas-cancelar-item").secoes.find((s) => s.titulo === "Na tela de pagamento");
    expect(secao.passos.join("\n")).toContain("No item com sabor ou opção, a linha diz qual é.");
  });

  // Segundo ajuste da revisão: o botão ficava por cima da frase, e agora espera ela ser lida.
  it("celular, sem internet: o botão do Wi-Fi do caixa vem depois do Entendi", () => {
    const secao = CELULAR.find((a) => a.id === "celular-sem-internet-ou-caixa-fechado").secoes.find((s) => s.titulo === "Sem internet");
    expect(secao.passos[0]).toContain("Se houver ali um aviso com “Entendi”, leia e toque nele: o botão aparece em seguida.");
  });

  it.each([["celular", () => texto(CELULAR, "celular-comandas")], ["Frente de Caixa", () => texto(VENDAS, "vendas-receber")]])(
    "%s: diz que a tela avisa quando o item do cliente sai e o da pessoa fica", (_onde, manual) => {
      expect(manual()).toContain("Se você tirar o item do cliente e o seu ficar, a tela avisa e diz o que fazer.");
      expect(manual()).toContain("O xis na observação do cliente pergunta antes, porque pode ser alergia: “Deixar” mantém e “Tirar” tira.");
    });
});
