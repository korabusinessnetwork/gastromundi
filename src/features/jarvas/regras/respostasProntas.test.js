import { describe, it, expect } from "vitest";
import { montarResposta, fraseDaPerguntaFechada } from "./respostasProntas";
import { CATALOGO, perguntaDoCatalogo } from "./catalogoPerguntas";
import { ITENS_DO_GUIA } from "../../../../supabase/functions/_shared/guiaDoSistema.js";

const EMOJI = /(?![©®™])\p{Extended_Pictographic}/u;

// O retrato no formato da rodada 221 (specs/jarvas-numeros-certos.md, seção 5).
const PERIODO = (o = {}) => ({
  inicio: "2026-12-20T03:00:00+00:00", fim: "2026-12-20T18:04:00+00:00",
  faturamento: 0, numero_vendas: 0, ticket_medio: 0, por_metodo: [], formas_de_pagamento: 0, por_origem: [], por_hora: [],
  descontos: { quantidade: 0, total: 0 }, itens_cancelados: { quantidade: 0, valor: 0 }, vendas_canceladas: { quantidade: 0, total: 0 },
  top_produtos: [], ...o,
});
const CURTO = (o = {}) => ({ inicio: "x", fim: "y", faturamento: 0, numero_vendas: 0, ticket_medio: 0, ...o });
const CHEIO = {
  faturamento: 1840.5, numero_vendas: 46, ticket_medio: 40.01,
  por_metodo: [
    { metodo: "pix", total: 820.5 }, { metodo: "credito", total: 399.5 }, { metodo: "custom_maq_1", total: 300 },
    { metodo: "custom_maq_2", total: 116.25 }, { metodo: "dinheiro", total: 204.25 },
  ],
  formas_de_pagamento: 5,
  por_hora: [{ hora: 12, quantidade: 14, total: 540 }, { hora: 13, quantidade: 10, total: 400 }],
  descontos: { quantidade: 2, total: 25 },
  itens_cancelados: { quantidade: 1, valor: 12 },
  vendas_canceladas: { quantidade: 1, total: 120 },
  top_produtos: [
    { produto_id: 6, nome: "Coca-Cola lata", unidades: 18, receita: 90 },
    { produto_id: 1, nome: "X-Bacon", unidades: 16, receita: 320 },
    { produto_id: 24, nome: "Pão de Queijo", unidades: 12, receita: 60 },
    { produto_id: 9, nome: "Suco", unidades: 1, receita: 8 },
  ],
};
const RETRATO = {
  versao: 1, fuso: "America/Sao_Paulo", agora: "2026-12-20T18:04:00+00:00", agora_local: "2026-12-20T15:04:00",
  hoje: "2026-12-20", ontem: "2026-12-19", dia_da_semana: 0,
  periodos: {
    hoje: PERIODO(CHEIO), hoje_comparacao: CURTO({ faturamento: 1600, numero_vendas: 40, ticket_medio: 40 }),
    ontem: PERIODO(), ontem_comparacao: CURTO({ faturamento: 900, numero_vendas: 20, ticket_medio: 45 }),
    semana: PERIODO(CHEIO), semana_comparacao: CURTO(),
    mes: PERIODO(CHEIO), mes_comparacao: CURTO({ faturamento: 3681, numero_vendas: 90, ticket_medio: 40.9 }),
    ultimos_30_dias: PERIODO(CHEIO),
  },
  por_dia_do_mes: [
    { dia: "2026-12-05", total: 1200, quantidade: 30 }, { dia: "2026-12-12", total: 2340, quantidade: 50 },
    { dia: "2026-12-20", total: 1840.5, quantidade: 46 },
  ],
  caixa: {
    aberto: true, aberto_desde: "2026-12-20T11:12:00+00:00", contado_desde: "2026-12-20T11:12:00+00:00",
    fundo: 100, vendas_em_dinheiro: 50, reforcos: 20, retiradas: 30, esperado_na_gaveta: 140,
    vendas_desde_a_abertura: { quantidade: 2, total: 130 },
  },
  contas: {
    a_pagar: { vencidas: { quantidade: 2, total: 400 }, vencem_em_7_dias: { quantidade: 3, total: 900 } },
    a_receber: { vencidas: { quantidade: 0, total: 0 }, vencem_em_7_dias: { quantidade: 1, total: 200 } },
    lista: [
      { tipo: "despesa", categoria: "Energia", descricao: "Conta de luz", valor: 300, vencimento: "2026-12-18", vencida: true },
      { tipo: "despesa", categoria: "Aluguel", descricao: "", valor: 100, vencimento: "2026-12-19", vencida: true },
      { tipo: "despesa", categoria: "Água", descricao: "Conta de água", valor: 250, vencimento: "2026-12-22", vencida: false },
    ],
  },
  estoque_critico: {
    total: 4,
    itens: [
      { produto_id: 1, nome: "Leite", quantidade: 0, minimo: 10 }, { produto_id: 2, nome: "Café", quantidade: 0, minimo: 5 },
      { produto_id: 3, nome: "Açúcar", quantidade: 2, minimo: 5 }, { produto_id: 4, nome: "Pão", quantidade: 3, minimo: 5 },
    ],
  },
  rotulos_de_pagamento: { custom_maq_1: "Maquininha Azul", custom_maq_2: "Maquininha Azul" },
  permissoes: { relatorio: true, financeiro: true, estoque: true, pdv: true },
};
const VAZIO = {
  ...RETRATO,
  periodos: Object.fromEntries(Object.entries(RETRATO.periodos).map(([k]) => [k, k.endsWith("_comparacao") ? CURTO() : PERIODO()])),
  por_dia_do_mes: [],
  caixa: { aberto: false },
  contas: { a_pagar: { vencidas: { quantidade: 0, total: 0 }, vencem_em_7_dias: { quantidade: 0, total: 0 } }, a_receber: { vencidas: { quantidade: 0, total: 0 }, vencem_em_7_dias: { quantidade: 0, total: 0 } }, lista: [] },
  estoque_critico: { total: 0, itens: [] },
};
const SEM_PERMISSAO = { ...RETRATO, periodos: { sem_permissao: true }, por_dia_do_mes: { sem_permissao: true }, caixa: { sem_permissao: true }, contas: { sem_permissao: true }, estoque_critico: { sem_permissao: true } };
const texto = (id, ctx = {}) => montarResposta(id, { retrato: RETRATO, chavePeriodo: "hoje", ...ctx }).texto;

