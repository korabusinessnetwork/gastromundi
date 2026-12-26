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

  // Ajuste 2 da revisão: "Revisar e enviar", da pergunta de sair, envia e sai;
  // durante o envio o celular não sai; e sem conseguir guardar a pergunta diz
  // que o pedido pode se perder (as que não mudaram continuam guardadas).
  it("o passo de revisar e enviar diz que o celular sai sozinho, e a dica diz para esperar o envio e que o pedido pode se perder", () => {
    const artigo = MANUAIS.find((a) => a.id === "celular-pedidos-em-espera");
    const secao = artigo.secoes.find((s) => s.titulo === "Sair com pedido em espera");
    const passo = secao.passos.find((p) => p.includes("“Revisar e enviar”"));
    expect(passo).toContain("o celular sai do sistema sozinho");
    expect(passo).toContain("fica na lista com o aviso");
    expect(secao.dica).toContain("espere o envio terminar");
    expect(secao.dica).toContain("pode se perder");
    expect(secao.dica).not.toContain("o pedido se perde");
  });

  // Segundo ajuste da revisão: sem internet, "Revisar e enviar" não tira a
  // pessoa do sistema, porque os pedidos guardados para enviar só sobem com
  // alguém no sistema. O manual diz isso junto do passo.
  it("o passo de revisar e enviar diz que, sem internet, a pessoa continua no sistema até os pedidos irem", () => {
    const artigo = MANUAIS.find((a) => a.id === "celular-pedidos-em-espera");
    const secao = artigo.secoes.find((s) => s.titulo === "Sair com pedido em espera");
    const passo = secao.passos.find((p) => p.includes("“Revisar e enviar”"));
    expect(passo).toContain("Sem internet");
    expect(passo).toContain("continua no sistema até eles irem para a cozinha");
  });
});

/**
 * Rodada 314: o pedido sendo montado (o carrinho) também fica guardado no
 * aparelho. O manual dizia que "Sair sem lançar" apaga o carrinho.
 */
describe("manual do celular, o pedido sendo montado guardado no celular", () => {
  it("diz que o carrinho fica guardado, por quanto tempo, para quem, e que volta com aviso", () => {
    const artigo = MANUAIS.find((a) => a.id === "celular-lancar-um-pedido");
    const texto = artigo.secoes.flatMap((s) => [...(s.passos ?? []), s.dica ?? ""]).join("\n");
    expect(texto).toContain(`por até ${HORAS_DE_VALIDADE} horas`);
    expect(texto).toMatch(/outra pessoa/i);
    expect(texto).toContain("“O pedido que você estava montando voltou.”");
  });

  // Ajuste 1 da revisão da rodada 314.
  it("diz o que fazer quando a página recarrega no meio do lançamento, e que o pedido da mesa não fica guardado", () => {
    const artigo = MANUAIS.find((a) => a.id === "celular-lancar-um-pedido");
    const secao = artigo.secoes.find((s) => s.titulo === "Se a página recarregar no meio do pedido");
    const texto = [...secao.passos, secao.dica].join("\n");
    expect(texto).toContain("enquanto o pedido está sendo lançado");
    expect(texto).toContain("confira se os itens já estão lá antes de lançar de novo");
    expect(texto).toContain("Os itens que vieram do pedido da mesa não ficam guardados no celular");
  });

  it("o passo de sair não diz mais que Sair sem lançar apaga o carrinho, e diz que ele fica guardado", () => {
    const artigo = MANUAIS.find((a) => a.id === "celular-usar-no-celular");
    const secao = artigo.secoes.find((s) => s.titulo === "Sair");
    const passo = secao.passos.find((p) => p.includes("“Sair sem lançar”"));
    expect(passo).not.toMatch(/apaga o carrinho/);
    expect(passo).toContain("fica guardado neste celular");
    expect(passo).toContain(`por até ${HORAS_DE_VALIDADE} horas`);
  });
});
