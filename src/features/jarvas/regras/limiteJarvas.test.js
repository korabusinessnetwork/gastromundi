import { describe, it, expect } from "vitest";
import { decidirCotaJarvas, devolucaoDaPergunta, modeloDoJarvas, MODELO_JARVAS_PADRAO } from "../../../../supabase/functions/_shared/limiteJarvas.ts";

describe("decidirCotaJarvas", () => {
  it("dentro do limite, a pergunta segue", () => {
    expect(decidirCotaJarvas({ permitido: true, usadas: 3, limite: 30 }, null)).toEqual({ segue: true });
  });

  it("no limite, recusa dizendo quantas o plano inclui e quando libera", () => {
    const r = decidirCotaJarvas({ permitido: false, motivo: "limite", limite: 30 }, null);
    expect(r).toMatchObject({ segue: false, status: 429 });
    expect(r.mensagem).toBe("O estabelecimento já fez as 30 perguntas de hoje que o plano inclui. Amanhã libera de novo.");
  });

  it("plano sem perguntas e chamada sem estabelecimento têm mensagem própria", () => {
    expect(decidirCotaJarvas({ permitido: false, motivo: "limite", limite: 0 }, null).mensagem).toMatch(/não inclui/);
    expect(decidirCotaJarvas({ permitido: false, motivo: "sem_estabelecimento", limite: 0 }, null).status).toBe(403);
  });

  it("migration ainda não aplicada: segue como antes do limite", () => {
    expect(decidirCotaJarvas(null, { code: "PGRST202" })).toEqual({ segue: true });
    expect(decidirCotaJarvas(null, { code: "42883" })).toEqual({ segue: true });
  });

  it("outro erro recusa, para não gastar com a IA sem saber o uso", () => {
    expect(decidirCotaJarvas(null, { code: "57014", message: "timeout" })).toMatchObject({ segue: false, status: 503 });
  });
});

// S-14 e I-11: o assistente usa um modelo da família liberada.
describe("contexto e modelo do Jarvas", () => {
  // Rodada 221: o estoque crítico vem do banco já com o nome, ordenado e com
  // o total (jarvas_retrato_do_negocio); estoqueParaJarvas saiu. Os testes
  // estão em "contexto enxuto da pergunta paga", mais abaixo.
  it("modelo: só da família Haiku; o resto volta ao padrão", () => {
    expect(modeloDoJarvas(undefined)).toBe(MODELO_JARVAS_PADRAO);
    expect(modeloDoJarvas("claude-opus-5-5")).toBe(MODELO_JARVAS_PADRAO);
  });

  // Rodada 216: o padrão é o Haiku 5.5, sem data no id. O JARVAS_MODEL ainda
  // escolhe outro Haiku, mas só a partir do 5.5: o pedido manda `effort` e o
  // lembrete como mensagem de sistema, e o Haiku 4.5 recusa os dois com 400.
  it("padrão Haiku 5.5; JARVAS_MODEL aceita Haiku 5.5 ou mais novo", () => {
    expect(MODELO_JARVAS_PADRAO).toBe("claude-haiku-5-5");
    expect(modeloDoJarvas("claude-haiku-5-5")).toBe("claude-haiku-5-5");
    expect(modeloDoJarvas(" claude-haiku-6 ")).toBe("claude-haiku-6");
    expect(modeloDoJarvas("claude-haiku-6-1")).toBe("claude-haiku-6-1");
  });

  it("Haiku anterior ao 5.5 ou id estranho volta ao padrão", () => {
    for (const m of ["claude-haiku-4-5-20251001", "claude-haiku-4-5", "claude-haiku-5", "claude-haiku-5-1", "claude-haiku-", "claude-haiku-5-5; rm", "claude-3-5-haiku-20241022"]) {
      expect(modeloDoJarvas(m)).toBe(MODELO_JARVAS_PADRAO);
    }
  });
});

describe("devolucaoDaPergunta", () => {
  it("pergunta contada devolve estabelecimento e dia para estornar", () => {
    const t = "70a98f27-fd2d-4b0b-b6ab-b8d848e511be";
    expect(devolucaoDaPergunta({ permitido: true, usadas: 3, limite: 30, tenant_id: t, dia: "2026-12-13" }))
      .toEqual({ p_tenant: t, p_dia: "2026-12-13" });
  });
  it("sem contagem (recusa, banco antigo sem a função) não estorna nada", () => {
    expect(devolucaoDaPergunta({ permitido: false, motivo: "limite", limite: 30 })).toBeNull();
    expect(devolucaoDaPergunta({ permitido: true, usadas: 1, limite: 30 })).toBeNull();
    expect(devolucaoDaPergunta(null)).toBeNull();
  });
});

// ── Rodada 221: números certos e pergunta paga enxuta ──────────────────
// O retrato do negócio vem do banco (jarvas_retrato_do_negocio, migration
// 20270221), já no fuso do estabelecimento e sem venda cancelada. Daqui para
// baixo é o que a função de borda faz com ele: o contexto enxuto da pergunta
// paga, o que resta no dia e a contagem de uso sem o texto da pergunta.
import {
  aplicarTetoDoBloco,
  avisoDeLeitura,
  cortarTexto,
  dataHoraLocal,
  fechamentosParaJarvas,
  LIMITES_DO_CONTEXTO,
  lerRetrato,
  montarContextoJarvas,
  nomeDoMetodo,
  parametrosDaContagem,
  perguntasRestantes,
  resumoDosAlertas,
  SEM_LEITURA,
} from "../../../../supabase/functions/_shared/limiteJarvas.ts";

const T = "70a98f27-fd2d-4b0b-b6ab-b8d848e511be";

function periodo(extra = {}) {
  return {
    inicio: "2026-12-19T03:00:00+00:00",
    fim: "2026-12-20T02:04:00+00:00",
    faturamento: 150,
    numero_vendas: 2,
    ticket_medio: 75,
    por_metodo: [{ metodo: "pix", total: 100 }, { metodo: "custom_crédito_cielo_1783529650712", total: 50 }],
    por_origem: [{ origem: "pdv", quantidade: 1, total: 50 }, { origem: "delivery", quantidade: 1, total: 100 }],
    por_hora: [{ hora: 10, quantidade: 1, total: 50 }, { hora: 22, quantidade: 1, total: 100 }],
    descontos: { quantidade: 1, total: 5 },
    itens_cancelados: { quantidade: 2, valor: 16 },
    vendas_canceladas: { quantidade: 1, total: 999 },
    top_produtos: [{ produto_id: 1, nome: "Café expresso", unidades: 3, receita: 15 }],
    ...extra,
  };
}
const comparacao = (faturamento, numero_vendas) => ({ inicio: "x", fim: "y", faturamento, numero_vendas, ticket_medio: 0 });

function retrato(extra = {}) {
  return {
    versao: 1,
    fuso: "America/Sao_Paulo",
    agora: "2026-12-20T02:04:00+00:00",
    agora_local: "2026-12-19T23:04:00",
    hoje: "2026-12-19",
    ontem: "2026-12-18",
    dia_da_semana: 6,
    periodos: {
      hoje: periodo(),
      hoje_comparacao: comparacao(120, 3),
      ontem: periodo({ faturamento: 70, numero_vendas: 1, ticket_medio: 70 }),
      ontem_comparacao: comparacao(60, 1),
      semana: periodo({ faturamento: 900, numero_vendas: 12 }),
      semana_comparacao: comparacao(800, 10),
      mes: periodo({ faturamento: 18450.9, numero_vendas: 612 }),
      mes_comparacao: comparacao(15000, 500),
      ultimos_30_dias: periodo({ faturamento: 20000, numero_vendas: 700 }),
    },
    por_dia_do_mes: [{ dia: "2026-12-18", total: 70, quantidade: 1 }, { dia: "2026-12-19", total: 150, quantidade: 2 }],
    caixa: {
      aberto: true, aberto_desde: "2026-12-19T11:00:00+00:00", contado_desde: "2026-12-19T11:00:00+00:00",
      fundo: 100, vendas_em_dinheiro: 50, reforcos: 20, retiradas: 30, esperado_na_gaveta: 140,
      vendas_desde_a_abertura: { quantidade: 2, total: 150 },
    },
    contas: {
      a_pagar: { vencidas: { quantidade: 1, total: 300 }, vencem_em_7_dias: { quantidade: 1, total: 80 } },
      a_receber: { vencidas: { quantidade: 0, total: 0 }, vencem_em_7_dias: { quantidade: 0, total: 0 } },
      lista: [
        { tipo: "despesa", categoria: "Fornecedor", descricao: "Conta de luz", valor: 300, vencimento: "2026-12-15", vencida: true },
        { tipo: "despesa", categoria: "Aluguel", descricao: null, valor: 80, vencimento: "2026-12-22", vencida: false },
      ],
    },
    estoque_critico: {
      total: 2,
      itens: [
        { produto_id: 9, nome: "Leite integral", quantidade: 0, minimo: 10 },
        { produto_id: 8, nome: "Pão", quantidade: 3, minimo: 10 },
      ],
    },
    // As permissões de tela de quem pergunta (ajuste da revisão de segurança, A-1).
    permissoes: { relatorio: true, financeiro: true, estoque: true, pdv: true },
    ...extra,
  };
}