describe("vendas, a partir do retrato e das contas do Painel", () => {
  it("quanto vendi, com a comparação do Painel", () => {
    expect(texto("vendas_total")).toBe("Hoje até agora: R$ 1.840,50 em 46 vendas, ticket médio de R$ 40,01. São 15% mais que no último domingo no mesmo horário.");
    expect(texto("vendas_total", { chavePeriodo: "mes" })).toBe("Este mês até agora: R$ 1.840,50 em 46 vendas, ticket médio de R$ 40,01. São 50% menos que no mês passado até o mesmo dia.");
  });

  it("sem base de comparação, não inventa porcentagem", () => {
    expect(texto("vendas_total", { chavePeriodo: "semana" })).not.toMatch(/%/);
  });

  it("estado vazio é uma frase, nunca zero seco", () => {
    const r = texto("vendas_total", { chavePeriodo: "ontem" });
    expect(r).toBe("Ontem (19/12) não teve venda.");
    expect(texto("vendas_total", { retrato: VAZIO })).toBe("Ainda não teve venda hoje.");
    expect(texto("vendas_total", { retrato: VAZIO, chavePeriodo: "semana" })).toBe("Ainda não teve venda esta semana.");
  });

  it("formas de pagamento com os nomes do estabelecimento, somando as de mesmo nome", () => {
    expect(texto("formas_pagamento")).toBe("Hoje até agora: Pix R$ 820,50, Maquininha Azul R$ 416,25, Crédito R$ 399,50 e Dinheiro R$ 204,25.");
  });

  it("horário de pico, mais vendidos (em reais), cancelamentos e descontos", () => {
    expect(texto("horario_pico")).toBe("Hoje até agora, o horário de pico foi das 12h às 13h, com R$ 540,00 em 14 vendas.");
    expect(texto("mais_vendidos")).toBe("Hoje até agora, os que mais trouxeram dinheiro foram X-Bacon (R$ 320,00 em 16 unidades), Coca-Cola lata (R$ 90,00 em 18 unidades) e Pão de Queijo (R$ 60,00 em 12 unidades).");
    expect(texto("cancelamentos")).toBe("Hoje até agora: 1 item cancelado (R$ 12,00) e 1 venda cancelada inteira (R$ 120,00).");
    expect(texto("descontos")).toBe("Hoje até agora: R$ 25,00 de desconto em 2 vendas.");
    expect(texto("cancelamentos", { retrato: VAZIO })).toBe("Nenhum cancelamento hoje até agora.");
    expect(texto("descontos", { retrato: VAZIO })).toBe("Nenhum desconto hoje até agora.");
  });

  it("ticket médio, comparação e quantas vendas", () => {
    expect(texto("ticket_medio")).toBe("Hoje até agora, o ticket médio é de R$ 40,01, em 46 vendas. No último domingo no mesmo horário foi de R$ 40,00.");
    expect(texto("comparar_periodo")).toBe("Hoje até agora: R$ 1.840,50, 15% mais que no último domingo no mesmo horário (R$ 1.600,00).");
    expect(texto("numero_vendas")).toBe("Hoje até agora: 46 vendas.");
  });

  it("melhor dia e média do mês, com a conta do Painel", () => {
    expect(texto("melhor_dia", { chavePeriodo: null })).toBe("O melhor dia deste mês foi 12/12, com R$ 2.340,00. A média é de R$ 1.793,50 por dia com venda.");
    expect(texto("melhor_dia", { chavePeriodo: null, retrato: VAZIO })).toBe("Ainda não teve venda este mês.");
  });

  it("o botão leva à tela de onde o número saiu", () => {
    expect(montarResposta("vendas_total", { retrato: RETRATO, chavePeriodo: "hoje" }).destino).toEqual({ rotulo: "Ver no Painel", rota: "/app/dashboard" });
    expect(montarResposta("cancelamentos", { retrato: RETRATO, chavePeriodo: "hoje" }).destino).toEqual({ rotulo: "Ver em Relatório", rota: "/app/relatorio" });
  });
});

