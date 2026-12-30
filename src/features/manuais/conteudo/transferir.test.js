import { describe, it, expect } from "vitest";
import { MANUAIS as CELULAR } from "./celular";
import { MANUAIS as VENDAS } from "./vendas";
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
  it("o do garçom diz que a senha é do administrador ou do gerente, e que a dele não serve", () => {
    const doGarcom = texto(CELULAR, "celular-transferir-itens");
    expect(doGarcom).toContain("“Senha do administrador / gerente”");
    expect(doGarcom).toMatch(/A sua não autoriza/);
    expect(doGarcom).toContain("Precisa de internet");
    // Nenhum passo promete o que o banco recusa.
    expect(SENHA_RECUSADA_AO_TRANSFERIR).toMatch(/admin ou gerente/);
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