function contexto(extra = {}) {
  return montarContextoJarvas({
    estabelecimento: "Lanchonete Exemplo",
    pessoa: { nome: "Ana", cargo: "gerente" },
    agora: new Date("2026-12-20T02:04:00Z"),
    retrato: { estado: "ok", retrato: retrato() },
    fechamentos: { linhas: [], erro: null },
    alertas: { linhas: [], total: 0, erro: null },
    ...extra,
  });
}

describe("rodada 221: data e hora no fuso do estabelecimento", () => {
  it("às 23h04 de sábado em Brasília ainda é sábado, mesmo com o relógio do servidor no dia seguinte (A-2)", () => {
    const d = dataHoraLocal(new Date("2026-12-20T02:04:00Z"), "America/Sao_Paulo");
    expect(d).toEqual({ legivel: "sábado, 19/12/2026, 23:04", hoje: "19/12/2026", ontem: "18/12/2026", fuso: "America/Sao_Paulo" });
  });

  it("o fuso é o do estabelecimento: em Manaus a mesma hora é 22h04", () => {
    expect(dataHoraLocal(new Date("2026-12-20T02:04:00Z"), "America/Manaus").legivel).toBe("sábado, 19/12/2026, 22:04");
  });

  it("fuso inválido ou vazio cai no padrão do sistema, sem quebrar", () => {
    for (const f of ["Lua/Base", "", null, undefined]) {
      expect(dataHoraLocal(new Date("2026-12-20T02:04:00Z"), f).fuso).toBe("America/Sao_Paulo");
    }
  });

  it("ontem atravessa o mês e o ano", () => {
    expect(dataHoraLocal(new Date("2027-01-01T15:00:00Z"), "America/Sao_Paulo")).toMatchObject({ hoje: "01/01/2027", ontem: "31/12/2026" });
    expect(dataHoraLocal(new Date("2027-03-01T15:00:00Z"), "America/Sao_Paulo").ontem).toBe("28/02/2027");
  });
});

describe("rodada 221: leitura do retrato do negócio", () => {
  it("retrato lido: segue", () => {
    const r = retrato();
    expect(lerRetrato(r, null)).toEqual({ estado: "ok", retrato: r });
  });

  it("banco sem a migration (a função não existe): ausente, para a pergunta seguir dizendo que não conseguiu ler", () => {
    expect(lerRetrato(null, { code: "PGRST202", message: "x" })).toEqual({ estado: "ausente" });
    expect(lerRetrato(null, { code: "42883", message: "x" })).toEqual({ estado: "ausente" });
  });

  it("outra falha (tempo esgotado, mensalidade bloqueada) ou resposta sem o formato: falhou, nunca zero (A-3)", () => {
    expect(lerRetrato(null, { code: "57014", message: "canceling statement due to statement timeout" })).toEqual({ estado: "falhou", codigo: "57014" });
    expect(lerRetrato(null, { code: "42501", message: "bloqueado" })).toEqual({ estado: "falhou", codigo: "42501" });
    expect(lerRetrato({}, null)).toEqual({ estado: "falhou", codigo: null });
    expect(lerRetrato(null, null)).toEqual({ estado: "falhou", codigo: null });
    expect(lerRetrato("texto", null)).toEqual({ estado: "falhou", codigo: null });
  });

  it("código de erro estranho não vai adiante", () => {
    expect(lerRetrato(null, { code: "x; drop table", message: "y" })).toEqual({ estado: "falhou", codigo: null });
  });
});

describe("rodada 221: perguntas que restam no dia e contagem de uso", () => {
  it("restantes é o limite menos as usadas, nunca negativo (A-8, parte do servidor)", () => {
    expect(perguntasRestantes({ permitido: true, usadas: 3, limite: 10 })).toBe(7);
    expect(perguntasRestantes({ permitido: true, usadas: 10, limite: 10 })).toBe(0);
    expect(perguntasRestantes({ permitido: true, usadas: 12, limite: 10 })).toBe(0);
  });

  it("sem a contagem do banco (função antiga, sem limite) não inventa número", () => {
    expect(perguntasRestantes(null)).toBeNull();
    expect(perguntasRestantes({ permitido: false, motivo: "limite", limite: 10 })).toBeNull();
    expect(perguntasRestantes({ permitido: true })).toBeNull();
    expect(perguntasRestantes({ permitido: true, usadas: "3", limite: "x" })).toBeNull();
  });

  it("a contagem leva o estabelecimento e o dia do banco e os tokens da resposta, nunca o texto da pergunta", () => {
    const cota = { permitido: true, usadas: 3, limite: 10, tenant_id: T, dia: "2026-12-19" };
    const p = parametrosDaContagem(cota, { entrada: 1200, saida: 300, cache_lidos: 2600, cache_gravados: 0 });
    expect(p).toEqual({
      p_tenant: T, p_dia: "2026-12-19", p_canal: "ia",
      p_tokens_entrada: 1200, p_tokens_saida: 300, p_tokens_cache_lidos: 2600, p_tokens_cache_gravados: 0,
    });
    expect(Object.keys(p)).not.toContain("p_pergunta");
  });

  it("sem estabelecimento e dia do banco, ou sem a resposta da IA, não grava", () => {
    const uso = { entrada: 1, saida: 1, cache_lidos: 0, cache_gravados: 0 };
    expect(parametrosDaContagem({ permitido: true, usadas: 1, limite: 10 }, uso)).toBeNull();
    expect(parametrosDaContagem(null, uso)).toBeNull();
    expect(parametrosDaContagem({ permitido: true, tenant_id: T, dia: "2026-12-19" }, null)).toBeNull();
  });
});

describe("rodada 221: textos cortados no servidor", () => {
  it("corta no tamanho, junta espaços e marca o corte", () => {
    expect(cortarTexto("  Pão   de\nqueijo ", 60)).toBe("Pão de queijo");
    const longo = "X".repeat(500);
    expect(cortarTexto(longo, 60)).toHaveLength(60);
    expect(cortarTexto(longo, 60).endsWith("…")).toBe(true);
    expect(cortarTexto(null, 60)).toBe("");
    expect(cortarTexto({ a: 1 }, 60)).toBe("");
  });

  it("não corta um emoji pela metade", () => {
    const t = cortarTexto("a".repeat(58) + "\u{1F600}\u{1F600}\u{1F600}", 60);
    expect(t).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });

  it("forma de pagamento personalizada vira nome legível, o mesmo da tela", () => {
    expect(nomeDoMetodo("pix")).toBe("Pix");
    expect(nomeDoMetodo("custom_crédito_cielo_1783529650712")).toBe("Crédito Cielo");
    expect(nomeDoMetodo("x".repeat(200))).toHaveLength(LIMITES_DO_CONTEXTO.nome);
  });

  it("tira caractere de controle, que o JSON escaparia em 6 caracteres cada (ajuste 1)", () => {
    expect(cortarTexto("Pão\u0000\u0001 de\u007f queijo\u001b", 60)).toBe("Pão de queijo");
    expect(cortarTexto("\u0001".repeat(500) + "Leite", 60)).toBe("Leite");
    expect(cortarTexto("a\uD800b", 60)).toBe("ab");
  });
});