describe("caixa, estoque e contas", () => {
  it("caixa aberto, na hora do estabelecimento, e a gaveta com a conta do banco", () => {
    expect(texto("caixa_status")).toBe("O caixa está aberto desde as 08:12 de hoje. Desde a abertura: 2 vendas, R$ 130,00.");
    expect(texto("saldo_caixa")).toBe("Deve ter R$ 140,00 na gaveta: R$ 100,00 de fundo, mais R$ 50,00 de vendas em dinheiro, mais R$ 20,00 de reforço e menos R$ 30,00 de retirada.");
    expect(texto("caixa_status", { retrato: VAZIO })).toBe("O caixa está fechado agora.");
    expect(texto("saldo_caixa", { retrato: VAZIO })).toBe("O caixa está fechado agora, então não há dinheiro contado na gaveta.");
  });

  it("estoque crítico e zerado", () => {
    expect(texto("estoque_baixo")).toBe("4 produtos estão no mínimo ou abaixo dele: Leite (tem 0, mínimo 10), Café (tem 0, mínimo 5) e Açúcar (tem 2, mínimo 5), e mais 1.");
    expect(texto("estoque_zerado")).toBe("2 produtos estão zerados: Leite e Café.");
    expect(texto("estoque_baixo", { retrato: VAZIO })).toBe("Nenhum produto está no mínimo ou abaixo dele agora.");
    expect(texto("estoque_zerado", { retrato: VAZIO })).toBe("Nenhum produto está zerado agora.");
  });

  it("contas vencidas e as dos próximos 7 dias", () => {
    expect(texto("contas_vencidas")).toBe("Você tem 2 contas a pagar vencidas, somando R$ 400,00. A mais antiga: Conta de luz, R$ 300,00, venceu em 18/12.");
    expect(texto("contas_da_semana")).toBe("Nos próximos 7 dias, contando hoje, vencem 3 contas a pagar (R$ 900,00) e 1 conta a receber (R$ 200,00). A próxima: Conta de água, R$ 250,00, vence em 22/12.");
    expect(texto("contas_vencidas", { retrato: VAZIO })).toBe("Nenhuma conta vencida.");
    expect(texto("contas_da_semana", { retrato: VAZIO })).toBe("Nada vence nos próximos 7 dias.");
  });

  it("comandas abertas, do que o app já carregou", () => {
    const comandas = [
      { status: "open", items: [{ price: 10, qty: 2 }] },
      { status: "open", items: [{ price: 5, qty: 1 }, { price: 50, qty: 1, cancelado: true }] },
      { status: "closed", items: [{ price: 99, qty: 1 }] },
    ];
    expect(texto("comandas_abertas", { comandas })).toBe("Tem 2 comandas abertas agora, somando R$ 25,00.");
    expect(texto("comandas_abertas", { comandas: [] })).toBe("Nenhuma comanda aberta agora.");
  });
});

