import { describe, it, expect } from "vitest";
import {
  NADA_GRAVADO, ACESSO_PODE_TER_MUDADO, recusaDeAcesso, comFraseDeAcesso, fraseDaGravacaoDoProduto,
} from "./recusaDeAcesso";

// Rodada 300: a gravação do cardápio recusada a quem perdeu o cargo de gestão
// com a tela aberta. O banco recusa de três jeitos (a 20270331): o insert com
// 42501 e o texto da regra em inglês; o update e o delete sem linha nenhuma.

const RLS_DO_INSERT = {
  code: "42501",
  message: 'new row violates row-level security policy "products_insert_so_gestao_ativa" for table "products"',
};

describe("a recusa por acesso no cardápio (rodada 300)", () => {
  it("reconhece o 42501, a gravação sem linha, a recusa conferida e a das funções do cadastro", () => {
    expect(recusaDeAcesso(RLS_DO_INSERT)).toBe(true);
    expect(recusaDeAcesso({ code: "no_rows_updated", message: "Nenhuma linha atualizada" })).toBe(true);
    expect(recusaDeAcesso({ code: "no_rows_deleted" })).toBe(true);
    expect(recusaDeAcesso({ code: NADA_GRAVADO })).toBe(true);
    // salvar_combo e salvar_subproduto: "não existe mais, ou seu usuário não pode alterá-lo".
    expect(recusaDeAcesso({ code: "P0002", message: "Este combo não existe mais, ou seu usuário não pode alterá-lo." })).toBe(true);
  });

  it("não confunde com a rede, o combo que prende o produto ou a sessão que mudou", () => {
    expect(recusaDeAcesso(null)).toBe(false);
    expect(recusaDeAcesso({ message: "TypeError: Failed to fetch" })).toBe(false);
    expect(recusaDeAcesso({ code: "23503", message: "violates foreign key constraint" })).toBe(false);
    expect(recusaDeAcesso({ code: "sessao_mudou", message: "O produto não foi cadastrado, porque a sessão mudou." })).toBe(false);
    expect(recusaDeAcesso({ code: "P0001", message: "Informe o nome do combo." })).toBe(false);
  });

  it("troca só a frase, e o código continua para quem decide pela recusa", () => {
    const traduzido = comFraseDeAcesso(RLS_DO_INSERT);
    expect(traduzido).toEqual({ code: "42501", message: ACESSO_PODE_TER_MUDADO });
    const rede = { message: "TypeError: Failed to fetch" };
    expect(comFraseDeAcesso(rede)).toBe(rede);
    expect(comFraseDeAcesso(null)).toBeNull();
  });

  it("a frase é a da main, a única coisa que resolve", () => {
    expect(ACESSO_PODE_TER_MUDADO).toBe("Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.");
  });
});

describe("a frase do salvar do produto (rodada 300)", () => {
  it("a recusa por acesso diz a única coisa que resolve, nunca o texto do banco", () => {
    expect(fraseDaGravacaoDoProduto(RLS_DO_INSERT)).toBe(ACESSO_PODE_TER_MUDADO);
    expect(fraseDaGravacaoDoProduto({ code: "no_rows_updated", message: "Nenhuma linha atualizada, sem permissão ou produto inexistente." }))
      .toBe(ACESSO_PODE_TER_MUDADO);
  });

  it("sem internet, diz para conferir a internet", () => {
    expect(fraseDaGravacaoDoProduto({ message: "TypeError: Failed to fetch" })).toBe("Nada foi gravado. Confira a internet e tente de novo.");
  });

  it("a frase da sessão que mudou, que é nossa, passa como veio", () => {
    const erro = { code: "sessao_mudou", message: "O produto não foi cadastrado, porque a sessão mudou. Entre de novo e tente outra vez." };
    expect(fraseDaGravacaoDoProduto(erro)).toBe(erro.message);
  });

  it("qualquer outro erro do banco vira uma frase em português, sem o texto dele", () => {
    const frase = fraseDaGravacaoDoProduto({ code: "22P02", message: 'invalid input syntax for type numeric: "abc"' });
    expect(frase).toBe("Não deu para salvar. Nada foi gravado, tente de novo.");
    expect(fraseDaGravacaoDoProduto(undefined)).toBe("Não deu para salvar. Nada foi gravado, tente de novo.");
  });
});