describe("rodada 221: alertas resumidos (A-9)", () => {
  it("contagem por gravidade e só o título dos 5 mais graves, do mais grave ao menos", () => {
    const linhas = [
      { severidade: "info", titulo: "Info 1" },
      { severidade: "warning", titulo: "Atenção 1" },
      { severidade: "danger", titulo: "Grave 1" },
      { severidade: "info", titulo: "Info 2" },
      { severidade: "danger", titulo: "Grave 2" },
      { severidade: "warning", titulo: "Atenção 2" },
      { severidade: "warning", titulo: "Atenção 3" },
    ];
    expect(resumoDosAlertas(linhas, 7)).toEqual({
      total: 7,
      por_gravidade: { alta: 2, media: 3, baixa: 2 },
      mais_graves: ["Grave 1", "Grave 2", "Atenção 1", "Atenção 2", "Atenção 3"],
    });
  });

  it("título longo é cortado e a descrição nunca vai", () => {
    const r = resumoDosAlertas([{ severidade: "danger", titulo: "T".repeat(400), descricao: "D".repeat(400) }], 1);
    expect(r.mais_graves[0]).toHaveLength(LIMITES_DO_CONTEXTO.titulo);
    expect(JSON.stringify(r)).not.toContain("DDDD");
  });

  it("quando a leitura traz menos linhas que o total, diz que a contagem é dos mais recentes", () => {
    const linhas = Array.from({ length: 3 }, () => ({ severidade: "info", titulo: "x" }));
    expect(resumoDosAlertas(linhas, 400)).toMatchObject({ total: 400, gravidade_contada_nos_mais_recentes: 3 });
  });
});

describe("rodada 221: fechamentos sem o nome de quem fechou", () => {
  const linhas = [
    { created_at: "2026-12-20T02:10:00Z", total_vendas: 702.1, total_esperado: 802.1, total_conferido: 800, diferenca: -2.1,
      conferido_por_metodo: { dinheiro: 150, pix: 650, "custom_vale_refeicao_123": 0 }, usuario_nome: "Ana Gerente", data: { user: "Ana Gerente" } },
    { created_at: "2026-12-18T23:00:00Z", total_vendas: 640.5, total_esperado: 740.5, total_conferido: 740.5, diferenca: 0, conferido_por_metodo: null },
  ];

  it("dia e hora local, vendas, esperado, conferido e diferença, e as formas de pagamento só do último", () => {
    expect(fechamentosParaJarvas(linhas, "America/Sao_Paulo")).toEqual({
      colunas: ["quando", "vendas", "esperado", "conferido", "diferenca"],
      linhas: [
        ["19/12/2026 23:10", 702.1, 802.1, 800, -2.1],
        ["18/12/2026 20:00", 640.5, 740.5, 740.5, 0],
      ],
      ultimo_conferido_por_forma_de_pagamento: { Dinheiro: 150, Pix: 650, "Vale Refeicao": 0 },
    });
  });

  it("nome e cargo de quem fechou nunca vão para a IA (dado pessoal de terceiro)", () => {
    expect(JSON.stringify(fechamentosParaJarvas(linhas, "America/Sao_Paulo"))).not.toContain("Ana");
  });

  it("valor que não é número vai vazio, e no máximo 5 fechamentos", () => {
    const ruins = Array.from({ length: 8 }, () => ({ created_at: "2026-12-18T23:00:00Z", total_vendas: "abc", total_esperado: null, total_conferido: NaN, diferenca: Infinity }));
    const r = fechamentosParaJarvas(ruins, "America/Sao_Paulo");
    expect(r.linhas).toHaveLength(5);
    expect(r.linhas[0]).toEqual(["18/12/2026 20:00", null, null, null, null]);
  });
});

describe("rodada 221: contexto enxuto da pergunta paga", () => {
  it("leva data e hora local legíveis, com hoje e ontem prontos (A-2)", () => {
    const c = contexto();
    expect(c.agora).toBe("sábado, 19/12/2026, 23:04, no horário do estabelecimento");
    expect(c.hoje).toBe("19/12/2026");
    expect(c.ontem).toBe("18/12/2026");
    expect(c).not.toHaveProperty("data_atual");
  });

  it("hoje, ontem, a semana e o mês com a comparação do Painel, e os últimos 30 dias (A-6)", () => {
    const v = contexto().vendas;
    expect(v.hoje).toMatchObject({ faturamento: 150, vendas: 2, ticket_medio: 75, mesmo_horario_da_semana_passada: { faturamento: 120, vendas: 3 } });
    expect(v.ontem).toMatchObject({ faturamento: 70, vendas: 1, mesmo_dia_da_semana_anterior: { faturamento: 60, vendas: 1 } });
    expect(v.esta_semana).toMatchObject({ faturamento: 900, vendas: 12, semana_passada_ate_o_mesmo_ponto: { faturamento: 800, vendas: 10 } });
    expect(v.este_mes).toMatchObject({ faturamento: 18450.9, vendas: 612, mes_passado_ate_o_mesmo_dia: { faturamento: 15000, vendas: 500 } });
    expect(v.ultimos_30_dias).toMatchObject({ faturamento: 20000, vendas: 700 });
    expect(v.observacao).toMatch(/sem as vendas canceladas/);
  });

  it("por forma de pagamento, por origem e por hora, com nomes legíveis", () => {
    const h = contexto().vendas.hoje;
    expect(h.por_forma_de_pagamento).toEqual({ Pix: 100, "Crédito Cielo": 50 });
    expect(h.por_origem).toEqual({ salao: { vendas: 1, faturamento: 50 }, delivery: { vendas: 1, faturamento: 100 } });
    expect(h.por_hora).toEqual({ "10h": 50, "22h": 100 });
    expect(h.descontos).toEqual({ vendas: 1, total: 5 });
    expect(h.cancelamentos).toEqual({ vendas_canceladas: { quantidade: 1, total: 999 }, itens_cancelados: { quantidade: 2, valor: 16 } });
  });

  it("o mês leva o dia a dia, para o melhor dia e a média", () => {
    expect(contexto().vendas.este_mes.por_dia).toEqual({ "18/12": 70, "19/12": 150 });
  });

  it("mais vendidos em lista, sem chaves repetidas", () => {
    expect(contexto().vendas.ultimos_30_dias.mais_vendidos).toEqual({
      colunas: ["produto", "unidades", "receita"],
      linhas: [["Café expresso", 3, 15]],
    });
  });

  it("o caixa aberto com fundo, entradas, saídas e o esperado na gaveta", () => {
    expect(contexto().caixa).toEqual({
      aberto: true, aberto_desde: "19/12/2026 08:00", fundo: 100, vendas_em_dinheiro: 50, reforcos: 20, retiradas: 30,
      esperado_na_gaveta: 140, vendas_desde_a_abertura: { quantidade: 2, total: 150 },
    });
    expect(contexto({ retrato: { estado: "ok", retrato: retrato({ caixa: { aberto: false } }) } }).caixa).toEqual({ aberto: false });
  });

  it("contas vencidas e da semana, com a lista e o total", () => {
    const c = contexto().contas;
    expect(c.a_pagar).toEqual({ vencidas: { quantidade: 1, total: 300 }, vencem_em_7_dias: { quantidade: 1, total: 80 } });
    expect(c.lista).toEqual({
      colunas: ["vencimento", "tipo", "descricao", "valor", "situacao"],
      linhas: [["15/12/2026", "a pagar", "Conta de luz", 300, "vencida"], ["22/12/2026", "a pagar", "Aluguel", 80, "vence esta semana"]],
      total: 2,
    });
  });

  it("estoque crítico já com o nome, com o total quando a lista é cortada (A-4)", () => {
    const itens = Array.from({ length: 30 }, (_, i) => ({ produto_id: i, nome: `Item ${i}`, quantidade: 0, minimo: 10 }));
    const c = contexto({ retrato: { estado: "ok", retrato: retrato({ estoque_critico: { total: 273, itens } }) } });
    expect(c.estoque_critico.total).toBe(273);
    expect(c.estoque_critico.mostrando).toBe(30);
    expect(c.estoque_critico.colunas).toEqual(["produto", "quantidade", "minimo"]);
    expect(c.estoque_critico.linhas[0]).toEqual(["Item 0", 0, 10]);
    expect(c.estoque_critico.observacao).toMatch(/30 mais críticos de 273/);
  });

  it("sem corte, a lista do estoque não diz que foi cortada", () => {
    const c = contexto().estoque_critico;
    expect(c).toEqual({ total: 2, colunas: ["produto", "quantidade", "minimo"], linhas: [["Leite integral", 0, 10], ["Pão", 3, 10]] });
  });

  it("nome de produto longo chega cortado (o banco não limita o tamanho)", () => {
    const nome = "Y".repeat(5000);
    const c = contexto({ retrato: { estado: "ok", retrato: retrato({ estoque_critico: { total: 1, itens: [{ produto_id: 1, nome, quantidade: 0, minimo: 1 }] } }) } });
    expect(c.estoque_critico.linhas[0][0]).toHaveLength(LIMITES_DO_CONTEXTO.nome);
  });

  it("leitura que falhou vai como falha, nunca como zero (A-3)", () => {
    const c = contexto({
      fechamentos: { linhas: null, erro: { code: "57014" } },
      alertas: { linhas: null, total: null, erro: { code: "57014" } },
    });
    expect(c.ultimos_fechamentos).toBe(SEM_LEITURA);
    expect(c.alertas_abertos).toBe(SEM_LEITURA);
    expect(SEM_LEITURA).toBe("não foi possível ler agora");
  });

  it("banco sem o retrato: vendas, caixa, contas, estoque e fechamentos vão como não lidos, e o resto segue", () => {
    const c = contexto({
      retrato: { estado: "ausente" },
      fechamentos: { linhas: [{ created_at: "2026-12-18T23:00:00Z", total_vendas: 1 }], erro: null },
      alertas: { linhas: [{ severidade: "danger", titulo: "Leite acabando" }], total: 1, erro: null },
    });
    // Os fechamentos também: sem o retrato, a permissão Relatórios não pôde ser
    // conferida (ajuste da revisão de segurança, A-1).
    for (const k of ["vendas", "caixa", "contas", "estoque_critico", "ultimos_fechamentos"]) expect(c[k], k).toBe(SEM_LEITURA);
    expect(c.alertas_abertos.mais_graves).toEqual(["Leite acabando"]);
    expect(c.hoje).toBe("19/12/2026");
  });

  it("contas fora do formato no retrato não viram zero", () => {
    const c = contexto({ retrato: { estado: "ok", retrato: retrato({ contas: null }) } });
    expect(c.contas).toBe(SEM_LEITURA);
  });

  it("o bloco não leva o nome de quem fechou o caixa nem a descrição dos alertas", () => {
    const c = contexto({
      fechamentos: { linhas: [{ created_at: "2026-12-18T23:00:00Z", total_vendas: 1, total_esperado: 1, total_conferido: 1, diferenca: 0, usuario_nome: "Fulano" }], erro: null },
      alertas: { linhas: [{ severidade: "info", titulo: "Aviso", descricao: "descrição longa do alerta" }], total: 1, erro: null },
    });
    const texto = JSON.stringify(c);
    expect(texto).not.toContain("Fulano");
    expect(texto).not.toContain("descrição longa");
  });
});

