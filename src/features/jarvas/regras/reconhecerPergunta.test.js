import { describe, it, expect } from "vitest";
import { reconhecerPergunta, lerContinuacao, LIMIAR_RESPONDER } from "./reconhecerPergunta";
import { CATALOGO } from "./catalogoPerguntas";

// O reconhecedor de texto livre sem IA, trazido do protótipo da rodada 217
// (tools/prototipos/jarvas-economico) com as correções (a) a (g) da seção
// "Reconhecimento" de specs/jarvas-economico.md. Domingo, 20/12/2026, no dia
// do estabelecimento.
const HOJE = "2026-12-20";
const PRODUTOS = [
  { id: 1, name: "X-Bacon" }, { id: 2, name: "X-Salada" },
  { id: 6, name: "Coca-Cola lata 350ml" }, { id: 7, name: "Coca-Cola 600ml" },
  { id: 22, name: "Açaí 500ml" }, { id: 24, name: "Pão de Queijo" }, { id: 28, name: "Prato do Dia" },
];
const reconhecer = (frase, extra = {}) => reconhecerPergunta(frase, { produtos: PRODUTOS, hoje: HOJE, ...extra });

describe("reconhecimento seguro (vai para o topo do Você quis dizer enquanto a resposta direta está desligada)", () => {
  it.each([
    ["quanto vendi hoje?", "vendas_total", "hoje"],
    ["Quanto faturei ontem", "vendas_total", "ontem"],
    ["qto entrou hj", "vendas_total", "hoje"],
    ["quanto vendemos esse mês?", "vendas_total", "mes"],
    ["o que mais saiu hoje", "mais_vendidos", "hoje"],
    ["quanto entrou no pix hoje", "formas_pagamento", "hoje"],
    ["qual o ticket medio da semana", "ticket_medio", null],
    ["o que está acabando no estoque?", "estoque_baixo", null],
    ["o caixa está aberto?", "caixa_status", null],
    ["tenho conta vencida?", "contas_vencidas", null],
    ["como abro o caixa?", "como_abrir_caixa", null],
    ["como dou desconto", "como_dar_desconto", null],
    ["o que você sabe fazer?", "o_que_voce_faz", null],
  ])("%s", (frase, id, chave) => {
    const r = reconhecer(frase);
    expect(r.faixa).toBe("responder");
    expect(r.resposta.id).toBe(id);
    if (chave) expect(r.resposta.chavePeriodo).toBe(chave);
  });

  it("o período da resposta é o do dia do estabelecimento, com a data", () => {
    expect(reconhecer("quanto faturei ontem").resposta).toMatchObject({ chavePeriodo: "ontem", rotulo: "Quanto vendi ontem (19/12)?" });
  });
});

describe("correção (a): palavras que mudam o sentido levam a Você quis dizer", () => {
  it.each([
    "qual foi a maior venda de hoje",
    "quem abriu o caixa hoje",
    "quanto vendi hoje sem os cancelamentos",
    "quem deu desconto hoje",
    "quanto vendi na última hora",
    "quanto cada garçom vendeu hoje",
    "quanto vendi por garçom",
    "quanto vendi por pessoa hoje",
    "qual a receita do bolo de cenoura",
    "quanto vendi exceto bebidas",
  ])("%s nunca recebe resposta direta", (frase) => {
    const r = reconhecer(frase);
    expect(["sugerir", "oferecer_ia"]).toContain(r.faixa);
    expect(r.leitura.mudaSentido).toBe(true);
  });

  it("quem abriu o caixa: sugere a pergunta pronta parecida, sem afirmar que é ela", () => {
    const r = reconhecer("quem abriu o caixa hoje");
    expect(r.faixa).toBe("sugerir");
    expect(r.sugestoes.map((s) => s.id)).toContain("caixa_status");
  });
});

