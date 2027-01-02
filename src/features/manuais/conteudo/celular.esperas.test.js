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
    expect(texto).toContain("“O pedido que você estava montando voltou. Confira e lance, ou limpe o carrinho.”");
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

  // Ajuste da revisão: o aviso da volta oferece limpar (decisão do dono), a página
  // recarregada no meio do lançamento deixa uma linha fixa no lançamento, o carrinho
  // levado à página do Wi-Fi do caixa volta dizendo isso, e os itens do pedido da mesa
  // não voltam depois de sair.
  it("diz como desistir do pedido que voltou e até quando a linha do lançamento fica", () => {
    const artigo = MANUAIS.find((a) => a.id === "celular-lancar-um-pedido");
    const secao = artigo.secoes.find((s) => s.titulo === "Se a página recarregar no meio do pedido");
    const texto = [...secao.passos, secao.dica].join("\n");
    expect(texto).toContain("Se não quer mais o pedido, toque em “Limpar carrinho”");
    // A linha leva a comanda, então o manual a descreve sem aspas (a guarda dos rótulos
    // só aceita entre aspas o texto que existe igual na tela).
    expect(texto).toContain("uma linha diz que o pedido pode já estar nessa comanda");
    // Rodada 315: pôr outro item não tira mais a linha.
    expect(texto).toContain("até você lançar, limpar o carrinho ou tirar os itens que voltaram");
    expect(texto).not.toContain("até você mexer no carrinho");
  });

  it("o artigo de sem internet diz que o pedido levado à página do Wi-Fi do caixa volta avisando, para conferir a comanda antes de lançar de novo", () => {
    const artigo = MANUAIS.find((a) => a.id === "celular-sem-internet-ou-caixa-fechado");
    const secao = artigo.secoes.find((s) => s.titulo === "Sem internet");
    expect(secao.dica).toContain("O pedido que você está montando também fica guardado no celular");
    expect(secao.dica).toContain("a tela avisa que ele foi levado para a página do Wi-Fi do caixa");
    expect(secao.dica).toContain("confira na comanda se ele já foi lançado antes de lançar de novo");
    expect(secao.dica).not.toMatch(/lance o que voltou/);
  });

  it("o passo de sair diz que os itens do pedido da mesa não ficam guardados e continuam na aba Comandas", () => {
    const artigo = MANUAIS.find((a) => a.id === "celular-usar-no-celular");
    const secao = artigo.secoes.find((s) => s.titulo === "Sair");
    const passo = secao.passos.find((p) => p.includes("“Sair sem lançar”"));
    expect(passo).toContain("Os itens do pedido da mesa não ficam guardados no celular e continuam na aba “Comandas”");
  });
});

/**
 * Rodada 315 (TD102): o pedido que volta é conferido com o cardápio de agora. Rodada 316: o que
 * está aberto na tela também, e a seção mudou de nome, porque não fala mais só do guardado.
 */
describe("manual do celular, o cardápio que muda com o pedido no celular", () => {
  const texto = (id, titulo) => {
    const secao = MANUAIS.find((a) => a.id === id).secoes.find((s) => s.titulo === titulo);
    return [...(secao?.passos ?? []), secao?.dica ?? ""].join("\n");
  };

  it("diz que vale o preço de agora, com quanto era, e o que fazer com o item que saiu da venda", () => {
    const t = texto("celular-lancar-um-pedido", "Se o cardápio mudar com o pedido no celular");
    expect(t).toContain("o preço de agora");
    expect(t).toContain("quanto era");
    expect(t).toContain("“Tirar do pedido”");
    expect(t).toContain("acabou");
    expect(t).toContain("Sem internet");
  });

  // Rodada 350 (decisão do dono de 2026-12-30): a observação vai junto. O manual mandava tirar, montar pelo cardápio e escrever de novo.
  it("a escolha que acabou é trocada no próprio item, com a quantidade e a observação, e quem não quer mais tira", () => {
    const t = texto("celular-lancar-um-pedido", "Se o cardápio mudar com o pedido no celular");
    expect(t).toContain("toque em “Montar de novo” nesse item, escolha outra opção e toque em “Trocar no pedido”");
    expect(t).toContain("fica no mesmo lugar, com a mesma quantidade e a observação que você tinha escrito, pelo preço de agora");
    expect(t).toContain("Se a mesa não quer mais, toque em “Tirar do pedido”");
    expect(t).toContain("Com o botão parado, a linha do item diz por quê");
    expect(JSON.stringify(MANUAIS)).not.toMatch(/monte de novo pelo cardápio|escreva de novo/);
  });

  it("diz que vale também para o pedido que está sendo montado, que a comanda não muda, e que no caixa é diferente", () => {
    const t = texto("celular-lancar-um-pedido", "Se o cardápio mudar com o pedido no celular");
    expect(t).toContain("o que você está montando e o que voltou guardado");
    expect(t).toContain("O “Lançar pedido” espera");
    expect(t).toContain("O que já está na comanda não muda");
    expect(t).toContain("No caixa do computador, o item que acabou com o pedido aberto ainda pode ser lançado");
  });

  it("no pedido da mesa, diz o que fazer com o item que acabou, e onde o pedido fica quando era o único", () => {
    const t = texto("celular-comandas", "Quando a mesa manda um pedido pelo celular");
    expect(t).toContain("Se um item acabar com o pedido no carrinho, toque em “Tirar do pedido” nele e avise a mesa");
    expect(t).toContain("Se era o único, o pedido continua na aba “Comandas”");
  });

  // Ajustes da revisão da rodada 316: montado pelo cardápio, o item iria sem a observação do cliente e
  // sem a marca do pedido, e com outro item no carrinho o "Ver pedido" é recusado.
  it("no pedido da mesa, diz para trocar a escolha que acabou sempre pelo próprio pedido, antes de lançar, e o que fazer com outro item no carrinho", () => {
    const t = texto("celular-comandas", "Quando a mesa manda um pedido pelo celular");
    expect(t).toContain("Para trocar a escolha que acabou, como o sabor, refaça pelo próprio pedido, antes de lançar: toque em “Limpar carrinho” e, na aba “Comandas”, em “Ver pedido” de novo");
    expect(t).toContain("Montado pelo cardápio, o item iria sem a observação do cliente e poderia ir duas vezes para a cozinha");
    expect(t).toContain("Se você tinha acrescentado algum item, ponha de novo");
    expect(t).toContain("Se você pôs outro item no carrinho, lance ou limpe o carrinho primeiro");
  });

  it("nas esperas, diz que a linha aponta a comanda e que a espera travada fica enquanto as outras vão", () => {
    const t = texto("celular-pedidos-em-espera", "Enviar");
    expect(t).toContain("“Tirar do pedido”");
    expect(t).toContain("os outros pedidos vão");
    // Rodada 350.
    expect(t).toContain("“Montar de novo”");
    expect(t).toContain("a quantidade e a observação vão junto");
    expect(t).toContain("Se o cardápio mudar com o pedido em espera");
  });

  it("sem internet, a espera levada à página do caixa também volta pedindo para conferir a comanda", () => {
    const t = texto("celular-sem-internet-ou-caixa-fechado", "Sem internet");
    expect(t).toContain("a lista diz, em cada pedido em espera, que ele pode já ter sido lançado por lá");
  });
});