describe("rodada 221: teto do bloco de dados", () => {
  function noTeto() {
    const nome = (i) => `${"Produto com nome bem comprido".padEnd(60, "x").slice(0, 55)} ${i}`;
    const top = Array.from({ length: 15 }, (_, i) => ({ produto_id: i, nome: nome(i), unidades: 999, receita: 99999.99 }));
    const horas = Array.from({ length: 24 }, (_, h) => ({ hora: h, quantidade: 99, total: 9999.99 }));
    const metodos = formasDistintasNoMaximo();
    const p = periodo({ top_produtos: top, por_hora: horas, por_metodo: metodos });
    const dias = Array.from({ length: 31 }, (_, i) => ({ dia: `2026-12-${String(i + 1).padStart(2, "0")}`, total: 99999.99, quantidade: 999 }));
    const itens = Array.from({ length: 30 }, (_, i) => ({ produto_id: i, nome: nome(i), quantidade: 0, minimo: 10 }));
    const lista = Array.from({ length: 10 }, () => ({ tipo: "despesa", categoria: "C".repeat(60), descricao: "D".repeat(80), valor: 99999.99, vencimento: "2026-12-15", vencida: true }));
    return retrato({
      periodos: { hoje: p, hoje_comparacao: comparacao(1, 1), ontem: p, ontem_comparacao: comparacao(1, 1), semana: p, semana_comparacao: comparacao(1, 1), mes: p, mes_comparacao: comparacao(1, 1), ultimos_30_dias: p },
      por_dia_do_mes: dias,
      estoque_critico: { total: 273, itens },
      contas: { a_pagar: { vencidas: { quantidade: 10, total: 1 }, vencem_em_7_dias: { quantidade: 1, total: 1 } }, a_receber: { vencidas: { quantidade: 0, total: 0 }, vencem_em_7_dias: { quantidade: 0, total: 0 } }, lista },
    });
  }

  it("com tudo no máximo, o bloco fica dentro do teto e diz o que foi resumido", () => {
    const c = contexto({
      estabelecimento: "E".repeat(500),
      retrato: { estado: "ok", retrato: noTeto() },
      alertas: { linhas: Array.from({ length: 300 }, (_, i) => ({ severidade: "danger", titulo: "A".repeat(300) + i })), total: 300, erro: null },
    });
    const limitado = aplicarTetoDoBloco(c);
    expect(JSON.stringify(limitado).length).toBeLessThanOrEqual(LIMITES_DO_CONTEXTO.tetoDoBloco);
    expect(Array.isArray(limitado.resumido_por_tamanho)).toBe(true);
    expect(limitado.resumido_por_tamanho.length).toBeGreaterThan(0);
    // O essencial fica: hoje, o caixa e os totais.
    expect(limitado.vendas.hoje.faturamento).toBe(150);
    expect(limitado.caixa.esperado_na_gaveta).toBe(140);
    expect(limitado.estoque_critico.total).toBe(273);
  });

  it("com os dados do estabelecimento no máximo, sai antes o detalhe de ontem e da semana; as contas e o estoque encolhem depois, sempre com o total", () => {
    // Nome do estabelecimento e alertas normais; vendas, contas e estoque no
    // máximo que o banco devolve (as 30 linhas do estoque crítico, as 10 contas,
    // 10 formas de pagamento de nome distinto em 60 letras). Ajuste da revisão
    // de segurança: com as 10 formas virando um nome só, este teste dizia que
    // as contas e o estoque chegavam inteiros; com 10 nomes distintos, não chegam.
    const limitado = aplicarTetoDoBloco(contexto({ retrato: { estado: "ok", retrato: noTeto() } }));
    expect(JSON.stringify(limitado).length).toBeLessThanOrEqual(LIMITES_DO_CONTEXTO.tetoDoBloco);
    expect(Object.keys(limitado.vendas.hoje.por_forma_de_pagamento)).toHaveLength(10);
    expect(limitado.resumido_por_tamanho.slice(0, 4)).toEqual([
      "por hora do mês",
      "mais vendidos de hoje e de ontem",
      "formas de pagamento e origem de ontem e da semana",
      "mais vendidos do mês e dos 30 dias, só os 5 primeiros",
    ]);
    // As contas e o estoque encolhem só depois, e dizem quantos são ao todo.
    expect(limitado.contas.lista).toMatchObject({ total: 11, mostrando: 5 });
    expect(limitado.contas.lista.linhas).toHaveLength(5);
    expect(limitado.estoque_critico).toMatchObject({ total: 273, mostrando: 10 });
    expect(limitado.estoque_critico.observacao).toMatch(/Os 10 mais críticos de 273/);
    // O que fica sempre: hoje com as formas de pagamento, o caixa e o dia a dia do mês.
    expect(limitado.vendas.este_mes.por_dia).toBeDefined();
    expect(limitado.caixa.esperado_na_gaveta).toBe(140);
  });

  it("dentro do teto, o bloco passa sem mudança", () => {
    const c = contexto();
    expect(aplicarTetoDoBloco(c)).toEqual(c);
  });

  it("nome do estabelecimento e da pessoa também vêm cortados", () => {
    const c = contexto({ estabelecimento: "E".repeat(500), pessoa: { nome: "N".repeat(500), cargo: "gerente" } });
    expect(c.estabelecimento).toHaveLength(LIMITES_DO_CONTEXTO.nome);
    expect(c.pessoa.nome).toHaveLength(LIMITES_DO_CONTEXTO.nome);
  });
});

