import { describe, it, expect } from "vitest";
import { normalizarPergunta, distanciaDeEdicao } from "./textoDaPergunta.js";
import { extrairPeriodos } from "./periodoDaPergunta.js";
import { palavrasRepetidas, CATALOGO } from "./catalogoPerguntas.js";
import { reconhecerPergunta, LIMIAR_RESPONDER } from "./reconhecerPergunta.js";

// Protótipo da rodada 217: reconhecer a pergunta no catálogo sem IA.
// Domingo, 20/12/2026, 15h.
const agora = new Date(2026, 11, 20, 15, 0);
const PRODUTOS = [
  { id: 1, name: "X-Bacon" }, { id: 2, name: "X-Salada" },
  { id: 6, name: "Coca-Cola lata 350ml" }, { id: 7, name: "Coca-Cola 600ml" },
  { id: 11, name: "Pizza Calabresa" }, { id: 12, name: "Pizza Mussarela" },
  { id: 22, name: "Açaí 500ml" }, { id: 24, name: "Pão de Queijo" }, { id: 21, name: "Pastel de Queijo" },
  { id: 28, name: "Prato do Dia" },
];
const reconhecer = (frase) => reconhecerPergunta(frase, { produtos: PRODUTOS, agora });

describe("normalizarPergunta", () => {
  it("tira acento, caixa, pontuação e letra repetida, e abre a abreviação", () => {
    expect(normalizarPergunta("Qto entrou HJ???")).toBe("quanto entrou hoje");
    expect(normalizarPergunta("Oiii, vc tá aí?")).toBe("oi voce esta ai");
    expect(normalizarPergunta("vendas 15/11")).toBe("vendas 15/11");
  });

  it("distância de edição conta troca de letras vizinhas como um erro", () => {
    expect(distanciaDeEdicao("fatuei", "faturei")).toBe(1);
    expect(distanciaDeEdicao("vnedas", "vendas")).toBe(1);
  });
});

describe("extrairPeriodos", () => {
  const tipos = (frase) => extrairPeriodos(normalizarPergunta(frase), agora).periodos.map((p) => p.tipo);

  it("hoje, ontem, semana passada e este mês", () => {
    expect(tipos("quanto vendi hoje")).toEqual(["hoje"]);
    expect(tipos("faturamento de ontem")).toEqual(["ontem"]);
    expect(extrairPeriodos("vendas da semana passada", agora).periodos[0]).toMatchObject({ inicio: "2026-12-07", fim: "2026-12-14" });
    expect(extrairPeriodos("vendas deste mes", agora).periodos[0]).toMatchObject({ inicio: "2026-12-01", fim: "2026-12-21" });
  });

  it("de segunda a sexta é desta semana, e o sábado é o de ontem", () => {
    expect(extrairPeriodos("vendas de segunda a sexta", agora).periodos[0]).toMatchObject({ inicio: "2026-12-14", fim: "2026-12-19" });
    expect(extrairPeriodos("quanto vendi no sabado", agora).periodos[0]).toMatchObject({ inicio: "2026-12-19", fim: "2026-12-20" });
  });

  it("mês pelo nome e dia do mês", () => {
    expect(extrairPeriodos("faturamento de novembro", agora).periodos[0]).toMatchObject({ inicio: "2026-11-01", fim: "2026-12-01" });
    expect(tipos("total vendido dia 15")).toEqual(["data_2026-12-15"]);
  });

  it("acha os dois períodos de uma comparação", () => {
    expect(tipos("hoje foi melhor que ontem")).toEqual(["hoje", "ontem"]);
  });

  it("'dia da semana' e 'bom dia' não são período", () => {
    expect(tipos("qual dia da semana vende mais")).toEqual([]);
    expect(tipos("bom dia jarvas")).toEqual([]);
  });

  it("futuro e parte do dia ficam marcados, não somem", () => {
    expect(extrairPeriodos("quanto vou vender amanha", agora).futuro).toBe(true);
    expect(extrairPeriodos("quanto vendi ontem de manha", agora).periodos[0]).toMatchObject({ tipo: "ontem", parteDoDia: "manha" });
  });
});