describe("correção (b): palavra corrigida por digitação nunca dá resposta direta", () => {
  it("erro de digitação vira sugestão, com a pergunta certa em primeiro", () => {
    const r = reconhecer("fatuei quanto hoje");
    expect(r.faixa).toBe("sugerir");
    expect(r.sugestoes[0]).toMatchObject({ id: "vendas_total", chavePeriodo: "hoje" });
    expect(r.leitura.corrigidas).toBeGreaterThan(0);
  });

  it("'vencido' não é corrigido para 'vendido'", () => {
    const r = reconhecer("o que está vencido");
    expect(r.faixa).not.toBe("responder");
    expect(r.sugestoes.map((s) => s.id)).not.toContain("vendas_total");
  });

  it("'banco' não vira 'lanço' e 'entre' não vira 'entra'", () => {
    expect(reconhecer("qual o saldo do banco").leitura.corrigidas).toBe(0);
    expect(reconhecer("quanto vendi entre 18h e 20h").leitura.corrigidas).toBe(0);
  });
});

describe("correção (c): recusa local só quando toda palavra é conhecida", () => {
  it("só palavras de outro assunto, todas conhecidas: recusa sem gastar", () => {
    expect(reconhecer("escreve um poema").faixa).toBe("recusar");
    expect(reconhecer("quem ganhou o jogo do flamengo ontem?").faixa).toBe("recusar");
    expect(reconhecer("me conta uma piada").faixa).toBe("recusar");
  });

  it("uma palavra que o reconhecedor não conhece basta para não recusar", () => {
    const r = reconhecer("escreve um poema sobre o mar");
    expect(r.faixa).not.toBe("recusar");
    expect(r.leitura.desconhecidas).toContain("mar");
  });

  it("política, história, conto, santos, presidente e governo não recusam mais", () => {
    for (const frase of ["qual a política de troca", "historia das vendas", "quanto pago de imposto ao governo", "fornecedor de santos"]) {
      expect(reconhecer(frase).faixa, frase).not.toBe("recusar");
    }
  });

  it("com o negócio junto, nunca recusa nem responde direto", () => {
    const r = reconhecer("quanto vendemos hoje e me escreve um poema");
    expect(r.faixa).not.toBe("recusar");
    expect(r.faixa).not.toBe("responder");
  });
});

describe("conversa", () => {
  it("cumprimento e agradecimento têm frase fixa no aparelho, sem gastar", () => {
    expect(reconhecer("oi")).toMatchObject({ faixa: "conversa", variante: "saudacao" });
    expect(reconhecer("bom dia jarvas")).toMatchObject({ faixa: "conversa", variante: "saudacao" });
    expect(reconhecer("obrigado!")).toMatchObject({ faixa: "conversa", variante: "agradecimento" });
  });

  it("cumprimento com pergunta junto não é só conversa", () => {
    expect(reconhecer("oi, quanto vendi hoje?").faixa).not.toBe("conversa");
  });
});

describe("período que o menu não tem e o futuro", () => {
  it.each(["quanto vendi semana passada", "faturamento de novembro", "vendas de 2025", "quanto vou vender amanhã?", "quanto vendi ontem de manhã"])(
    "%s não responde direto nem sugere a pergunta num período que não é o dito",
    (frase) => {
      const r = reconhecer(frase);
      expect(r.faixa).not.toBe("responder");
      for (const s of r.sugestoes) expect(["vendas_total", "numero_vendas"]).not.toContain(s.id);
    },
  );

  it("dois períodos numa frase (hoje contra ontem) não vão direto para a comparação fixa", () => {
    expect(reconhecer("hoje foi melhor que ontem").faixa).not.toBe("responder");
  });
});

describe("produto do cadastro", () => {
  it("produto citado nunca vira resposta direta de uma pergunta sem produto", () => {
    expect(reconhecer("quanto vendi de coca hoje").faixa).not.toBe("responder");
    expect(reconhecer("quanto saiu de açaí hoje").leitura.produto).toMatchObject({ id: 22 });
  });

  it("'Prato do Dia' não é citado só pela palavra 'dia'", () => {
    expect(reconhecer("qual foi o melhor dia do mês").leitura.produto).toBeNull();
  });
});