describe("rodada 221: aviso de leitura que falhou", () => {
  it("diz qual leitura e o código, e mais nada", () => {
    const e = avisoDeLeitura("retrato do negócio", { code: "57014", message: "canceling statement; tenant 70a98f27" });
    expect(e.name).toBe("ErroDeLeituraDoJarvas");
    expect(e.message).toBe("A leitura retrato do negócio falhou: código 57014");
    expect(e.message).not.toContain("70a98f27");
  });

  it("código estranho sai do aviso", () => {
    expect(avisoDeLeitura("alertas", { code: "<script>" }).message).toBe("A leitura alertas falhou: código desconhecido");
  });
});

// ── Ajuste 1 da revisão da rodada 221 ──────────────────────────────────
// Formas de pagamento: o nome é o mesmo da tela (o que o estabelecimento deu,
// vindo do retrato, ou o derivado do id como o Relatório faz), e duas formas
// com o mesmo nome somam, em vez de a segunda apagar a primeira. E o teto do
// bloco vale também no pior caso de texto (aspas, emoji, caractere de controle).
import { rotuloMetodo } from "../../../utils/pagamentos.js";

function hojeCom(porMetodo, extraPeriodo = {}, extraRetrato = {}) {
  const r = retrato(extraRetrato);
  r.periodos.hoje = periodo({ por_metodo: porMetodo, ...extraPeriodo });
  return contexto({ retrato: { estado: "ok", retrato: r } }).vendas.hoje;
}

describe("ajuste 1 da rodada 221: formas de pagamento com o nome da tela, somadas quando o nome repete", () => {
  it("forma personalizada com o nome de uma do sistema soma com ela, nunca apaga a outra", () => {
    expect(hojeCom([{ metodo: "pix", total: 100 }, { metodo: "custom_pix_1783529650712", total: 40 }]).por_forma_de_pagamento)
      .toEqual({ Pix: 140 });
  });

  it("forma apagada e criada de novo com o mesmo nome (as vendas antigas guardam o id antigo) soma as duas", () => {
    expect(hojeCom([
      { metodo: "custom_crédito_cielo_1790000000000", total: 70 },
      { metodo: "custom_crédito_cielo_1700000000000", total: 50 },
      { metodo: "dinheiro", total: 10 },
    ]).por_forma_de_pagamento).toEqual({ "Crédito Cielo": 120, Dinheiro: 10 });
  });

  it("nos fechamentos também: o conferido de duas formas com o mesmo nome soma", () => {
    const f = fechamentosParaJarvas([{
      created_at: "2026-12-18T23:00:00Z",
      conferido_por_metodo: { "custom_crédito_cielo_1700000000000": 50, "custom_crédito_cielo_1790000000000": 70.25, dinheiro: 10 },
    }], "America/Sao_Paulo");
    expect(f.ultimo_conferido_por_forma_de_pagamento).toEqual({ "Crédito Cielo": 120.25, Dinheiro: 10 });
  });

  it("nos fechamentos, valor que não é número não apaga o que é, e sozinho vai vazio", () => {
    const f = fechamentosParaJarvas([{
      created_at: "2026-12-18T23:00:00Z",
      conferido_por_metodo: { custom_vale_1: "abc", custom_vale_2: 5, custom_ticket_3: null },
    }], "America/Sao_Paulo");
    expect(f.ultimo_conferido_por_forma_de_pagamento).toEqual({ Vale: 5, Ticket: null });
  });

  it("forma renomeada aparece com o nome que o estabelecimento deu (o renomear mantém o id), em vendas e fechamentos", () => {
    const r = retrato({ rotulos_de_pagamento: { custom_crédito_cielo_1783529650712: "Maquininha Azul" } });
    const c = contexto({
      retrato: { estado: "ok", retrato: r },
      fechamentos: { linhas: [{ created_at: "2026-12-18T23:00:00Z", conferido_por_metodo: { custom_crédito_cielo_1783529650712: 30, pix: 5 } }], erro: null },
    });
    expect(c.vendas.hoje.por_forma_de_pagamento).toEqual({ Pix: 100, "Maquininha Azul": 50 });
    expect(c.ultimos_fechamentos.ultimo_conferido_por_forma_de_pagamento).toEqual({ "Maquininha Azul": 30, Pix: 5 });
  });

  it("o nome é o mesmo que a tela mostra (rotuloMetodo do Relatório e do PDV)", () => {
    const ids = ["pix", "dinheiro", "credito", "debito", "cartao", "fiado", "voucher", "vale", "ifood",
      "custom_crédito_cielo_1783529650712", "custom_vale_refeicao_123", "custom_pix_1783529650712", "custom__123", "custom_sem_data"];
    const rotulos = { custom_crédito_cielo_1783529650712: "Maquininha Azul", pix: "Pix da casa" };
    for (const id of ids) {
      expect(nomeDoMetodo(id), id).toBe(rotuloMetodo(id));
      expect(nomeDoMetodo(id, rotulos), id).toBe(rotuloMetodo(id, rotulos));
    }
  });

  it("o nome dado pelo estabelecimento chega cortado e limpo; rótulo que não é texto é ignorado", () => {
    expect(nomeDoMetodo("custom_vale_1", { custom_vale_1: "\u0001" + "V".repeat(100) })).toHaveLength(LIMITES_DO_CONTEXTO.nome);
    expect(nomeDoMetodo("custom_vale_1", { custom_vale_1: { a: 1 } })).toBe("Vale");
    expect(nomeDoMetodo("custom_vale_1", "lixo")).toBe("Vale");
  });

  it("uma forma com nome de propriedade do JavaScript não some nem pega nome de outra", () => {
    expect(JSON.stringify(hojeCom([{ metodo: "__proto__", total: 5 }, { metodo: "constructor", total: 3 }]).por_forma_de_pagamento))
      .toBe('{"__proto__":5,"constructor":3}');
  });

  it("mais formas na janela do que na lista: diz quantas ficaram de fora", () => {
    const dez = Array.from({ length: 10 }, (_, i) => ({ metodo: `forma${i}`, total: 100 - i }));
    expect(hojeCom(dez, { formas_de_pagamento: 12 })).toMatchObject({ formas_de_pagamento_fora_da_lista: 2 });
    expect(hojeCom(dez.slice(0, 2), { formas_de_pagamento: 2 })).not.toHaveProperty("formas_de_pagamento_fora_da_lista");
    expect(hojeCom(dez.slice(0, 2))).not.toHaveProperty("formas_de_pagamento_fora_da_lista");
  });
});

