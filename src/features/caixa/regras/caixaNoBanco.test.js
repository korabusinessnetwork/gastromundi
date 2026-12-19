// TD046 (rodada 213): abrir e fechar o caixa pelas funções do banco
// (abrir_caixa e fechar_caixa, migration 20270215). Aqui ficam as frases que a
// tela mostra e a tradução das recusas do banco.
import { describe, it, expect, afterEach } from "vitest";
import {
  CODIGO_CAIXA_JA_ABERTO,
  CODIGO_CAIXA_JA_FECHADO,
  CAIXA_JA_ABERTO,
  CAIXA_JA_FECHADO,
  CAIXA_JA_FECHADO_TENTATIVA_ANTERIOR,
  CAIXA_SEM_INTERNET,
  MENSALIDADE_NO_CAIXA,
  ABERTURA_NAO_REGISTRADA,
  FECHAMENTO_NAO_REGISTRADO,
  ABERTURA_SEM_CONFIRMACAO,
  FECHAMENTO_SEM_CONFIRMACAO,
  recusaDoCaixa,
} from "./caixaNoBanco";

afterEach(() => {
  delete globalThis.navigator.onLine;
});

const FRASES = [CAIXA_JA_ABERTO, CAIXA_JA_FECHADO, CAIXA_JA_FECHADO_TENTATIVA_ANTERIOR, CAIXA_SEM_INTERNET, MENSALIDADE_NO_CAIXA,
  ABERTURA_NAO_REGISTRADA, FECHAMENTO_NAO_REGISTRADO, ABERTURA_SEM_CONFIRMACAO, FECHAMENTO_SEM_CONFIRMACAO];

describe("frases de abrir e fechar o caixa pelo banco", () => {
  it("nenhuma frase de tela tem travessão nem emoji, e nenhuma fala em banco", () => {
    for (const frase of FRASES) {
      expect(frase).not.toMatch(/—/);
      expect(frase).not.toMatch(/\p{Extended_Pictographic}/u);
      // "Banco" no balcão é o de dinheiro.
      expect(frase).not.toMatch(/\bbanco\b/i);
    }
  });

  it("os códigos são os da migration: já aberto GMC05, já fechado GMC04 (o mesmo do caixa fechado na retirada)", () => {
    expect(CODIGO_CAIXA_JA_ABERTO).toBe("GMC05");
    expect(CODIGO_CAIXA_JA_FECHADO).toBe("GMC04");
  });
});

describe("recusaDoCaixa: a recusa do banco como a tela mostra", () => {
  it("sem recusa, nada", () => {
    expect(recusaDoCaixa(null)).toBeNull();
    expect(recusaDoCaixa(undefined)).toBeNull();
  });

  it("caixa aberto em outro aparelho: o código próprio vira a frase da tela", () => {
    expect(recusaDoCaixa({ code: "GMC05", message: "O caixa já está aberto." }))
      .toEqual({ code: "caixa_ja_aberto", message: CAIXA_JA_ABERTO });
  });

  it("caixa fechado em outro aparelho: diz que este fechamento não foi registrado", () => {
    expect(recusaDoCaixa({ code: "GMC04", message: "qualquer coisa" }))
      .toEqual({ code: "caixa_ja_fechado", message: CAIXA_JA_FECHADO });
    expect(CAIXA_JA_FECHADO).toMatch(/não foi registrado/);
  });

  it("depois de uma tentativa sem resposta, o caixa já fechado não nega o registro e diz onde conferir (ajuste A-01)", () => {
    expect(CAIXA_JA_FECHADO_TENTATIVA_ANTERIOR).not.toMatch(/não foi registrad/);
    expect(CAIXA_JA_FECHADO_TENTATIVA_ANTERIOR).toMatch(/^O caixa já está fechado\./);
    expect(CAIXA_JA_FECHADO_TENTATIVA_ANTERIOR).toMatch(/pode ter sido registrada/);
    // O caminho com os nomes da tela: o item Relatório da barra lateral e a aba Fechamentos.
    expect(CAIXA_JA_FECHADO_TENTATIVA_ANTERIOR).toMatch(/Relatório, na aba Fechamentos\.$/);
  });

  it("sem internet vem primeiro: nada mais vale sem conexão", () => {
    expect(recusaDoCaixa({ message: "TypeError: Failed to fetch" })).toEqual({ code: "sem_conexao", message: CAIXA_SEM_INTERNET });
    globalThis.navigator.onLine = false;
    expect(recusaDoCaixa({ code: "GMC05", message: "O caixa já está aberto." }).code).toBe("sem_conexao");
  });

  it("estabelecimento bloqueado pela mensalidade: a frase de como regularizar", () => {
    expect(recusaDoCaixa({ code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." }))
      .toEqual({ code: "mensalidade_atrasada", message: MENSALIDADE_NO_CAIXA });
  });

  it("cargo e dado fora do lugar: as frases da migration, que são nossas", () => {
    expect(recusaDoCaixa({ code: "42501", message: "Seu usuário não pode abrir nem fechar o caixa." }))
      .toEqual({ code: "recusado", message: "Seu usuário não pode abrir nem fechar o caixa." });
    expect(recusaDoCaixa({ code: "22023", message: "O fundo de caixa não pode ser negativo." }))
      .toEqual({ code: "recusado", message: "O fundo de caixa não pode ser negativo." });
  });

  it("texto técnico do Postgres nunca vai para a tela", () => {
    expect(recusaDoCaixa({ code: "42501", message: "permission denied for function abrir_caixa" })).toBeNull();
    expect(recusaDoCaixa({ code: "42501", message: "new row violates row-level security policy for table \"config\"" })).toBeNull();
    expect(recusaDoCaixa({ code: "23502", message: "null value in column" })).toBeNull();
  });
});
