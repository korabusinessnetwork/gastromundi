import { describe, it, expect } from "vitest";
import { MANUAIS as CELULAR } from "./celular";
import { MANUAIS as VENDAS } from "./vendas";
import { MANUAIS as CAIXA } from "./caixa";
import { PAPEL_NA_COZINHA, tituloDosGuardados } from "@/features/comandas/regras/avisoDoPedidoGuardado";
import { tituloDasTransferencias } from "@/features/comandas/regras/avisoDaTransferencia";
import { SENHA_RECUSADA_AO_TRANSFERIR } from "@/features/comandas/regras/transferirItens";

/**
 * Rodada 342: o garçom transfere itens pelo celular, só com a senha de um gerente ou administrador, e a
 * transferência não junta mais linhas com observações diferentes (TD118). Os dois manuais dizem isso.
 */
const texto = (manuais, id) => {
  const artigo = manuais.find((a) => a.id === id);
  return artigo.secoes.flatMap((s) => [...s.passos, s.dica ?? ""]).join("\n");
};

describe("os manuais de transferir itens", () => {
  it("o do celular diz de quem é a senha, para o garçom e para quem não precisa dela", () => {
    const doGarcom = texto(CELULAR, "celular-transferir-itens");
    expect(doGarcom).toContain("“Senha do administrador / gerente”");
    // O gerente e o administrador leem o mesmo artigo: a senha deles é a que autoriza (ajuste 1 da revisão).
    expect(doGarcom).toContain("Se você é garçom, a sua senha não autoriza, nem a de outro garçom.");
    expect(doGarcom).toContain("Caixa, gerente e administrador transferem sem digitar senha");
    expect(doGarcom).not.toMatch(/A sua não autoriza/);
    expect(doGarcom).toContain("“Conferir depois”");
    expect(doGarcom).toContain("Precisa de internet");
    // Nenhum passo promete o que o banco recusa.
    expect(SENHA_RECUSADA_AO_TRANSFERIR).toMatch(/admin ou gerente/);
  });

  // Ajuste 3 da revisão: o que a tela segura para o pedido não se perder, com as palavras dela.
  it("o do celular explica o botão que espera o pedido subir, e a comanda que não recebe pedido", () => {
    const doGarcom = texto(CELULAR, "celular-transferir-itens");
    expect(doGarcom).toContain("“Enviando o pedido que você lançou”");
    expect(doGarcom).toMatch(/não dá para lançar nela.*“Deixar em espera e ir pra próxima”/);
  });

  // Rodada 348: o pedido lançado numa comanda que outro aparelho já tinha fechado.
  it.each([["do celular", CELULAR, "celular-transferir-itens"], ["do caixa sem internet", CAIXA, "caixa-sem-internet"]])(
    "o %s ensina o quadro do pedido que não entrou: as duas saídas, conferir de quem é a comanda, e que ele não some", (_qual, manuais, id) => {
      const dele = texto(manuais, id);
      expect(dele).toContain(`“${tituloDosGuardados(1)}”`);
      for (const nome of ["Lançar de novo", "Descartar", "Sim, descartar", "Voltar", "Recolher"]) expect(dele, nome).toContain(`“${nome}”`);
      expect(dele).toContain("o número pode já estar com outro cliente");
      expect(dele).toMatch(/continua guardado neste (celular|aparelho)/);
      expect(dele).toContain("o pedido continua no carrinho");
    },
  );

  // Ajuste 1 da revisão da rodada 348.
  it("os dois dizem o que fazer quando a comanda já foi aberta de novo com o mesmo número", () => {
    for (const [manuais, id, botao] of [[CELULAR, "celular-transferir-itens", "Adicionar à Comanda"], [CAIXA, "caixa-sem-internet", "Lançar pedido"]]) {
      expect(texto(manuais, id), id).toMatch(new RegExp(`já foi aberta de novo.*diz a mesa, o nome e quem abriu.*toque em “${botao}”.*outr[ao]`));
    }
  });

  it("o do caixa manda conferir com a cozinha antes de descartar o pedido que já tem papel lá", () => {
    expect(texto(CAIXA, "caixa-sem-internet")).toMatch(new RegExp(`“${PAPEL_NA_COZINHA.replace(/\.$/, "")}”.*Confira com a cozinha antes de descartar`));
  });

  // Ajuste 3 da revisão da rodada 348.
  it("o do caixa manda levar o pedido para a comanda certa pelo botão, e não voltar e digitar de novo", () => {
    const doCaixa = texto(CAIXA, "caixa-sem-internet");
    expect(doCaixa).toMatch(/Se já é de outro cliente, toque em “Lançar em outra comanda”.*o pedido vai junto/);
    expect(doCaixa).not.toMatch(/toque em “Voltar” e lance em outra comanda/);
  });

  it("os dois explicam a transferência que não aconteceu: onde os itens estão, e que tirar da conta é com senha", () => {
    const doCaixa = texto(CAIXA, "caixa-sem-internet");
    expect(doCaixa).toMatch(new RegExp(`“${tituloDasTransferencias(1)}”.*continuam na comanda de onde iam sair.*“Entendi”`));
    expect(doCaixa).toMatch(/ponha de volta e cancele os itens, com a senha do gerente ou do administrador/);
    expect(texto(CELULAR, "celular-transferir-itens")).toMatch(new RegExp(`“${tituloDasTransferencias(1)}”.*[Aa]vise o caixa ou o gerente`));
  });

  it("o do caixa explica os itens que o sistema não pôs na outra comanda, e o cancelamento que esperou por eles", () => {
    const doCaixa = texto(CAIXA, "caixa-sem-internet");
    expect(doCaixa).toMatch(/não conseguiu pôr os itens na outra comanda, eles também continuam na primeira.*transfira de novo/);
    expect(doCaixa).toMatch(/a outra comanda já foi cobrada, ou que os itens já tinham seguido dela para uma terceira, confira onde eles estão antes de cobrar/);
    expect(doCaixa).toMatch(/cancelar.*transferência de antes não aconteceu, nada foi cancelado.*cancele de novo/);
  });

  it("o do celular ensina a espera de uma comanda que fechou: os dois caminhos, e que ela não vai junto com as outras", () => {
    const dasEsperas = texto(CELULAR, "celular-pedidos-em-espera");
    expect(dasEsperas).toMatch(/fechou a comanda de um pedido em espera.*não vai no “Enviar todos”.*“Trocar a comanda”/);
    expect(dasEsperas).toMatch(/o botão diz a mesa e o nome de quem está com ela agora/);
  });

  it("os dois dizem que a observação diferente fica em outra linha", () => {
    for (const [manuais, id] of [[CELULAR, "celular-transferir-itens"], [VENDAS, "vendas-transferir"]]) {
      expect(texto(manuais, id), id).toMatch(/observação diferente (chega|fica) em outra linha/);
    }
  });

  it("o manual das comandas no celular aponta para o de transferir", () => {
    expect(texto(CELULAR, "celular-comandas")).toContain("“Transferir itens”");
  });
});