describe("ajuste 1 da rodada 221: o teto do bloco vale também no pior caso de texto", () => {
  // Todo texto no tamanho máximo que o contexto aceita, feito de um caractere
  // só; toda lista no máximo que o banco devolve; todo número com a maior
  // escrita possível em JSON.
  const DINHEIRO = -1.2345678901234567e300;
  const CONTAGEM = 1.2345678901234567e300;
  function piorCaso(letra) {
    const t = (n) => letra.repeat(n);
    const top = Array.from({ length: 15 }, (_, i) => ({ produto_id: i, nome: t(60) + i, unidades: DINHEIRO, receita: DINHEIRO }));
    const horas = Array.from({ length: 24 }, (_, h) => ({ hora: h, quantidade: CONTAGEM, total: DINHEIRO }));
    const metodos = Array.from({ length: 10 }, (_, i) => ({ metodo: `custom_forma${i}_1783529650712`, total: DINHEIRO }));
    const origens = Array.from({ length: 5 }, (_, i) => ({ origem: t(20) + i, quantidade: CONTAGEM, total: DINHEIRO }));
    const p = {
      faturamento: DINHEIRO, numero_vendas: CONTAGEM, ticket_medio: DINHEIRO, formas_de_pagamento: CONTAGEM,
      por_metodo: metodos, por_origem: origens, por_hora: horas, top_produtos: top,
      descontos: { quantidade: CONTAGEM, total: DINHEIRO },
      itens_cancelados: { quantidade: DINHEIRO, valor: DINHEIRO },
      vendas_canceladas: { quantidade: CONTAGEM, total: DINHEIRO },
    };
    const cmp = { faturamento: DINHEIRO, numero_vendas: CONTAGEM };
    const r = {
      versao: 1, fuso: "America/Sao_Paulo", agora: "2026-12-20T02:04:00Z",
      periodos: { hoje: p, hoje_comparacao: cmp, ontem: p, ontem_comparacao: cmp, semana: p, semana_comparacao: cmp, mes: p, mes_comparacao: cmp, ultimos_30_dias: p },
      por_dia_do_mes: Array.from({ length: 31 }, (_, i) => ({ dia: `2026-12-${String(i + 1).padStart(2, "0")}`, total: DINHEIRO })),
      caixa: {
        aberto: true, aberto_desde: "2026-12-19T11:00:00Z", fundo: DINHEIRO, vendas_em_dinheiro: DINHEIRO, reforcos: DINHEIRO,
        retiradas: DINHEIRO, esperado_na_gaveta: DINHEIRO, vendas_desde_a_abertura: { quantidade: CONTAGEM, total: DINHEIRO },
      },
      contas: {
        a_pagar: { vencidas: { quantidade: CONTAGEM, total: DINHEIRO }, vencem_em_7_dias: { quantidade: CONTAGEM, total: DINHEIRO } },
        a_receber: { vencidas: { quantidade: CONTAGEM, total: DINHEIRO }, vencem_em_7_dias: { quantidade: CONTAGEM, total: DINHEIRO } },
        lista: Array.from({ length: 10 }, () => ({ tipo: "despesa", categoria: t(60), descricao: t(80), valor: DINHEIRO, vencimento: "2026-12-15", vencida: true })),
      },
      estoque_critico: { total: CONTAGEM, itens: Array.from({ length: 30 }, (_, i) => ({ produto_id: i, nome: t(60) + i, quantidade: DINHEIRO, minimo: DINHEIRO })) },
      rotulos_de_pagamento: Object.fromEntries(metodos.map((m, i) => [m.metodo, t(59) + i])),
      permissoes: { relatorio: true, financeiro: true, estoque: true, pdv: true },
    };
    const fechamentos = Array.from({ length: 5 }, () => ({
      created_at: "2026-12-18T23:00:00Z", total_vendas: DINHEIRO, total_esperado: DINHEIRO, total_conferido: DINHEIRO, diferenca: DINHEIRO,
      conferido_por_metodo: Object.fromEntries(metodos.map((m) => [m.metodo, DINHEIRO])),
    }));
    return montarContextoJarvas({
      estabelecimento: t(60),
      pessoa: { nome: t(60), cargo: t(20) },
      agora: new Date("2026-12-20T02:04:00Z"),
      retrato: { estado: "ok", retrato: r },
      fechamentos: { linhas: fechamentos, erro: null },
      alertas: { linhas: Array.from({ length: 300 }, (_, i) => ({ severidade: ["danger", "warning", "info", "outra"][i % 4], titulo: t(120) + i })), total: CONTAGEM, erro: null },
    });
  }

  for (const [nome, letra] of [["letras comuns", "x"], ["aspas", '"'], ["barra invertida", "\\"], ["emoji", "\u{1F600}"], ["caractere de controle", "\u0001"], ["controle e aspas", "\u0001\""]]) {
    it(`com todo texto no máximo em ${nome}, o bloco fica dentro do teto e guarda os totais`, () => {
      const limitado = aplicarTetoDoBloco(piorCaso(letra));
      expect(JSON.stringify(limitado).length).toBeLessThanOrEqual(LIMITES_DO_CONTEXTO.tetoDoBloco);
      expect(limitado.resumido_por_tamanho.length).toBeGreaterThan(0);
      expect(typeof limitado.vendas.hoje.faturamento).toBe("number");
      expect(typeof limitado.vendas.este_mes.faturamento).toBe("number");
      expect(typeof limitado.caixa.esperado_na_gaveta).toBe("number");
      expect(typeof limitado.estoque_critico.total).toBe("number");
      expect(typeof limitado.alertas_abertos.total).toBe("number");
      expect(limitado.contas.a_pagar.vencidas).toHaveProperty("total");
    });
  }

  it("o último recurso (só os totais) não entra quando cortar nomes e listas já basta", () => {
    const limitado = aplicarTetoDoBloco(piorCaso("x"));
    expect(limitado.resumido_por_tamanho).not.toContain("só os totais, sem as listas");
  });

  it("com os dados reais no máximo, nenhum dos dois passos novos entra", () => {
    // Ajuste da revisão de segurança, ponto 3: as 10 formas de pagamento com
    // nomes distintos (antes viravam um nome só e o teste ficava mais leve que
    // o máximo), 5 fechamentos com as 10 formas e 30 avisos abertos.
    const metodos = formasDistintasNoMaximo();
    const limitado = aplicarTetoDoBloco(contexto({
      retrato: { estado: "ok", retrato: noTetoDoAjuste() },
      fechamentos: {
        linhas: Array.from({ length: 5 }, () => ({
          created_at: "2026-12-18T23:00:00Z", total_vendas: 9999.99, total_esperado: 9999.99, total_conferido: 9999.99, diferenca: 0,
          conferido_por_metodo: Object.fromEntries(metodos.map((m) => [m.metodo, 999.99])),
        })),
        erro: null,
      },
      alertas: { linhas: Array.from({ length: 30 }, (_, i) => ({ severidade: "warning", titulo: `Estoque de ${"Produto com nome bem comprido".padEnd(55, "x")} ${i} abaixo do mínimo` })), total: 30, erro: null },
    }));
    expect(JSON.stringify(limitado).length).toBeLessThanOrEqual(LIMITES_DO_CONTEXTO.tetoDoBloco);
    expect(Object.keys(limitado.vendas.hoje.por_forma_de_pagamento)).toHaveLength(10);
    expect(Object.keys(limitado.ultimos_fechamentos.ultimo_conferido_por_forma_de_pagamento)).toHaveLength(10);
    expect(limitado.resumido_por_tamanho ?? []).not.toContain("só os totais, sem as listas");
    expect(limitado.resumido_por_tamanho ?? []).not.toContain("nomes em 30 letras e as listas que restaram em 5 linhas");
  });
});

// 10 formas de pagamento com nomes distintos de 60 letras, o máximo que vai
// à IA (ajuste da revisão de segurança, ponto 3: antes os 10 ids viravam o
// mesmo nome ao tirar o número do fim e eram somados numa forma só).
function formasDistintasNoMaximo() {
  return Array.from({ length: 10 }, (_, i) => ({ metodo: `custom_forma_${"abcdefghij"[i]}_${"x".repeat(60)}_178352965071${i}`, total: 9999.99 }));
}

// O mesmo "no máximo" do teste do teto da construção: os nomes de 60 letras
// comuns que um estabelecimento de verdade usa.
function noTetoDoAjuste() {
  const nome = (i) => `${"Produto com nome bem comprido".padEnd(60, "x").slice(0, 55)} ${i}`;
  const top = Array.from({ length: 15 }, (_, i) => ({ produto_id: i, nome: nome(i), unidades: 999, receita: 99999.99 }));
  const horas = Array.from({ length: 24 }, (_, h) => ({ hora: h, quantidade: 99, total: 9999.99 }));
  const metodos = formasDistintasNoMaximo();
  const p = periodo({ top_produtos: top, por_hora: horas, por_metodo: metodos });
  const dias = Array.from({ length: 31 }, (_, i) => ({ dia: `2026-12-${String(i + 1).padStart(2, "0")}`, total: 99999.99, quantidade: 999 }));
  const itens = Array.from({ length: 30 }, (_, i) => ({ produto_id: i, nome: nome(i), quantidade: 0, minimo: 10 }));
  const lista = Array.from({ length: 10 }, () => ({ tipo: "despesa", categoria: "C".repeat(60), descricao: "D".repeat(80), valor: 99999.99, vencimento: "2026-12-15", vencida: true }));
  return retrato({
    periodos: { hoje: p, hoje_comparacao: comparacao(1, 1), ontem: p, ontem_comparacao: comparacao(1, 1), semana: p, semana_comparacao: comparacao(1, 1), mes: p, mes_comparacao: comparacao(1, 1), ultimos_30_dias: p },
    por_dia_do_mes: dias,
    estoque_critico: { total: 273, itens },
    contas: { a_pagar: { vencidas: { quantidade: 10, total: 1 }, vencem_em_7_dias: { quantidade: 1, total: 1 } }, a_receber: { vencidas: { quantidade: 0, total: 0 }, vencem_em_7_dias: { quantidade: 0, total: 0 } }, lista },
  });
}

