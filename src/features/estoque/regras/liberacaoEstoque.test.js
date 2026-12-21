// TD036, terceira parte (rodada 209): dar entrada e ajustar o saldo do estoque
// passam a exigir a liberação conferida no banco (liberar_estoque e
// ajustar_estoque, migration 20270211). Aqui ficam as frases que as telas
// mostram e a tradução das recusas do banco.
import { describe, it, expect, afterEach } from "vitest";
import {
  SENHA_RECUSADA_NO_ESTOQUE,
  SENHA_NECESSARIA_NO_ESTOQUE,
  CODIGO_LIBERACAO_VENCIDA_NO_BANCO,
  LIBERACAO_VENCIDA,
  LIBERACAO_VENCIDA_SEM_GRAVAR,
  PRAZO_DA_LIBERACAO_MINUTOS,
  ESTOQUE_SEM_INTERNET,
  MENSALIDADE_NO_ESTOQUE,
  ESTOQUE_SEM_CONFIRMACAO,
  LIBERACAO_INDISPONIVEL,
  QUANTIDADE_ACIMA_DO_TETO,
  recusaDoEstoque,
  recusaDaLiberacao,
} from "./liberacaoEstoque";

afterEach(() => {
  delete globalThis.navigator.onLine;
});

const FRASES = [
  SENHA_RECUSADA_NO_ESTOQUE, SENHA_NECESSARIA_NO_ESTOQUE, LIBERACAO_VENCIDA, LIBERACAO_VENCIDA_SEM_GRAVAR,
  ESTOQUE_SEM_INTERNET, MENSALIDADE_NO_ESTOQUE, ESTOQUE_SEM_CONFIRMACAO, LIBERACAO_INDISPONIVEL,
  QUANTIDADE_ACIMA_DO_TETO,
];

describe("frases do estoque com a liberação no banco", () => {
  it("nenhuma frase de tela tem travessão nem emoji", () => {
    for (const frase of FRASES) {
      expect(frase).not.toMatch(/—/);
      expect(frase).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it("a senha errada continua com a frase que a tela de Estoque já mostrava", () => {
    expect(SENHA_RECUSADA_NO_ESTOQUE).toBe("Senha incorreta. Apenas administrador ou gerente pode liberar.");
  });

  it("o prazo é de 15 minutos e a frase do vencimento diz isso", () => {
    expect(PRAZO_DA_LIBERACAO_MINUTOS).toBe(15);
    expect(LIBERACAO_VENCIDA_SEM_GRAVAR).toContain("15 minutos sem gravar");
  });

  it("o código da liberação vencida é o próprio do banco", () => {
    expect(CODIGO_LIBERACAO_VENCIDA_NO_BANCO).toBe("GME01");
  });

  it("a frase do teto fala do número digitado, sem prometer um limite do estoque (a entrada soma além dele)", () => {
    expect(QUANTIDADE_ACIMA_DO_TETO).toContain("1 bilhão");
    expect(QUANTIDADE_ACIMA_DO_TETO).toContain("confira o número digitado");
    expect(QUANTIDADE_ACIMA_DO_TETO).not.toMatch(/estoque aceita/i);
  });

  it("a tela mostra a frase do teto que o banco devolve", () => {
    expect(recusaDoEstoque({ code: "22023", message: QUANTIDADE_ACIMA_DO_TETO })).toEqual({ code: "recusado", message: QUANTIDADE_ACIMA_DO_TETO });
  });
});

describe("recusaDoEstoque, a recusa do banco como a tela mostra", () => {
  it("sem erro, nada", () => {
    expect(recusaDoEstoque(null)).toBe(null);
    expect(recusaDoEstoque(undefined)).toBe(null);
  });

  it("sem internet vem primeiro, com a frase de que precisa de conexão", () => {
    expect(recusaDoEstoque({ message: "TypeError: Failed to fetch" })).toEqual({ code: "sem_conexao", message: ESTOQUE_SEM_INTERNET });
  });

  it("o navegador sem rede também é sem conexão, qualquer que seja o erro", () => {
    Object.defineProperty(globalThis.navigator, "onLine", { configurable: true, get: () => false });
    expect(recusaDoEstoque({ code: "GME01", message: LIBERACAO_VENCIDA })).toEqual({ code: "sem_conexao", message: ESTOQUE_SEM_INTERNET });
  });

  it("a liberação vencida no banco vira o código que volta a tela para bloqueada", () => {
    expect(recusaDoEstoque({ code: "GME01", message: "qualquer coisa" })).toEqual({ code: "liberacao_vencida", message: LIBERACAO_VENCIDA });
  });

  it("muitas tentativas vai com a frase do banco", () => {
    const frase = "Muitas tentativas de senha. Aguarde um minuto e tente novamente.";
    expect(recusaDoEstoque({ code: "P0001", message: frase })).toEqual({ code: "senha_nao_verificada", message: frase });
  });

  it("a mensalidade tem frase própria, que diz onde resolver", () => {
    expect(recusaDoEstoque({ code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." }))
      .toEqual({ code: "mensalidade_atrasada", message: MENSALIDADE_NO_ESTOQUE });
  });

  it("cargo, permissão e dado fora do lugar mostram a frase da migration", () => {
    const permissao = "Seu usuário não tem a permissão Estoque. O dono pode liberar em Configurações, Usuários.";
    expect(recusaDoEstoque({ code: "42501", message: permissao })).toEqual({ code: "recusado", message: permissao });
    const produto = "Este produto não foi encontrado no estabelecimento. Atualize a tela e tente de novo.";
    expect(recusaDoEstoque({ code: "22023", message: produto })).toEqual({ code: "recusado", message: produto });
  });

  it("texto técnico do Postgres nunca vai para a tela", () => {
    expect(recusaDoEstoque({ code: "42501", message: "permission denied for function ajustar_estoque" })).toBe(null);
    expect(recusaDoEstoque({ code: "22023", message: "new row violates check constraint" })).toBe(null);
    expect(recusaDoEstoque({ code: "XX000", message: "algo quebrou" })).toBe(null);
  });
});

describe("recusaDaLiberacao, a resposta da senha como o campo da senha mostra", () => {
  it("senha errada e senha em branco têm as frases da janela", () => {
    expect(recusaDaLiberacao({ liberado: false, recusa: "senha_incorreta" })).toEqual({ code: "senha_incorreta", message: SENHA_RECUSADA_NO_ESTOQUE });
    expect(recusaDaLiberacao({ liberado: false, recusa: "senha_necessaria" })).toEqual({ code: "senha_necessaria", message: SENHA_NECESSARIA_NO_ESTOQUE });
  });

  it("liberado não é recusa", () => {
    expect(recusaDaLiberacao({ liberado: true, autorizado_por: "Gil Gerente" })).toBe(null);
  });

  it("resposta sem o que se espera não libera, com frase de que não deu para conferir", () => {
    expect(recusaDaLiberacao(null)).toEqual({ code: "resposta_inesperada", message: LIBERACAO_INDISPONIVEL });
    expect(recusaDaLiberacao({ liberado: "sim" })).toEqual({ code: "resposta_inesperada", message: LIBERACAO_INDISPONIVEL });
  });
});
