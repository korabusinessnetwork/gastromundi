import { describe, it, expect } from "vitest";
import { RESPOSTA_DIRETA_LIGADA, decidirSaida, MAX_SUGESTOES_NA_TELA } from "./saidaDaPergunta";
import { reconhecerPergunta } from "./reconhecerPergunta";

const HOJE = "2026-12-20";
const reconhecer = (frase) => reconhecerPergunta(frase, { hoje: HOJE });

describe("a resposta direta ao texto digitado nasce desligada (decisão do dono, pendência T item 5)", () => {
  it("a constante exportada é false", () => {
    expect(RESPOSTA_DIRETA_LIGADA).toBe(false);
  });

  it("desligada, o reconhecimento seguro vira a primeira opção do Você quis dizer", () => {
    const s = decidirSaida(reconhecer("quanto vendi hoje?"));
    expect(s.tipo).toBe("sugestoes");
    expect(s.sugestoes[0]).toMatchObject({ id: "vendas_total", chavePeriodo: "hoje", rotulo: "Quanto vendi hoje (20/12)?" });
    expect(s.sugestoes.length).toBeLessThanOrEqual(MAX_SUGESTOES_NA_TELA);
    expect(new Set(s.sugestoes.map((x) => `${x.id}:${x.chavePeriodo}`)).size).toBe(s.sugestoes.length);
  });

  it("ligada, mostra o que entendeu (Entendi) e guarda as outras para o Não era isso?", () => {
    const s = decidirSaida(reconhecer("quanto vendi hoje?"), { respostaDireta: true });
    expect(s.tipo).toBe("entendi");
    expect(s.resposta).toMatchObject({ id: "vendas_total", rotulo: "Quanto vendi hoje (20/12)?" });
    expect(Array.isArray(s.alternativas)).toBe(true);
  });
});

describe("as outras saídas", () => {
  it("dúvida vira Você quis dizer", () => {
    expect(decidirSaida(reconhecer("quem abriu o caixa hoje")).tipo).toBe("sugestoes");
  });

  it("outro assunto vira recusa local, sem gastar", () => {
    expect(decidirSaida(reconhecer("escreve um poema"))).toEqual({ tipo: "recusa" });
  });

  it("o resto vira a oferta da IA, com confirmação", () => {
    expect(decidirSaida(reconhecer("que promoção posso fazer na terça?"))).toEqual({ tipo: "oferta_ia" });
  });

  it("cumprimento tem a frase fixa", () => {
    expect(decidirSaida(reconhecer("bom dia"))).toEqual({ tipo: "cumprimento", variante: "saudacao" });
    expect(decidirSaida(reconhecer("valeu"))).toEqual({ tipo: "cumprimento", variante: "agradecimento" });
  });

  it("texto vazio não faz nada", () => {
    expect(decidirSaida(reconhecer("  "))).toEqual({ tipo: "nada" });
  });
});