// ── Ajuste da revisão de segurança da rodada 221 ─────────────────────────
// A-1: o gerente com o Financeiro desligado lia as contas pela conversa do
// Jarvas. Cada bloco só vai à IA com a permissão da tela, que o retrato lê no
// cadastro do login (permissoes) e marca no bloco ({"sem_permissao": true}).
// A-2: com a migration pendente, o aviso do retrato ausente tomava o intervalo
// do aviso de configuração da IA, e a chave caída nunca chegava à equipe.
// Ponto 4: a contagem das formas fora da lista era de ids, e a lista vai
// somada pelo nome.
import { avisarLeiturasDoContexto, semPermissao, SEM_PERMISSAO_AGORA } from "../../../../supabase/functions/_shared/limiteJarvas.ts";
import { consultarJarvas, criarAvisoComIntervalo, montarPedidoJarvas } from "../../../../supabase/functions/_shared/conversaJarvas.ts";
import { vi } from "vitest";
import { PERMISSION_LABELS } from "@/constants/roles";

const SEM_NADA = { relatorio: false, financeiro: false, estoque: false, pdv: false };
const comPermissoes = (permissoes, extra = {}) => contexto({ retrato: { estado: "ok", retrato: retrato({ permissoes, ...extra }) } });
const MARCA = { sem_permissao: true };

describe("ajuste da revisão de segurança da rodada 221: cada bloco com a permissão da tela (A-1)", () => {
  it("o gerente sem a permissão Financeiro não recebe as contas, nem a descrição de nenhuma", () => {
    const c = comPermissoes({ relatorio: true, financeiro: false, estoque: true, pdv: true }, { contas: MARCA });
    expect(c.contas).toBe(semPermissao("financeiro"));
    expect(JSON.stringify(c)).not.toContain("Conta de luz");
    // O resto segue.
    expect(c.vendas.hoje.faturamento).toBe(150);
    expect(c.caixa.esperado_na_gaveta).toBe(140);
    expect(c.estoque_critico.total).toBe(2);
  });

  it("diz à IA que é falta de permissão, e onde o administrador libera, e não que a leitura falhou", () => {
    expect(semPermissao("financeiro")).toBe("sem permissão para ver as contas a pagar e a receber, com o que vence e o que venceu: quem pergunta não tem a permissão Financeiro, que o administrador libera em Configurações, Usuários");
    // Avaliação das rodadas 216 e 221: o bloco diz o assunto que esconde, para
    // "o que vence esta semana" não virar resposta sobre o estoque.
    expect(semPermissao("relatorio")).toMatch(/^sem permissão para ver as vendas e os fechamentos: /);
    expect(semPermissao("estoque")).toMatch(/^sem permissão para ver o estoque crítico: /);
    expect(semPermissao("pdv")).toMatch(/^sem permissão para ver o caixa: /);
    expect(semPermissao("relatorio")).toContain("Relatórios");
    expect(semPermissao("estoque")).toContain("Estoque");
    expect(semPermissao("pdv")).toContain("Frente de Caixa (PDV)");
    for (const chave of ["relatorio", "financeiro", "estoque", "pdv"]) {
      expect(semPermissao(chave)).not.toBe(SEM_LEITURA);
      expect(semPermissao(chave)).not.toMatch(/\u2014/);
    }
  });

  it("o nome de cada tela é o mesmo da tela de Usuários (PERMISSION_LABELS do roles.js)", () => {
    for (const chave of ["relatorio", "financeiro", "estoque", "pdv"]) {
      expect(semPermissao(chave), chave).toContain(`a permissão ${PERMISSION_LABELS[chave]},`);
    }
  });

  it("sem Relatórios, nem as vendas nem os fechamentos vão; sem Frente de Caixa, nem o caixa; sem Estoque, nem o estoque", () => {
    const c = contexto({
      retrato: { estado: "ok", retrato: retrato({ permissoes: SEM_NADA, periodos: MARCA, por_dia_do_mes: MARCA, caixa: MARCA, contas: MARCA, estoque_critico: MARCA }) },
      fechamentos: { linhas: [{ created_at: "2026-12-18T23:00:00Z", total_vendas: 702.1, conferido_por_metodo: { pix: 400 } }], erro: null },
    });
    expect(c.vendas).toBe(semPermissao("relatorio"));
    expect(c.ultimos_fechamentos).toBe(semPermissao("relatorio"));
    expect(c.caixa).toBe(semPermissao("pdv"));
    expect(c.contas).toBe(semPermissao("financeiro"));
    expect(c.estoque_critico).toBe(semPermissao("estoque"));
    expect(JSON.stringify(c)).not.toMatch(/702|400|Leite|Pão/);
  });

  it("mesmo com o bloco no retrato, sem a permissão lida nada vai (as duas conferências valem)", () => {
    const c = comPermissoes(SEM_NADA);
    expect(c.vendas).toBe(semPermissao("relatorio"));
    expect(c.caixa).toBe(semPermissao("pdv"));
    expect(c.contas).toBe(semPermissao("financeiro"));
    expect(c.estoque_critico).toBe(semPermissao("estoque"));
    expect(JSON.stringify(c)).not.toContain("Conta de luz");
  });

  it("o bloco marcado sem permissão nunca vira zero, mesmo com a permissão lida como sim", () => {
    // O cadastro diz gerente e o token ainda diz caixa: a regra das contas no
    // banco é da gerência, e o retrato marca as contas.
    // Na integração, o texto passou a pedir para entrar de novo, e não a
    // mandar ao administrador, porque a permissão já está ligada.
    const c = comPermissoes({ relatorio: true, financeiro: true, estoque: true, pdv: true }, { contas: MARCA, estoque_critico: MARCA, caixa: MARCA });
    expect(c.contas).toBe(SEM_PERMISSAO_AGORA);
    expect(c.estoque_critico).toBe(SEM_PERMISSAO_AGORA);
    expect(c.caixa).toBe(SEM_PERMISSAO_AGORA);
    expect(JSON.stringify(c)).not.toContain("Conta de luz");
  });

  it("sem as permissões no retrato, nenhum bloco nem os fechamentos vão (falha fechada)", () => {
    const r = retrato();
    delete r.permissoes;
    const c = contexto({
      retrato: { estado: "ok", retrato: r },
      fechamentos: { linhas: [{ created_at: "2026-12-18T23:00:00Z", total_vendas: 702.1 }], erro: null },
    });
    for (const k of ["vendas", "caixa", "contas", "estoque_critico", "ultimos_fechamentos"]) expect(typeof c[k], k).toBe("string");
    expect(c.contas).toBe(semPermissao("financeiro"));
    expect(JSON.stringify(c)).not.toMatch(/702|Conta de luz/);
  });

  it("só true vale sim: texto, número ou nulo na permissão não liberam", () => {
    for (const valor of ["true", 1, null, undefined, {}]) {
      const c = comPermissoes({ relatorio: valor, financeiro: valor, estoque: valor, pdv: valor });
      expect(c.contas, String(valor)).toBe(semPermissao("financeiro"));
      expect(c.vendas, String(valor)).toBe(semPermissao("relatorio"));
    }
  });

  it("o teto do bloco não quebra com os blocos sem permissão", () => {
    const c = comPermissoes(SEM_NADA, { periodos: MARCA, por_dia_do_mes: MARCA, caixa: MARCA, contas: MARCA, estoque_critico: MARCA });
    expect(aplicarTetoDoBloco(c)).toEqual(c);
    expect(aplicarTetoDoBloco(c, 10).contas).toBe(semPermissao("financeiro"));
  });
});

