import { describe, it, expect } from "vitest";
import {
  historicoParaIA, textoDaConfirmacao, fraseDoLimite, recusaDoPlanoSemPerguntas, podeTentarDeNovo, TEXTO_DE_AJUDA,
  FRASE_RECUSA_LOCAL, FRASE_SEM_PALAVRAS, frasesDoCumprimento, MAX_FALAS_DO_HISTORICO, MAX_TEXTO_DA_RESPOSTA_NO_HISTORICO,
} from "./conversaDoPainel";
import { ERRO_IA_FORA_DO_AR, ERRO_FALHA_DA_IA, FRASE_FORA_DO_ASSUNTO } from "../../../../supabase/functions/_shared/conversaJarvas.ts";
import { decidirCotaJarvas } from "../../../../supabase/functions/_shared/limiteJarvas.ts";

const EMOJI = /(?![©®™])\p{Extended_Pictographic}/u;

describe("histórico curto mandado à IA", () => {
  const ia = (pergunta, texto) => ({ papel: "jarvas", tipo: "ia", pergunta, texto });

  it("só as falas que foram e voltaram da IA, nunca as respostas do menu, as sugestões nem os erros", () => {
    const mensagens = [
      { papel: "usuario", texto: "Quanto vendi hoje?" },
      { papel: "jarvas", tipo: "resposta", texto: "Hoje até agora: R$ 100,00 em 2 vendas." },
      { papel: "usuario", texto: "que promoção faço?" },
      { papel: "jarvas", tipo: "confirmacao", pergunta: "que promoção faço?" },
      ia("que promoção faço?", "Faça um combo."),
      { papel: "jarvas", tipo: "erro", texto: "Falha ao consultar o assistente. Tente novamente.", pergunta: "e na terça?" },
      { papel: "jarvas", tipo: "sugestoes", sugestoes: [] },
    ];
    expect(historicoParaIA(mensagens)).toEqual([
      { papel: "usuario", texto: "que promoção faço?" },
      { papel: "jarvas", texto: "Faça um combo." },
    ]);
  });

  it("no máximo 4 falas, as mais recentes, e a resposta antiga do Jarvas cortada em 800 caracteres", () => {
    expect(MAX_FALAS_DO_HISTORICO).toBe(4);
    expect(MAX_TEXTO_DA_RESPOSTA_NO_HISTORICO).toBe(800);
    const h = historicoParaIA([ia("p1", "r1"), ia("p2", "r2"), ia("p3", "x".repeat(2000))]);
    expect(h).toHaveLength(4);
    expect(h[0]).toEqual({ papel: "usuario", texto: "p2" });
    expect(h[3].texto).toHaveLength(800);
  });

  it("sem conversa com a IA, manda lista vazia", () => {
    expect(historicoParaIA([])).toEqual([]);
  });
});

describe("confirmação antes de gastar", () => {
  it("com o número que o banco devolveu", () => {
    expect(textoDaConfirmacao({ restantes: 27 })).toBe("Perguntar ao Jarvas? Restam 27 perguntas livres hoje.");
    expect(textoDaConfirmacao({ restantes: 1 })).toBe("Perguntar ao Jarvas? Resta 1 pergunta livre hoje.");
  });

  it("sem o número (função do banco ainda ausente), diz só que usa uma pergunta livre", () => {
    expect(textoDaConfirmacao(null)).toBe("Perguntar ao Jarvas? Usa uma das perguntas livres de hoje.");
    expect(textoDaConfirmacao({ restantes: null })).toBe("Perguntar ao Jarvas? Usa uma das perguntas livres de hoje.");
  });
});