describe("bloco sem permissão nunca vira zero", () => {
  it.each([
    ["vendas_total", "Relatórios"], ["melhor_dia", "Relatórios"], ["caixa_status", "Frente de Caixa"],
    ["saldo_caixa", "Frente de Caixa"], ["contas_vencidas", "Financeiro"], ["estoque_baixo", "Estoque"],
  ])("%s", (id, tela) => {
    const r = montarResposta(id, { retrato: SEM_PERMISSAO, chavePeriodo: "hoje" });
    expect(r.texto).toBe(`Essa informação é da tela ${tela}, que o seu usuário não abre. O administrador libera em Configurações, Usuários.`);
    expect(r.texto).not.toMatch(/R\$|\b0\b/);
    expect(r.destino).toBeNull();
  });
});

describe("a pergunta que deixou de ser liberada diz por quê (ajuste 2)", () => {
  it("sem a permissão, diz a tela e onde liberar, como o bloco sem permissão", () => {
    expect(fraseDaPerguntaFechada(perguntaDoCatalogo("vendas_total"), "permissao")).toBe("Essa informação é da tela Relatórios, que o seu usuário não abre. O administrador libera em Configurações, Usuários.");
    expect(fraseDaPerguntaFechada(perguntaDoCatalogo("caixa_status"), "permissao")).toBe("Essa informação é da tela Frente de Caixa, que o seu usuário não abre. O administrador libera em Configurações, Usuários.");
  });

  it("toda pergunta do catálogo tem o nome da tela na frase (menos as do próprio Jarvas, que somem com o painel)", () => {
    for (const c of CATALOGO.filter((i) => i.permissao !== "jarvas")) {
      expect(fraseDaPerguntaFechada(c, "permissao"), c.id).toMatch(/^Essa informação é da tela [^,]+, que o seu usuário não abre\./);
    }
  });

  it("fora do plano, não manda pedir ao administrador o que o plano não tem", () => {
    const f = fraseDaPerguntaFechada(perguntaDoCatalogo("contas_vencidas"), "modulo");
    expect(f).toBe("Essa informação não faz parte do plano do estabelecimento.");
    expect(f).not.toMatch(/administrador/);
  });

  it("sem travessão e sem emoji", () => {
    for (const c of CATALOGO) {
      for (const motivo of ["permissao", "modulo"]) {
        const f = fraseDaPerguntaFechada(c, motivo);
        expect(f).not.toContain("—");
        expect(f).not.toMatch(/(?![©®™])\p{Extended_Pictographic}/u);
      }
    }
  });
});

describe("retrato que não veio", () => {
  it("falha na leitura: diz para tentar de novo, sem número", () => {
    expect(montarResposta("vendas_total", { retrato: null, leituraDoRetrato: "erro", chavePeriodo: "hoje" }).texto).toBe("Não consegui ler os números agora. Tente de novo em instantes.");
  });

  it("função ainda não publicada no banco: manda conferir na tela", () => {
    const r = montarResposta("vendas_total", { retrato: null, leituraDoRetrato: "ausente", chavePeriodo: "hoje" });
    expect(r.texto).toBe("Ainda não consigo ler esses números por aqui. Confira direto na tela.");
    expect(r.destino).toEqual({ rotulo: "Ver no Painel", rota: "/app/dashboard" });
  });
});

describe("avisos, como usar e conversa", () => {
  it("avisos: resume a lista, os mais urgentes primeiro", () => {
    const insights = [
      { id: 1, titulo: "Margem baixa", severidade: "info" }, { id: 2, titulo: "Leite acabando", severidade: "danger" },
      { id: 3, titulo: "Queda na terça", severidade: "warning" }, { id: 4, titulo: "Pão acabando", severidade: "danger" },
    ];
    const r = montarResposta("alertas_jarvas", { insights });
    expect(r.texto).toBe("Você tem 4 avisos abertos. Os mais urgentes: Leite acabando, Pão acabando e Queda na terça, e mais 1.");
    expect(r.destino).toEqual({ rotulo: "Ver os avisos", aba: "insights" });
    expect(montarResposta("alertas_jarvas", { insights: [] }).texto).toBe("Nenhum aviso aberto. O Jarvas avisa quando algo merecer atenção.");
  });

  it("como usar responde com o mesmo texto do guia das telas que vai à IA", () => {
    const guia = (id) => ITENS_DO_GUIA.find((i) => i.id === id).texto;
    expect(montarResposta("como_abrir_caixa", {}).texto).toBe(guia("abrir_caixa"));
    expect(montarResposta("como_cancelar", {}).texto).toBe([guia("cancelar_item"), guia("cancelar_comanda"), guia("cancelar_venda")].join("\n"));
  });

  it("o que o Jarvas sabe fazer lista só os assuntos que a pessoa vê", () => {
    const r = montarResposta("o_que_voce_faz", { assuntos: [{ id: "caixa", rotulo: "Caixa" }, { id: "como_usar", rotulo: "Como usar" }] });
    expect(r.texto).toBe("Respondo na hora, sem gastar nada, as perguntas prontas sobre caixa e como usar o sistema. Para o que foge disso, eu consulto a inteligência artificial depois que você confirmar, e isso usa uma das perguntas livres do dia.");
  });
});

