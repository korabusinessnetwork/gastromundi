// TD036, segunda parte (rodada 208): a sangria e o suprimento registrados pela
// função do banco, que confere a senha do gerente ou admin acima do limite. Aqui
// ficam as frases que a janela mostra e a tradução das recusas do banco.
import { describe, it, expect, afterEach } from "vitest";
import {
  SENHA_RECUSADA_NA_RETIRADA,
  CODIGO_CAIXA_FECHADO_NO_BANCO,
  CAIXA_FECHADO,
  MOVIMENTO_SEM_INTERNET,
  MENSALIDADE_NO_MOVIMENTO,
  RECUSAS_DA_SENHA_NO_MOVIMENTO,
  CODIGO_GAVETA_NO_BANCO,
  GAVETA_SEM_DINHEIRO,
  senhaNecessaria,
  recusaDoMovimento,
} from "./movimentoNoBanco";
import { MOTIVO_MAX, MOTIVO_MIN } from "./caixaMovimentos";

// O teste sem rede põe `onLine` no próprio navigator; apagar volta ao do protótipo.
afterEach(() => {
  delete globalThis.navigator.onLine;
});

describe("frases da sangria com a senha conferida no banco", () => {
  it("nenhuma frase de tela tem travessão", () => {
    for (const frase of [SENHA_RECUSADA_NA_RETIRADA, CAIXA_FECHADO, MOVIMENTO_SEM_INTERNET, MENSALIDADE_NO_MOVIMENTO, senhaNecessaria(200), senhaNecessaria(200, 150)]) {
      expect(frase).not.toMatch(/—/);
    }
  });

  it("a senha necessária diz o limite em reais", () => {
    expect(senhaNecessaria(150)).toBe("Retirada acima de R$ 150,00 precisa da senha de um gerente ou admin.");
  });

  it("TD047: com retiradas sem senha neste caixa, a senha necessária diz quanto já saiu e o limite", () => {
    expect(senhaNecessaria(200, 150)).toBe(
      "Já saíram R$ 150,00 sem senha neste caixa, o limite é R$ 200,00. Esta retirada precisa da senha de um gerente ou admin.",
    );
  });

  it("TD047: sem nada retirado, ou sem o número (banco ainda na 20270210), a frase de antes", () => {
    for (const ja of [0, undefined, null, NaN, -10]) {
      expect(senhaNecessaria(150, ja)).toBe(senhaNecessaria(150));
    }
  });

  it("as recusas da senha são as três que vão para o campo da senha", () => {
    expect(RECUSAS_DA_SENHA_NO_MOVIMENTO).toEqual(["senha_incorreta", "senha_nao_verificada", "senha_necessaria"]);
  });

  it("o teto do motivo cabe o que o app sempre gravou e é maior que o mínimo", () => {
    // sanitizeInput corta em 60 desde a F005; o teto do banco não recusa nada
    // que o app de antes gravava.
    expect(MOTIVO_MAX).toBe(60);
    expect(MOTIVO_MAX).toBeGreaterThan(MOTIVO_MIN);
  });
});

describe("recusaDoMovimento, a recusa do banco como a janela mostra", () => {
  it("sem erro, nada", () => {
    expect(recusaDoMovimento(null)).toBe(null);
  });

  it("sem internet vem primeiro, com a frase de que precisa de conexão", () => {
    expect(recusaDoMovimento({ message: "TypeError: Failed to fetch" })).toEqual({ code: "sem_conexao", message: MOVIMENTO_SEM_INTERNET });
  });

  it("o navegador sem rede também é sem conexão, qualquer que seja o erro", () => {
    Object.defineProperty(globalThis.navigator, "onLine", { configurable: true, get: () => false });
    expect(recusaDoMovimento({ code: "42501", message: "qualquer" })).toEqual({ code: "sem_conexao", message: MOVIMENTO_SEM_INTERNET });
  });

  it("muitas tentativas vai para o campo da senha, com a frase do banco", () => {
    const frase = "Muitas tentativas de senha. Aguarde um minuto e tente novamente.";
    expect(recusaDoMovimento({ code: "P0001", message: frase })).toEqual({ code: "senha_nao_verificada", message: frase });
  });

  it("caixa fechado no banco tem código e frase próprios", () => {
    expect(recusaDoMovimento({ code: CODIGO_CAIXA_FECHADO_NO_BANCO, message: "x" })).toEqual({ code: "caixa_fechado", message: CAIXA_FECHADO });
  });

  it("mensalidade atrasada diz onde regularizar", () => {
    expect(recusaDoMovimento({ code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." }))
      .toEqual({ code: "mensalidade_atrasada", message: MENSALIDADE_NO_MOVIMENTO });
  });

  it("cargo e dado fora do lugar mostram a frase da migration", () => {
    expect(recusaDoMovimento({ code: "42501", message: "Seu usuário não pode movimentar o dinheiro do caixa." }))
      .toEqual({ code: "recusado", message: "Seu usuário não pode movimentar o dinheiro do caixa." });
    expect(recusaDoMovimento({ code: "22023", message: "O motivo passa de 60 letras." }))
      .toEqual({ code: "recusado", message: "O motivo passa de 60 letras." });
  });

  it("texto técnico do Postgres nunca vai para a tela", () => {
    expect(recusaDoMovimento({ code: "42501", message: "permission denied for table caixa_movimentos" })).toBe(null);
    expect(recusaDoMovimento({ code: "23502", message: "null value in column" })).toBe(null);
  });

  // TD044 (rodada 213, migration 20270215): o banco confere o dinheiro na
  // gaveta da sessão e recusa com o código próprio e a frase da janela, com o
  // valor que ele contou.
  it("TD044: a retirada maior que a gaveta do banco mostra a frase do banco, com o valor que ele contou", () => {
    expect(CODIGO_GAVETA_NO_BANCO).toBe("GMC06");
    expect(recusaDoMovimento({ code: "GMC06", message: "A gaveta tem R$ 80,00, não dá para retirar mais que isso." }))
      .toEqual({ code: "gaveta_sem_dinheiro", message: "A gaveta tem R$ 80,00, não dá para retirar mais que isso." });
    expect(recusaDoMovimento({ code: "GMC06", message: "Não há dinheiro na gaveta para retirar." }))
      .toEqual({ code: "gaveta_sem_dinheiro", message: "Não há dinheiro na gaveta para retirar." });
  });

  it("TD044: a recusa da gaveta não é da senha, e vai para o aviso da janela", () => {
    expect(RECUSAS_DA_SENHA_NO_MOVIMENTO).not.toContain("gaveta_sem_dinheiro");
  });

  it("TD044: sem a frase, ou com texto técnico, a recusa da gaveta mostra a frase de sempre", () => {
    expect(recusaDoMovimento({ code: "GMC06", message: "" })).toEqual({ code: "gaveta_sem_dinheiro", message: GAVETA_SEM_DINHEIRO });
    expect(recusaDoMovimento({ code: "GMC06", message: "syntax error at or near" })).toEqual({ code: "gaveta_sem_dinheiro", message: GAVETA_SEM_DINHEIRO });
    expect(GAVETA_SEM_DINHEIRO).not.toMatch(/—/);
  });
});