describe("trava do limite: só o botão de perguntar trava", () => {
  it("a frase do spec, com o limite do plano", () => {
    expect(fraseDoLimite(30)).toBe("As 30 perguntas livres de hoje acabaram. As perguntas prontas continuam liberadas, e amanhã libera de novo.");
    expect(fraseDoLimite(1)).toBe("A pergunta livre de hoje acabou. As perguntas prontas continuam liberadas, e amanhã libera de novo.");
    expect(fraseDoLimite(null)).toBe("As perguntas livres de hoje acabaram. As perguntas prontas continuam liberadas, e amanhã libera de novo.");
  });

  it("plano sem pergunta livre nenhuma (limite 0): diz que o plano não inclui, sem prometer que amanhã libera (ajuste 2)", () => {
    // A primeira frase é a da função de borda para o mesmo caso, para o balão
    // da recusa e a trava dizerem a mesma coisa.
    expect(fraseDoLimite(0)).toBe("O plano do estabelecimento não inclui perguntas ao Jarvas. As perguntas prontas continuam liberadas.");
    expect(fraseDoLimite(0)).not.toMatch(/amanhã/i);
  });

  it("reconhece a recusa da função de borda para o plano sem perguntas, e só ela (ajuste 2)", () => {
    // As frases vêm de decidirCotaJarvas (supabase/functions/_shared/limiteJarvas.ts):
    // se a da função mudar, este teste reprova antes de a tela voltar a se contradizer.
    const semPerguntas = decidirCotaJarvas({ permitido: false, motivo: "limite", limite: 0 }, null);
    const acabaram = decidirCotaJarvas({ permitido: false, motivo: "limite", limite: 30 }, null);
    expect(semPerguntas).toMatchObject({ segue: false, status: 429 });
    expect(recusaDoPlanoSemPerguntas(semPerguntas.mensagem)).toBe(true);
    expect(fraseDoLimite(0).startsWith(semPerguntas.mensagem)).toBe(true);
    expect(recusaDoPlanoSemPerguntas(acabaram.mensagem)).toBe(false);
    for (const outra of [null, undefined, "", "Sem conexão com o assistente. Tente novamente.", 429]) {
      expect(recusaDoPlanoSemPerguntas(outra), String(outra)).toBe(false);
    }
  });
});

describe("Tentar de novo só quando adianta", () => {
  it("falha que passa sozinha (rede, 5xx) oferece tentar de novo", () => {
    expect(podeTentarDeNovo({ status: null, mensagem: "Sem conexão com o assistente. Tente novamente." })).toBe(true);
    expect(podeTentarDeNovo({ status: 502, mensagem: ERRO_FALHA_DA_IA })).toBe(true);
    expect(podeTentarDeNovo({ status: 503, mensagem: "Não consegui ler os números do estabelecimento agora. Tente de novo em instantes." })).toBe(true);
  });

  it("IA fora do ar por configuração, limite, acesso e pergunta inválida não oferecem", () => {
    expect(podeTentarDeNovo({ status: 502, mensagem: ERRO_IA_FORA_DO_AR })).toBe(false);
    for (const status of [400, 401, 403, 429]) expect(podeTentarDeNovo({ status, mensagem: "x" }), String(status)).toBe(false);
  });

  it("sem a chave da IA na função (503, não está disponível agora) não oferece: é configuração e não passa sozinha (ajuste 1)", () => {
    // A frase de supabase/functions/jarvas-assistente/index.ts quando falta a ANTHROPIC_API_KEY.
    expect(podeTentarDeNovo({ status: 503, mensagem: "O assistente não está disponível agora." })).toBe(false);
  });
});

describe("frases da tela", () => {
  it("o texto de ajuda diz que as perguntas prontas são de graça e que a digitada que vai ao Jarvas usa uma pergunta livre do dia", () => {
    // Ajuste 1: "livres" fica só para a cota do dia; a pergunta pronta é "de graça".
    expect(TEXTO_DE_AJUDA).toBe("Os números vêm dos seus dados reais. As perguntas prontas são de graça e não têm limite. A pergunta que você escreve e vai ao Jarvas usa uma das perguntas livres do dia.");
  });

  it("texto sem palavras para ler (só emoji, só pontuação, outra escrita) tem frase fixa, sem gastar (ajuste 1)", () => {
    expect(FRASE_SEM_PALAVRAS).toBe("Não entendi. Escreva a sua pergunta com palavras, em português, ou toque numa pergunta pronta acima.");
  });

  it("a recusa local é a mesma frase que a IA devolve, para a pessoa ler uma recusa só", () => {
    expect(FRASE_RECUSA_LOCAL).toBe(FRASE_FORA_DO_ASSUNTO);
  });

  it("nenhuma tem travessão nem emoji", () => {
    const todas = [TEXTO_DE_AJUDA, FRASE_RECUSA_LOCAL, FRASE_SEM_PALAVRAS, ...Object.values(frasesDoCumprimento), textoDaConfirmacao(null), textoDaConfirmacao({ restantes: 5 }), fraseDoLimite(30), fraseDoLimite(null), fraseDoLimite(0)];
    for (const f of todas) {
      expect(f).not.toContain("—");
      expect(f).not.toMatch(EMOJI);
    }
  });
});