describe("ajuste da revisão de segurança da rodada 221: as formas fora da lista contadas pelo nome (ponto 4)", () => {
  const dezNomes = Array.from({ length: 10 }, (_, i) => ({ metodo: `custom_forma_${"abcdefghij"[i]}_17835296507${i}`, total: 100 - i }));

  it("o id antigo de uma forma recriada, além das 10 primeiras, soma no nome dela e não conta como fora da lista", () => {
    // 11 ids na janela; o 11º é o id antigo da "Forma A", que está na lista.
    const p = hojeCom([...dezNomes, { metodo: "custom_forma_a_1700000000000", total: 5 }], { formas_de_pagamento: 11 });
    expect(Object.keys(p.por_forma_de_pagamento)).toHaveLength(10);
    expect(p.por_forma_de_pagamento["Forma A"]).toBe(105);
    expect(p).not.toHaveProperty("formas_de_pagamento_fora_da_lista");
  });

  it("com mais de 10 nomes, vão os 10 que mais entraram, já somados, e o resto conta como fora", () => {
    // "Vale" vem em dois ids de 50: cada um sozinho ficaria abaixo da 10ª
    // (91), somados (100) entram, e a "Forma J" sai.
    const p = hojeCom([
      ...dezNomes,
      { metodo: "custom_vale_1", total: 50 },
      { metodo: "custom_vale_2", total: 50 },
      { metodo: "custom_nova_um_1", total: 1 },
    ], { formas_de_pagamento: 13 });
    expect(Object.keys(p.por_forma_de_pagamento)).toHaveLength(10);
    expect(p.por_forma_de_pagamento.Vale).toBe(100);
    expect(p.formas_de_pagamento_fora_da_lista).toBe(2);
    expect(p.por_forma_de_pagamento).not.toHaveProperty("Forma J");
    expect(p.por_forma_de_pagamento).not.toHaveProperty("Nova Um");
  });

  it("ids que o retrato não mandou contam um nome cada, para nunca dizer menos do que ficou de fora", () => {
    const p = hojeCom(dezNomes, { formas_de_pagamento: 33 });
    expect(p.formas_de_pagamento_fora_da_lista).toBe(23);
  });

  it("lê até 30 ids do retrato, como ele manda", () => {
    const trinta = Array.from({ length: 31 }, (_, i) => ({ metodo: `custom_vale_${i}`, total: 1 }));
    const p = hojeCom(trinta, { formas_de_pagamento: 31 });
    expect(p.por_forma_de_pagamento).toEqual({ Vale: 30 });
    expect(p.formas_de_pagamento_fora_da_lista).toBe(1);
  });

  it("no último fechamento, as formas também somam pelo nome antes de cortar em 10", () => {
    const conferido = Object.fromEntries([...dezNomes.map((m) => [m.metodo, m.total]), ["custom_forma_a_1700000000000", 5]]);
    const f = fechamentosParaJarvas([{ created_at: "2026-12-18T23:00:00Z", conferido_por_metodo: conferido }], "America/Sao_Paulo");
    expect(Object.keys(f.ultimo_conferido_por_forma_de_pagamento)).toHaveLength(10);
    expect(f.ultimo_conferido_por_forma_de_pagamento["Forma A"]).toBe(105);
  });
});

describe("ajuste da revisão de segurança da rodada 221: o retrato ausente não cala o aviso de configuração da IA (A-2)", () => {
  const pedido = montarPedidoJarvas({ modelo: "claude-haiku-5-5", dados: { vendas: SEM_LEITURA }, historico: [], pergunta: "Quanto vendi hoje?" });
  const chaveCaida = async () => ({
    ok: false, status: 401, json: async () => ({}),
    text: async () => JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }),
  });

  it("com a migration pendente e a chave da IA caída, os dois avisos chegam à equipe, cada um no seu intervalo", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    let agora = 0;
    const enviados = [];
    const novo = () => criarAvisoComIntervalo((e) => enviados.push(e.message), 60_000, () => agora);
    const avisos = { configuracao: novo(), leitura: novo(), retratoAusente: novo() };
    // Uma pergunta a cada 20 s durante 5 minutos, na ordem do index.ts: as
    // leituras do contexto, e depois a consulta à IA.
    for (agora = 0; agora < 5 * 60_000; agora += 20_000) {
      const erroDoRetrato = { code: "PGRST202" };
      avisarLeiturasDoContexto(avisos, { retrato: lerRetrato(null, erroDoRetrato), erroDoRetrato, erroDosFechamentos: null, erroDosAlertas: null });
      const leitura = await consultarJarvas({ fetch: chaveCaida, apiKey: "chave-falsa", pedido, avisarEquipe: avisos.configuracao });
      expect(leitura.ok).toBe(false);
    }
    erro.mockRestore();
    const daMigration = enviados.filter((m) => m.includes("migration 20270221 pendente"));
    const daIa = enviados.filter((m) => m.startsWith("A API da IA recusou o pedido por configuração"));
    expect(daMigration).toHaveLength(5);
    expect(daIa).toHaveLength(5);
  });

  it("leitura de fechamentos ou de avisos que falhou usa o intervalo de leitura, e não o da IA nem o da migration", () => {
    const chamadas = { configuracao: [], leitura: [], retratoAusente: [] };
    const avisos = Object.fromEntries(Object.keys(chamadas).map((k) => [k, (e) => chamadas[k].push(e.message)]));
    avisarLeiturasDoContexto(avisos, { retrato: { estado: "ok", retrato: retrato() }, erroDoRetrato: null, erroDosFechamentos: { code: "57014" }, erroDosAlertas: { code: "42P01" } });
    expect(chamadas.leitura).toEqual(["A leitura fechamentos falhou: código 57014", "A leitura alertas falhou: código 42P01"]);
    expect(chamadas.configuracao).toEqual([]);
    expect(chamadas.retratoAusente).toEqual([]);
  });

  it("tudo lido, nenhum aviso", () => {
    const avisar = vi.fn();
    avisarLeiturasDoContexto({ configuracao: avisar, leitura: avisar, retratoAusente: avisar }, { retrato: { estado: "ok", retrato: retrato() }, erroDoRetrato: null, erroDosFechamentos: null, erroDosAlertas: null });
    expect(avisar).not.toHaveBeenCalled();
  });
});

describe("integração da rodada 221: o login com o cargo antigo", () => {
  // A pessoa foi promovida a gerente no cadastro, mas o token ainda diz caixa:
  // o retrato libera a tela (permissoes.financeiro = true, do cadastro) e marca
  // as contas (a regra de lancamentos olha o cargo do token). Mandar "o
  // administrador libera em Configurações" levava o administrador a uma tela
  // em que a permissão já está ligada.
  it("permissão ligada e bloco marcado: pede para sair e entrar de novo, e não manda ao administrador", () => {
    const c = comPermissoes({ relatorio: true, financeiro: true, estoque: true, pdv: true }, { contas: MARCA });
    expect(c.contas).toBe(SEM_PERMISSAO_AGORA);
    expect(c.contas).not.toBe(semPermissao("financeiro"));
    expect(c.contas).not.toMatch(/\u2014/);
    expect(JSON.stringify(c)).not.toContain("Conta de luz");
  });

  it("permissão desligada continua mandando ao administrador", () => {
    const c = comPermissoes({ relatorio: true, financeiro: false, estoque: true, pdv: true }, { contas: MARCA });
    expect(c.contas).toBe(semPermissao("financeiro"));
  });
});

// 20270227: o Jarvas abriu para caixa e garçom quando o estabelecimento deixa
// para toda a equipe. Os avisos do Jarvas continuam de gestão: para quem não é
// da gerência, a função de borda nem os lê e o bloco diz que ficaram de fora,
// em vez de parecer que não há aviso nenhum.
import { AVISOS_SO_DA_GERENCIA } from "../../../../supabase/functions/_shared/limiteJarvas.ts";

describe("20270227: os avisos no contexto de quem não é da gerência", () => {
  it("caixa e garçom recebem a marca de que os avisos ficaram de fora, nunca a lista nem zero", () => {
    const c = contexto({
      pessoa: { nome: "Carla", cargo: "caixa" },
      alertas: { linhas: null, total: null, erro: null, daGerencia: false },
    });
    expect(c.alertas_abertos).toBe(AVISOS_SO_DA_GERENCIA);
    expect(c.pessoa.cargo).toBe("caixa");
  });

  it("a marca vence mesmo se alguma lista chegar por engano", () => {
    const c = contexto({ alertas: { linhas: [{ severidade: "danger", titulo: "Leite acabando" }], total: 1, erro: null, daGerencia: false } });
    expect(c.alertas_abertos).toBe(AVISOS_SO_DA_GERENCIA);
  });

  it("a gerência continua igual: com daGerencia true ou sem o campo, o resumo dos avisos vai", () => {
    const linhas = [{ severidade: "danger", titulo: "Leite acabando" }];
    expect(contexto({ alertas: { linhas, total: 1, erro: null, daGerencia: true } }).alertas_abertos.mais_graves).toEqual(["Leite acabando"]);
    expect(contexto({ alertas: { linhas, total: 1, erro: null } }).alertas_abertos.mais_graves).toEqual(["Leite acabando"]);
  });

  it("a frase sem travessão e sem emoji, porque a IA repete", () => {
    expect(AVISOS_SO_DA_GERENCIA).not.toContain("—");
    expect(AVISOS_SO_DA_GERENCIA).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