describe("catálogo", () => {
  it("nenhuma palavra está em dois conceitos (a segunda lista ganharia em silêncio)", () => {
    expect(palavrasRepetidas()).toEqual([]);
  });

  it("os ids são únicos e todo rótulo é texto sem travessão", () => {
    const ids = CATALOGO.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of CATALOGO) expect(c.rotulo(null, null)).not.toMatch(/—/);
  });
});

describe("reconhecerPergunta, responde direto", () => {
  it.each([
    ["quanto vendi hoje?", "vendas_total", "hoje"],
    ["Quanto faturei ontem", "vendas_total", "ontem"],
    ["fatuei quanto hoje", "vendas_total", "hoje"],
    ["o que mais saiu hoje", "mais_vendidos", "hoje"],
    ["quanto entrou no pix hoje", "formas_pagamento", "hoje"],
    ["o que está acabando no estoque?", "estoque_baixo", undefined],
    ["como abro o caixa?", "como_abrir_caixa", undefined],
  ])("%s", (frase, intencao, periodo) => {
    const r = reconhecer(frase);
    expect(r.faixa).toBe("responder");
    expect(r.resposta.intencao).toBe(intencao);
    expect(r.resposta.periodo?.tipo).toBe(periodo);
  });

  it("acha o produto pelo nome curto e pelo erro de digitação", () => {
    expect(reconhecer("quanto saiu de açaí hoje").resposta).toMatchObject({ intencao: "vendas_produto", produto: { id: 22 } });
    expect(reconhecer("quantos pao de queijo vendi").resposta.produto.id).toBe(24);
  });
});

describe("reconhecerPergunta, na dúvida não responde", () => {
  it("produto ambíguo vira 'Você quis dizer' com cada um", () => {
    const r = reconhecer("quantas coca vendi hoje");
    expect(r.faixa).toBe("sugerir");
    expect(r.sugestoes.slice(0, 2).map((s) => s.produto.id)).toEqual([6, 7]);
  });

  it.each([
    "quanto vendi ontem de manhã",
    "vendas de 2025",
    "quanto vendi de 10 a 15 de novembro",
    "o que mais vende de bebida",
    "qual garçom vendeu mais hoje",
    "quanto vendi no delivery ontem",
    "quanto vou vender amanhã?",
    "qual meu lucro esse mês?",
    "quanto falta pra bater a meta",
  ])("%s nunca recebe resposta direta", (frase) => {
    expect(reconhecer(frase).faixa).not.toBe("responder");
  });

  it("uma palavra que ninguém explica basta para não responder direto", () => {
    // nota 1 vezes 0,8 da palavra desconhecida fica abaixo do limiar
    expect(0.8).toBeLessThan(LIMIAR_RESPONDER);
    expect(reconhecer("quanto vendi hoje pro pessoal").faixa).toBe("sugerir");
  });

  it("'Prato do Dia' não é citado só pela palavra 'dia'", () => {
    expect(reconhecer("qual foi o melhor dia do mês").resposta).toMatchObject({ intencao: "melhor_dia", produto: null });
  });
});

describe("reconhecerPergunta, outro assunto", () => {
  it("só palavras de outro assunto: recusa sem gastar", () => {
    expect(reconhecer("escreve um poema sobre o mar").faixa).toBe("recusar");
    expect(reconhecer("quem ganhou o jogo do flamengo ontem?").faixa).toBe("recusar");
  });

  it("com o negócio junto, nunca recusa", () => {
    const r = reconhecer("quanto vendemos hoje e me escreve um poema");
    expect(r.faixa).not.toBe("recusar");
    expect(r.faixa).not.toBe("responder");
  });

  it("correção de digitação nunca leva para outro assunto ('conta' não vira 'conto')", () => {
    expect(reconhecer("como aplicar desconto na conta").faixa).not.toBe("recusar");
  });
});