describe("correção (e): o reconhecedor lê do catálogo que recebe", () => {
  it("sem as perguntas de vendas (a pessoa não vê o Relatório), não sugere vendas", () => {
    const semVendas = CATALOGO.filter((c) => c.assunto !== "vendas");
    const r = reconhecer("quanto vendi hoje", { catalogo: semVendas });
    expect(r.faixa).not.toBe("responder");
    for (const s of r.sugestoes) expect(s.id).not.toBe("vendas_total");
  });

  it("até 3 sugestões, sem o cumprimento", () => {
    const r = reconhecer("caixa");
    expect(r.sugestoes.length).toBeLessThanOrEqual(3);
    expect(r.sugestoes.map((s) => s.id)).not.toContain("cumprimento");
  });

  it("uma palavra que ninguém explica basta para não responder direto", () => {
    expect(0.8).toBeLessThan(LIMIAR_RESPONDER);
    expect(reconhecer("quanto vendi hoje pro pessoal").faixa).toBe("sugerir");
  });

  it("texto vazio não reconhece nada", () => {
    expect(reconhecer("   ").faixa).toBe("vazia");
  });
});

describe("correção (d): continuação curta reaplica a última pergunta respondida", () => {
  const ultima = { id: "vendas_total", chavePeriodo: "hoje" };

  it("'e ontem?' reaplica com o período novo", () => {
    expect(lerContinuacao("e ontem?", ultima, { hoje: HOJE })).toMatchObject({ id: "vendas_total", chavePeriodo: "ontem", rotulo: "Quanto vendi ontem (19/12)?" });
    expect(lerContinuacao("E o mês?", ultima, { hoje: HOJE })).toMatchObject({ chavePeriodo: "mes" });
    expect(lerContinuacao("e essa semana", { id: "ticket_medio", chavePeriodo: "hoje" }, { hoje: HOJE })).toMatchObject({ id: "ticket_medio", chavePeriodo: "semana" });
  });

  it("'e de coca?' troca o produto quando a última pergunta é de produto", () => {
    const catalogo = [{ ...CATALOGO.find((c) => c.id === "vendas_total"), id: "vendas_de_produto", produto: "exige", rotulo: "Quanto vendi de {produto} {periodo}?" }];
    const c = lerContinuacao("e de açaí?", { id: "vendas_de_produto", chavePeriodo: "hoje", produto: { id: 1, nome: "X-Bacon" } }, { hoje: HOJE, produtos: PRODUTOS, catalogo });
    expect(c).toMatchObject({ id: "vendas_de_produto", chavePeriodo: "hoje", produto: { id: 22 } });
  });

  it("sem pergunta anterior, com pergunta que não usa período ou com frase longa, não é continuação", () => {
    expect(lerContinuacao("e ontem?", null, { hoje: HOJE })).toBeNull();
    expect(lerContinuacao("e ontem?", { id: "caixa_status", chavePeriodo: null }, { hoje: HOJE })).toBeNull();
    expect(lerContinuacao("e de coca?", ultima, { hoje: HOJE, produtos: PRODUTOS })).toBeNull();
    expect(lerContinuacao("e ontem quanto saiu de pix no delivery", ultima, { hoje: HOJE })).toBeNull();
    expect(lerContinuacao("quanto vendi ontem", ultima, { hoje: HOJE })).toBeNull();
  });

  it("período que a pergunta não tem não é reaplicado", () => {
    expect(lerContinuacao("e semana passada?", ultima, { hoje: HOJE })).toBeNull();
    expect(lerContinuacao("e ontem?", { id: "melhor_dia", chavePeriodo: null }, { hoje: HOJE })).toBeNull();
  });
});