describe("nenhuma resposta tem travessão, emoji, NaN, undefined ou item(ns)", () => {
  const cenarios = { cheio: RETRATO, vazio: VAZIO, semPermissao: SEM_PERMISSAO };
  for (const [nome, retrato] of Object.entries(cenarios)) {
    it(nome, () => {
      for (const c of CATALOGO) {
        for (const chave of c.periodo === "usa" ? c.periodos : [null]) {
          const r = montarResposta(perguntaDoCatalogo(c.id), { retrato, chavePeriodo: chave, insights: [], comandas: [], assuntos: [{ id: "vendas", rotulo: "Vendas" }], variante: "saudacao" });
          expect(r.texto, `${c.id} ${chave}`).toBeTruthy();
          expect(r.texto, `${c.id} ${chave}`).not.toMatch(/—|NaN|undefined|null|\(ns\)|\(s\)/);
          expect(r.texto, `${c.id} ${chave}`).not.toMatch(EMOJI);
        }
      }
    });
  }
});

// Rodada 310 (TD078): o retrato já manda os mais vendidos desempatados (receita,
// quantidade, nome e código do produto) e as formas de pagamento pelo total e pelo
// id da forma (migration 20270428). A resposta pronta ordena de novo pelo valor, e a
// ordenação do JavaScript é estável: com o mesmo valor, fica a ordem do retrato,
// a mesma do Painel.
describe("empates: a resposta segue a ordem do retrato", () => {
  const comTop = (top_produtos, por_metodo = CHEIO.por_metodo) => ({
    ...RETRATO, periodos: { ...RETRATO.periodos, hoje: PERIODO({ ...CHEIO, top_produtos, por_metodo, formas_de_pagamento: por_metodo.length }) },
  });
  const batata = { produto_id: 4, nome: "Batata", unidades: 6, receita: 60 };
  const coxinha = { produto_id: 2, nome: "Coxinha", unidades: 6, receita: 60 };
  const abacaxi = { produto_id: 1, nome: "Abacaxi", unidades: 3, receita: 60 };

  it("mais vendidos com a mesma receita saem na ordem do retrato, e a lista em outra ordem sai na outra ordem", () => {
    expect(texto("mais_vendidos", { retrato: comTop([batata, coxinha, abacaxi]) }))
      .toBe("Hoje até agora, os que mais trouxeram dinheiro foram Batata (R$ 60,00 em 6 unidades), Coxinha (R$ 60,00 em 6 unidades) e Abacaxi (R$ 60,00 em 3 unidades).");
    expect(texto("mais_vendidos", { retrato: comTop([abacaxi, coxinha, batata]) }))
      .toBe("Hoje até agora, os que mais trouxeram dinheiro foram Abacaxi (R$ 60,00 em 3 unidades), Coxinha (R$ 60,00 em 6 unidades) e Batata (R$ 60,00 em 6 unidades).");
  });

  it("formas de pagamento com o mesmo total saem na ordem do retrato", () => {
    const formas = [{ metodo: "dinheiro", total: 105 }, { metodo: "credito", total: 100 }, { metodo: "debito", total: 100 }, { metodo: "pix", total: 100 }];
    expect(texto("formas_pagamento", { retrato: comTop([batata], formas) })).toBe("Hoje até agora: Dinheiro R$ 105,00, Crédito R$ 100,00, Débito R$ 100,00 e Pix R$ 100,00.");
    expect(texto("formas_pagamento", { retrato: comTop([batata], [formas[0], formas[3], formas[2], formas[1]]) }))
      .toBe("Hoje até agora: Dinheiro R$ 105,00, Pix R$ 100,00, Débito R$ 100,00 e Crédito R$ 100,00.");
  });
});
