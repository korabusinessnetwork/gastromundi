import { describe, it, expect, vi, beforeEach } from "vitest";

// A camada importa o client Supabase (que exige VITE_* no import). Só
// testamos as funções PURAS aqui — o client é mockado para não exigir env.
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import {
  produtosParaImportar,
  filtrarProdutos,
  filtrarItensDelivery,
  alternarProdutoId,
  normalizarFaixaTaxa,
  validarFaixa,
  faixaResumo,
  sanitizarConfig,
  sanitizarCamposConfig,
  formatarCep,
  formatarReais,
  formatarKm,
  distanciaKm,
  selecionarFaixaKm,
  temFaixasKm,
  subgrupoCriaCiclo,
  importarProdutosDelivery,
  atualizarConfigDelivery,
  aplicarMudancaDeFaixa,
  mudarFaixaDeTaxa,
} from "./deliveryAdmin";
import { instalarConfigDeliveryFalsa } from "@/test/configDeliveryFalsa";
import * as deliveryAdmin from "./deliveryAdmin";
import { supabase } from "@/lib/supabase";

describe("produtosParaImportar", () => {
  // Todo produto de cardápio tem categoria de venda e preço — as fixtures
  // refletem isso porque a importação passou a exigir os dois.
  const vendavel = (extra) => ({ category: "Lanches", price: 10, ...extra });

  it("traz só os produtos ativos que ainda não estão no delivery", () => {
    const products = [
      vendavel({ id: 1, active: true }),
      vendavel({ id: 2, active: true }),
      vendavel({ id: 3, active: true }),
    ];
    const jaPublicados = [{ produto_id: 2 }];
    const faltantes = produtosParaImportar(products, jaPublicados);
    expect(faltantes.map((p) => p.id)).toEqual([1, 3]);
  });

  it("compara id por string (id number x produto_id string do jsonb/uuid)", () => {
    const products = [vendavel({ id: 10 }), vendavel({ id: 20 })];
    const jaPublicados = [{ produto_id: "10" }];
    expect(produtosParaImportar(products, jaPublicados).map((p) => p.id)).toEqual([20]);
  });

  it("ignora produtos inativos (active === false)", () => {
    const products = [
      vendavel({ id: 1, active: false }),
      vendavel({ id: 2, active: true }),
    ];
    expect(produtosParaImportar(products, []).map((p) => p.id)).toEqual([2]);
  });

  it("trata active ausente como ativo", () => {
    const products = [vendavel({ id: 1 }), vendavel({ id: 2 })];
    expect(produtosParaImportar(products, []).map((p) => p.id)).toEqual([1, 2]);
  });

  it("não importa insumo nem item de produção (não são cardápio)", () => {
    const products = [
      vendavel({ id: 1 }),
      { id: 2, category: "Insumo", price: 0 },
      { id: 3, category: "Produção", price: 12 },
      { id: 4, category: "producao", price: 12 }, // sem acento/caixa
      { id: 5, category: " INSUMO ", price: 30 }, // com preço, ainda assim insumo
    ];
    expect(produtosParaImportar(products, []).map((p) => p.id)).toEqual([1]);
  });

  it("não importa produto sem preço de venda (R$ 0,00 vira pedido de graça)", () => {
    const products = [
      vendavel({ id: 1 }),
      { id: 2, category: "Lanches", price: 0 },
      { id: 3, category: "Lanches" }, // preço ausente
      { id: 4, category: "Lanches", price: -5 },
    ];
    expect(produtosParaImportar(products, []).map((p) => p.id)).toEqual([1]);
  });

  it("é robusto a entradas não-array", () => {
    expect(produtosParaImportar(null, null)).toEqual([]);
    expect(produtosParaImportar(undefined, undefined)).toEqual([]);
  });

  it("nada a importar quando tudo já foi publicado", () => {
    const products = [vendavel({ id: 1 }), vendavel({ id: 2 })];
    const jaPublicados = [{ produto_id: 1 }, { produto_id: 2 }];
    expect(produtosParaImportar(products, jaPublicados)).toEqual([]);
  });
});

describe("filtrarProdutos", () => {
  const produtos = [
    { id: 1, name: "Bacon", active: true },
    { id: 2, name: "Batata Frita", active: true },
    { id: 3, name: "Pão de Queijo", active: true },
    { id: 4, name: "Bacon Extra", active: false },
  ];

  it("casa pelo nome sem acento e sem caixa", () => {
    expect(filtrarProdutos(produtos, "pao").map((p) => p.id)).toEqual([3]);
    expect(filtrarProdutos(produtos, "BATA").map((p) => p.id)).toEqual([2]);
  });

  it("termo vazio lista todos os ativos, ordenados por nome", () => {
    expect(filtrarProdutos(produtos, "").map((p) => p.id)).toEqual([1, 2, 3]);
  });

  it("ignora produtos inativos (active === false)", () => {
    expect(filtrarProdutos(produtos, "bacon").map((p) => p.id)).toEqual([1]);
  });

  it("exclui os produto_id já presentes no grupo", () => {
    expect(filtrarProdutos(produtos, "", [2]).map((p) => p.id)).toEqual([1, 3]);
    // compara por string (id number x produto_id string do banco)
    expect(filtrarProdutos(produtos, "", ["1"]).map((p) => p.id)).toEqual([2, 3]);
  });

  it("respeita o limite de resultados", () => {
    expect(filtrarProdutos(produtos, "", [], 1).map((p) => p.id)).toEqual([1]);
  });

  it("é robusto a entradas não-array", () => {
    expect(filtrarProdutos(null, "x")).toEqual([]);
    expect(filtrarProdutos(undefined, "")).toEqual([]);
  });
});

describe("filtrarItensDelivery", () => {
  const itens = [
    { produto_id: 1, produto: { name: "Bacon" } },
    { produto_id: 2, produto: { name: "Batata Frita" } },
    { produto_id: 3, produto: { name: "Pão de Queijo" } },
  ];

  it("casa pelo nome do produto sem acento e sem caixa", () => {
    expect(filtrarItensDelivery(itens, "pao").map((i) => i.produto_id)).toEqual([3]);
    expect(filtrarItensDelivery(itens, "BATA").map((i) => i.produto_id)).toEqual([2]);
  });

  it("termo vazio lista todos, ordenados por nome", () => {
    expect(filtrarItensDelivery(itens, "").map((i) => i.produto_id)).toEqual([1, 2, 3]);
  });

  it("exclui os produto_id já vinculados ao grupo", () => {
    expect(filtrarItensDelivery(itens, "", [2]).map((i) => i.produto_id)).toEqual([1, 3]);
    // compara por string (produto_id number x uuid/string do banco)
    expect(filtrarItensDelivery(itens, "", ["1"]).map((i) => i.produto_id)).toEqual([2, 3]);
  });

  it("respeita o limite de resultados", () => {
    expect(filtrarItensDelivery(itens, "", [], 1).map((i) => i.produto_id)).toEqual([1]);
  });

  it("é robusto a item sem produto/nome e a entrada não-array", () => {
    expect(filtrarItensDelivery([{ produto_id: 9 }], "x")).toEqual([]);
    expect(filtrarItensDelivery([{ produto_id: 9 }], "").map((i) => i.produto_id)).toEqual([9]);
    expect(filtrarItensDelivery(null, "x")).toEqual([]);
    expect(filtrarItensDelivery(undefined, "")).toEqual([]);
  });
});

describe("normalizarFaixaTaxa", () => {
  it("bairro: apara o nome e normaliza a taxa", () => {
    expect(normalizarFaixaTaxa({ tipo: "bairro", bairro: "  Centro  ", taxa: "5" })).toEqual({
      tipo: "bairro",
      bairro: "Centro",
      taxa: 5,
    });
  });

  it("cep: mantém só dígitos e corta em 8", () => {
    expect(
      normalizarFaixaTaxa({ tipo: "cep", cep_ini: "90.000-000", cep_fim: "90999999999", taxa: 8 })
    ).toEqual({ tipo: "cep", cep_ini: "90000000", cep_fim: "90999999", taxa: 8 });
  });

  it("taxa nunca fica negativa e default é bairro", () => {
    expect(normalizarFaixaTaxa({ taxa: -3 })).toEqual({ tipo: "bairro", bairro: "", taxa: 0 });
  });

  it("tipo desconhecido cai para bairro", () => {
    expect(normalizarFaixaTaxa({ tipo: "xpto", bairro: "X" }).tipo).toBe("bairro");
  });
});

describe("validarFaixa", () => {
  it("bairro válido precisa de nome", () => {
    expect(validarFaixa({ tipo: "bairro", bairro: "Centro", taxa: 5 })).toBe(true);
    expect(validarFaixa({ tipo: "bairro", bairro: "   ", taxa: 5 })).toBe(false);
  });

  it("cep exige 8 dígitos em cada ponta e ini <= fim", () => {
    expect(validarFaixa({ tipo: "cep", cep_ini: "90000000", cep_fim: "90999999", taxa: 5 })).toBe(true);
    expect(validarFaixa({ tipo: "cep", cep_ini: "9000000", cep_fim: "90999999", taxa: 5 })).toBe(false);
    expect(validarFaixa({ tipo: "cep", cep_ini: "90999999", cep_fim: "90000000", taxa: 5 })).toBe(false);
  });

  it("taxa 0 é válida (entrega grátis)", () => {
    expect(validarFaixa({ tipo: "bairro", bairro: "Centro", taxa: 0 })).toBe(true);
  });
});

describe("faixaResumo", () => {
  it("bairro com taxa", () => {
    expect(faixaResumo({ tipo: "bairro", bairro: "Centro", taxa: 5 })).toBe("Centro, R$ 5,00");
  });

  it("taxa 0 aparece como Grátis", () => {
    expect(faixaResumo({ tipo: "bairro", bairro: "Centro", taxa: 0 })).toBe("Centro, Grátis");
  });

  it("cep formata as duas pontas", () => {
    expect(faixaResumo({ tipo: "cep", cep_ini: "90000000", cep_fim: "90999999", taxa: 8 })).toBe(
      "CEP 90000-000 a 90999-999, R$ 8,00"
    );
  });
});

describe("sanitizarConfig", () => {
  it("normaliza tipos e números não-negativos", () => {
    const out = sanitizarConfig({
      aberto: 1,
      pedido_minimo: "20",
      tempo_preparo_min: "35.6",
      horario: { auto: true, abre: "8:00", fecha: "23:00", dias: [1, 1, 5] }, // formato legado migra p/ faixas
      faixas_taxa: [
        { tipo: "bairro", bairro: "Centro", taxa: 5 },
        { tipo: "bairro", bairro: "", taxa: 5 }, // inválida, cai fora
      ],
    });
    expect(out.aberto).toBe(true);
    expect(out.pedido_minimo).toBe(20);
    expect(out.tempo_preparo_min).toBe(36);
    expect(out.horario).toEqual({ auto: true, dias: [1, 5], faixas: [{ abre: "08:00", fecha: "23:00" }] });
    expect(out.faixas_taxa).toEqual([{ tipo: "bairro", bairro: "Centro", taxa: 5 }]);
  });

  it("defaults seguros quando vem vazio/undefined", () => {
    const out = sanitizarConfig(undefined);
    expect(out).toEqual({
      aberto: false,
      pedido_minimo: 0,
      tempo_preparo_min: 0,
      horario: { auto: false, dias: [], faixas: [] },
      faixas_taxa: [],
      origem_lat: null,
      origem_lng: null,
      endereco_origem: null,
      endereco_origem_bloqueado: false,
      permite_retirada: false,
      // Nasce desligado: é uma aba que se abre sozinha, e isso só pode
      // acontecer para quem pediu.
      whatsapp_no_aceite: false,
      // Nasce desligado: aceitar é decisão, e ninguém pediu para automatizá-la.
      aceite_automatico: false,
      // Nasce desligado: "acabou para entrega mas tem no balcão" é o dia a
      // dia, e ligar o espelho sozinho tiraria produto do ar sem ninguém
      // ter pedido.
      espelhar_desabilitado: false,
      // Nasce desligado: ligar sozinho publicaria na internet tudo o que
      // fosse cadastrado dali em diante, sem ninguém pedir.
      sincronizar_automatico: false,
      // Sem número, sem botão "Falar com a loja no WhatsApp" no cardápio.
      whatsapp_loja: null,
      agendar_dias: null,
      agendar_limite: null,
      dias_fechados: [],
    });
  });

  it("agendar com a loja fechada: só os três prazos, o resto é desligado", () => {
    for (const dias of [1, 3, 7]) expect(sanitizarConfig({ agendar_dias: dias }).agendar_dias).toBe(dias);
    for (const ruim of [0, 2, 30, "7", true, null, undefined]) expect(sanitizarConfig({ agendar_dias: ruim }).agendar_dias).toBeNull();
  });

  it("os dias em que a loja não abre: só períodos de datas, em ordem", () => {
    const natal = { de: "2027-12-25", ate: "2027-12-25" };
    const ferias = { de: "2027-07-01", ate: "2027-07-15" };
    expect(sanitizarConfig({ dias_fechados: [{ ...natal, nome: "x" }, null, { de: "25/12", ate: "25/12" }, ferias] }).dias_fechados).toEqual([ferias, natal]);
    expect(sanitizarConfig({}).dias_fechados).toEqual([]);
    // Gravar outra coisa não leva os dias junto.
    expect(Object.keys(sanitizarCamposConfig({ horario: {} }))).toEqual(["horario"]);
    // E o horário salvo nunca os leva escondidos dentro dele.
    expect(sanitizarConfig({ horario: { auto: true, dias: [1], faixas: [], fechados: [natal] } }).horario).not.toHaveProperty("fechados");
  });

  it("o limite por horário: só os números da tela, e o resto é sem limite", () => {
    for (const n of [1, 2, 3, 5, 10, 15, 20]) expect(sanitizarConfig({ agendar_limite: n }).agendar_limite).toBe(n);
    for (const ruim of [0, 4, -1, "5", true, null, undefined]) expect(sanitizarConfig({ agendar_limite: ruim }).agendar_limite).toBeNull();
  });

  it("horario inválido vira o agendamento desligado (forma completa)", () => {
    expect(sanitizarConfig({ horario: "qualquer coisa" }).horario).toEqual({
      auto: false, dias: [], faixas: [],
    });
  });

  it("guarda coordenadas de origem só quando são válidas", () => {
    expect(sanitizarConfig({ origem_lat: -30.03, origem_lng: -51.23 }).origem_lat).toBe(-30.03);
    expect(sanitizarConfig({ origem_lat: -30.03, origem_lng: -51.23 }).origem_lng).toBe(-51.23);
    // fora do intervalo ou não-numérico → null
    expect(sanitizarConfig({ origem_lat: 200, origem_lng: -51 }).origem_lat).toBe(null);
    expect(sanitizarConfig({ origem_lat: "x", origem_lng: "y" }).origem_lat).toBe(null);
  });

  it("cadeado do endereço vira boolean (default false)", () => {
    expect(sanitizarConfig({}).endereco_origem_bloqueado).toBe(false);
    expect(sanitizarConfig({ endereco_origem_bloqueado: true }).endereco_origem_bloqueado).toBe(true);
    // truthy/falsy do banco (1/0/null) são coeridos, nunca vazam como estão
    expect(sanitizarConfig({ endereco_origem_bloqueado: 1 }).endereco_origem_bloqueado).toBe(true);
    expect(sanitizarConfig({ endereco_origem_bloqueado: null }).endereco_origem_bloqueado).toBe(false);
  });

  it("guarda o endereço de origem em texto (trim) ou null", () => {
    expect(sanitizarConfig({ endereco_origem: "  Rua A, 10  " }).endereco_origem).toBe("Rua A, 10");
    expect(sanitizarConfig({ endereco_origem: "   " }).endereco_origem).toBe(null);
    expect(sanitizarConfig({ endereco_origem: 123 }).endereco_origem).toBe(null);
    expect(sanitizarConfig({}).endereco_origem).toBe(null);
  });

  it("ordena as faixas km do menor anel para o maior", () => {
    const out = sanitizarConfig({
      faixas_taxa: [
        { tipo: "km", km_ate: 8, taxa: 12 },
        { tipo: "km", km_ate: 2, taxa: 5 },
        { tipo: "km", km_ate: 5, taxa: 8 },
      ],
    });
    expect(out.faixas_taxa.map((f) => f.km_ate)).toEqual([2, 5, 8]);
  });
});

describe("faixa por km, normalizar/validar/resumo", () => {
  it("normaliza km_ate e taxa não-negativos", () => {
    expect(normalizarFaixaTaxa({ tipo: "km", km_ate: "3", taxa: "5,5" })).toEqual({
      tipo: "km",
      km_ate: 3,
      taxa: 0, // "5,5" não é número → 0 (a UI já converte vírgula antes)
    });
    expect(normalizarFaixaTaxa({ tipo: "km", km_ate: -2, taxa: 5 })).toEqual({
      tipo: "km",
      km_ate: 0,
      taxa: 5,
    });
  });

  it("faixa km só vale com raio > 0", () => {
    expect(validarFaixa({ tipo: "km", km_ate: 3, taxa: 8 })).toBe(true);
    expect(validarFaixa({ tipo: "km", km_ate: 0, taxa: 8 })).toBe(false);
  });

  it("resumo humano do anel", () => {
    expect(faixaResumo({ tipo: "km", km_ate: 3, taxa: 8 })).toBe("Até 3 km, R$ 8,00");
    expect(faixaResumo({ tipo: "km", km_ate: 2.5, taxa: 0 })).toBe("Até 2,5 km, Grátis");
  });
});

describe("formatarKm", () => {
  it("inteiro sem casas, fração com uma casa e vírgula", () => {
    expect(formatarKm(3)).toBe("3");
    expect(formatarKm(2.5)).toBe("2,5");
    expect(formatarKm(-1)).toBe("0");
  });
});

describe("distanciaKm (haversine)", () => {
  it("mesmo ponto → 0", () => {
    expect(distanciaKm(-30, -51, -30, -51)).toBe(0);
  });

  it("aproxima uma distância conhecida (~1,11 km por 0,01° de latitude)", () => {
    const d = distanciaKm(-30.0, -51.0, -30.01, -51.0);
    expect(d).toBeGreaterThan(1.0);
    expect(d).toBeLessThan(1.2);
  });

  it("coordenada inválida → null", () => {
    expect(distanciaKm("x", -51, -30, -51)).toBe(null);
    expect(distanciaKm(undefined, undefined, undefined, undefined)).toBe(null);
  });
});

describe("selecionarFaixaKm", () => {
  const aneis = [
    { tipo: "km", km_ate: 2, taxa: 5 },
    { tipo: "km", km_ate: 5, taxa: 8 },
    { tipo: "km", km_ate: 8, taxa: 12 },
  ];

  it("pega o menor anel que cobre a distância", () => {
    expect(selecionarFaixaKm(aneis, 1.5)).toEqual({ tipo: "km", km_ate: 2, taxa: 5 });
    expect(selecionarFaixaKm(aneis, 3)).toEqual({ tipo: "km", km_ate: 5, taxa: 8 });
    expect(selecionarFaixaKm(aneis, 5)).toEqual({ tipo: "km", km_ate: 5, taxa: 8 });
  });

  it("fora de todos os anéis → null (fora da área)", () => {
    expect(selecionarFaixaKm(aneis, 9)).toBe(null);
  });

  it("ignora faixas que não são km e ordena mesmo fora de ordem", () => {
    const mistura = [
      { tipo: "bairro", bairro: "Centro", taxa: 3 },
      { tipo: "km", km_ate: 5, taxa: 8 },
      { tipo: "km", km_ate: 2, taxa: 5 },
    ];
    expect(selecionarFaixaKm(mistura, 1)).toEqual({ tipo: "km", km_ate: 2, taxa: 5 });
  });

  it("distância inválida → null", () => {
    expect(selecionarFaixaKm(aneis, "abc")).toBe(null);
  });
});

describe("temFaixasKm", () => {
  it("detecta se há ao menos um anel km", () => {
    expect(temFaixasKm([{ tipo: "km", km_ate: 3, taxa: 5 }])).toBe(true);
    expect(temFaixasKm([{ tipo: "bairro", bairro: "Centro", taxa: 5 }])).toBe(false);
    expect(temFaixasKm([])).toBe(false);
  });
});

describe("formatarCep", () => {
  it("insere hífen só depois do 5º dígito", () => {
    expect(formatarCep("90000")).toBe("90000");
    expect(formatarCep("900000")).toBe("90000-0");
    expect(formatarCep("90.000-000")).toBe("90000-000");
  });
});

describe("formatarReais", () => {
  it("formata em pt-BR com R$ e vírgula", () => {
    expect(formatarReais(5)).toBe("R$ 5,00");
    expect(formatarReais(12.5)).toBe("R$ 12,50");
    expect(formatarReais("nan")).toBe("R$ 0,00");
  });
});

describe("alternarProdutoId", () => {
  it("adiciona o produto quando ainda não está vinculado", () => {
    expect(alternarProdutoId([1, 2], 3)).toEqual([1, 2, 3]);
  });

  it("remove o produto quando já está vinculado", () => {
    expect(alternarProdutoId([1, 2, 3], 2)).toEqual([1, 3]);
  });

  it("compara por String (bigint do banco vs. number da UI)", () => {
    expect(alternarProdutoId(["10", "20"], 10)).toEqual(["20"]);
    expect(alternarProdutoId([10, 20], "10")).toEqual([20]);
  });

  it("não muta a lista original", () => {
    const ids = [1, 2];
    const fora = alternarProdutoId(ids, 3);
    expect(ids).toEqual([1, 2]);
    expect(fora).not.toBe(ids);
  });

  it("trata entrada não-array como lista vazia", () => {
    expect(alternarProdutoId(undefined, 5)).toEqual([5]);
    expect(alternarProdutoId(null, 5)).toEqual([5]);
  });
});

describe("subgrupoCriaCiclo (barra aninhamento que fecharia laço)", () => {
  // Biblioteca: a → b → c (a contém b, b contém c).
  const biblioteca = [
    { id: "a", subgrupoIds: ["b"] },
    { id: "b", subgrupoIds: ["c"] },
    { id: "c", subgrupoIds: [] },
  ];

  it("auto-vínculo direto (pai === filho) cria ciclo", () => {
    expect(subgrupoCriaCiclo(biblioteca, "a", "a")).toBe(true);
  });

  it("ciclo indireto: anexar 'a' dentro de 'c' fecharia a→b→c→a", () => {
    expect(subgrupoCriaCiclo(biblioteca, "c", "a")).toBe(true);
  });

  it("anexar um grupo folha ('c') em outro ('a') não cria ciclo", () => {
    expect(subgrupoCriaCiclo(biblioteca, "a", "c")).toBe(false);
  });

  it("grupos independentes não criam ciclo", () => {
    const solta = [{ id: "x", subgrupoIds: [] }, { id: "y", subgrupoIds: [] }];
    expect(subgrupoCriaCiclo(solta, "x", "y")).toBe(false);
  });

  it("ids ausentes ou nulos não quebram nem acusam ciclo", () => {
    expect(subgrupoCriaCiclo(biblioteca, null, "a")).toBe(false);
    expect(subgrupoCriaCiclo(biblioteca, "a", null)).toBe(false);
    expect(subgrupoCriaCiclo([], "a", "b")).toBe(false);
  });

  it("compara por String (uuid do banco em tipos mistos)", () => {
    const b = [{ id: 1, subgrupoIds: [2] }, { id: 2, subgrupoIds: [] }];
    expect(subgrupoCriaCiclo(b, "2", "1")).toBe(true);
  });
});

describe("importarProdutosDelivery — escolher o que entra", () => {
  // O botão trazia TODOS de uma vez. Num cardápio de cem itens, publicar
  // dez obrigava a importar cem e sair removendo um a um, cada remoção
  // com confirmação. Agora a tela manda a lista escolhida.
  const vendavel = (id, extra) => ({ id, category: "Lanches", price: 10, ...extra });

  /** Os produto_id que foram parar no insert. */
  function idsInseridos() {
    const c = supabase.calls.find((x) => x.table === "produto_delivery" && x.method === "insert");
    return (c?.args?.[0] ?? []).map((l) => l.produto_id);
  }

  beforeEach(() => {
    supabase.reset();
    supabase.setTableHandler("produto_delivery", ({ method }) =>
      method === "insert" ? { data: [{ id: "a" }], error: null } : undefined,
    );
  });

  it("sem lista, importa tudo o que falta — o comportamento de sempre", async () => {
    const products = [vendavel(1), vendavel(2), vendavel(3)];
    const { data } = await importarProdutosDelivery(products, []);
    expect(idsInseridos()).toEqual([1, 2, 3]);
    expect(data.importados).toBe(1); // o que o mock devolveu
  });

  it("com lista, só os escolhidos entram", async () => {
    const products = [vendavel(1), vendavel(2), vendavel(3)];
    await importarProdutosDelivery(products, [], [1, 3]);
    expect(idsInseridos()).toEqual([1, 3]);
  });

  it("id como texto casa com id numérico — é como a tela devolve o checkbox", async () => {
    await importarProdutosDelivery([vendavel(7), vendavel(8)], [], ["7"]);
    expect(idsInseridos()).toEqual([7]);
  });

  it("escolher um insumo não o publica: o filtro do que é vendável vem antes", async () => {
    // A tela não oferece insumo, mas se um id chegar por qualquer caminho
    // ele não pode entrar pela porta dos fundos — publicar farinha de
    // trigo na vitrine foi achado crítico de auditoria.
    const products = [vendavel(1), { id: 2, category: "Insumo", price: 30 }];
    await importarProdutosDelivery(products, [], [1, 2]);
    expect(idsInseridos()).toEqual([1]);
  });

  it("escolher quem já está publicado não duplica", async () => {
    const products = [vendavel(1), vendavel(2)];
    await importarProdutosDelivery(products, [{ produto_id: 1 }], [1, 2]);
    expect(idsInseridos()).toEqual([2]);
  });

  it("lista vazia não grava nada", async () => {
    const { data } = await importarProdutosDelivery([vendavel(1)], [], []);
    expect(data.importados).toBe(0);
    expect(supabase.calls.some((c) => c.method === "insert")).toBe(false);
  });
});

// Rodada 197, achado C11 da varredura de 2026-12-17. Cada tela do delivery
// segurava uma cópia da linha de config_delivery e gravava a linha INTEIRA a
// partir dela: fechar a loja no topo devolvia a taxa antiga, e salvar o pedido
// mínimo na aba Entrega reabria a loja. A gravação passou a levar só o que a
// tela mudou.
describe("sanitizarCamposConfig, só os campos enviados (C11)", () => {
  it("devolve só as chaves que vieram, já sanitizadas", () => {
    expect(sanitizarCamposConfig({ aberto: 1 })).toEqual({ aberto: true });
    expect(sanitizarCamposConfig({ pedido_minimo: "25", tempo_preparo_min: "35.6" })).toEqual({
      pedido_minimo: 25,
      tempo_preparo_min: 36,
    });
  });

  it("aplica a mesma limpeza da configuração completa nas faixas e no horário", () => {
    const out = sanitizarCamposConfig({
      faixas_taxa: [
        { tipo: "bairro", bairro: "Centro", taxa: 5, uid: "x1" },
        { tipo: "bairro", bairro: "", taxa: 5 },
      ],
      horario: { auto: true, dias: [1, 1, 5], faixas: [{ abre: "8:00", fecha: "23:00", uid: "h1" }] },
    });
    expect(out).toEqual({
      faixas_taxa: [{ tipo: "bairro", bairro: "Centro", taxa: 5 }],
      horario: { auto: true, dias: [1, 5], faixas: [{ abre: "08:00", fecha: "23:00" }] },
    });
  });

  it("campo que a tabela não conhece não passa", () => {
    expect(
      sanitizarCamposConfig({ aberto: false, tenant_id: "outro", updated_at: "ontem", fuso: "UTC", qualquer: 1 }),
    ).toEqual({ aberto: false });
  });

  it("campo enviado como vazio vira o valor seguro dele, e não some", () => {
    expect(sanitizarCamposConfig({ endereco_origem: "   " })).toEqual({ endereco_origem: null });
    expect(sanitizarCamposConfig({ pedido_minimo: "" })).toEqual({ pedido_minimo: 0 });
  });

  it("nada enviado, nada a gravar", () => {
    expect(sanitizarCamposConfig({})).toEqual({});
    expect(sanitizarCamposConfig(undefined)).toEqual({});
    expect(sanitizarCamposConfig(null)).toEqual({});
  });
});

describe("atualizarConfigDelivery, grava só o que mudou (C11)", () => {
  const escrita = () => supabase.calls.find((c) => c.table === "config_delivery" && c.method === "upsert");

  beforeEach(() => {
    supabase.reset();
    supabase.setTableHandler("config_delivery", ({ method, args }) =>
      method === "upsert" ? { data: { ...args[0] }, error: null } : undefined,
    );
  });

  it("manda ao banco só o estabelecimento, os campos pedidos e a hora da gravação", async () => {
    const { error } = await atualizarConfigDelivery("t1", { aberto: false });
    expect(error).toBeNull();
    const [corpo, opcoes] = escrita().args;
    expect(Object.keys(corpo).sort()).toEqual(["aberto", "tenant_id", "updated_at"]);
    expect(corpo.tenant_id).toBe("t1");
    expect(corpo.aberto).toBe(false);
    // Uma linha por estabelecimento: a chave do conflito é o tenant.
    expect(opcoes).toEqual({ onConflict: "tenant_id" });
  });

  it("não leva o aberto de uma cópia quando a tela só mexeu no pedido mínimo", async () => {
    await atualizarConfigDelivery("t1", { pedido_minimo: "25" });
    const [corpo] = escrita().args;
    expect(corpo).not.toHaveProperty("aberto");
    expect(corpo).not.toHaveProperty("faixas_taxa");
    expect(corpo.pedido_minimo).toBe(25);
  });

  it("um tenant_id dentro dos campos não troca o estabelecimento gravado", async () => {
    await atualizarConfigDelivery("t1", { aberto: true, tenant_id: "outro" });
    expect(escrita().args[0].tenant_id).toBe("t1");
  });

  it("devolve a linha como ficou no banco, lida com colunas nomeadas", async () => {
    await atualizarConfigDelivery("t1", { aberto: true });
    const leitura = supabase.calls.find((c) => c.table === "config_delivery" && c.method === "select");
    expect(leitura.args[0]).toMatch(/\baberto\b/);
    expect(leitura.args[0]).toMatch(/\bfaixas_taxa\b/);
    expect(leitura.args[0]).not.toContain("*");
  });

  it("sem estabelecimento não grava nada", async () => {
    const { error } = await atualizarConfigDelivery(null, { aberto: true });
    expect(error).toBeTruthy();
    expect(escrita()).toBeUndefined();
  });

  it("sem campo conhecido não grava nada", async () => {
    const { error } = await atualizarConfigDelivery("t1", { qualquer: 1 });
    expect(error).toBeTruthy();
    expect(escrita()).toBeUndefined();
  });

  it("a gravação da linha inteira não existe mais para nenhuma tela usar", () => {
    expect(deliveryAdmin).not.toHaveProperty("salvarConfigDelivery");
  });
});

// TD032, Rodada 202. As faixas de taxa são uma lista numa coluna só. A tela
// mandava a lista inteira da cópia lida ao abrir a aba, e a faixa que outro
// aparelho pôs ou tirou depois disso se perdia. A mudança passa a ser aplicada
// sobre a lista que o banco tem na hora.
describe("aplicarMudancaDeFaixa, uma faixa sobre a lista do banco (TD032)", () => {
  const CENTRO = { tipo: "bairro", bairro: "Centro", taxa: 5 };
  const JARDIM = { tipo: "bairro", bairro: "Jardim", taxa: 8 };
  const VILA = { tipo: "bairro", bairro: "Vila", taxa: 6 };

  it("adicionar põe a faixa no fim da lista recebida", () => {
    expect(aplicarMudancaDeFaixa([CENTRO, VILA], { acao: "adicionar", faixa: JARDIM })).toEqual([CENTRO, VILA, JARDIM]);
  });

  it("adicionar numa lista que ainda não existe começa uma", () => {
    expect(aplicarMudancaDeFaixa(undefined, { acao: "adicionar", faixa: JARDIM })).toEqual([JARDIM]);
  });

  it("adicionar uma faixa incompleta não muda nada", () => {
    expect(aplicarMudancaDeFaixa([CENTRO], { acao: "adicionar", faixa: { tipo: "bairro", bairro: " ", taxa: 5 } })).toBeNull();
  });

  it("remover tira a faixa de mesmo conteúdo, sem olhar a chave da tela", () => {
    // O `uid` nasce a cada leitura (TD015) e não vai ao banco: a lista lida
    // agora não tem o `uid` da cópia que a tela mostra.
    const naTela = { ...CENTRO, uid: "uid-da-tela" };
    expect(aplicarMudancaDeFaixa([CENTRO, VILA, JARDIM], { acao: "remover", faixa: naTela })).toEqual([VILA, JARDIM]);
  });

  it("remover reconhece a faixa pelo conteúdo normalizado, como ela foi gravada", () => {
    const gravada = { tipo: "cep", cep_ini: "90000000", cep_fim: "90999999", taxa: 7 };
    const naTela = { tipo: "cep", cep_ini: "90000-000", cep_fim: "90999-999", taxa: "7" };
    expect(aplicarMudancaDeFaixa([gravada, CENTRO], { acao: "remover", faixa: naTela })).toEqual([CENTRO]);
  });

  it("remover tira uma só quando há duas iguais", () => {
    expect(aplicarMudancaDeFaixa([CENTRO, CENTRO], { acao: "remover", faixa: CENTRO })).toEqual([CENTRO]);
  });

  it("a mesma faixa com outra taxa é outra faixa", () => {
    expect(aplicarMudancaDeFaixa([{ ...CENTRO, taxa: 9 }], { acao: "remover", faixa: CENTRO })).toBeNull();
  });

  it("remover a faixa que já não está na lista não muda nada", () => {
    expect(aplicarMudancaDeFaixa([VILA], { acao: "remover", faixa: CENTRO })).toBeNull();
  });

  it("ação desconhecida ou sem faixa não muda nada", () => {
    expect(aplicarMudancaDeFaixa([CENTRO], { acao: "trocar", faixa: CENTRO })).toBeNull();
    expect(aplicarMudancaDeFaixa([CENTRO], { acao: "remover" })).toBeNull();
    expect(aplicarMudancaDeFaixa([CENTRO], null)).toBeNull();
  });

  it("não mexe na lista recebida", () => {
    const lida = [CENTRO, VILA];
    aplicarMudancaDeFaixa(lida, { acao: "remover", faixa: CENTRO });
    aplicarMudancaDeFaixa(lida, { acao: "adicionar", faixa: JARDIM });
    expect(lida).toEqual([CENTRO, VILA]);
  });
});

describe("mudarFaixaDeTaxa, relê a lista antes de gravar (TD032)", () => {
  const CENTRO = { tipo: "bairro", bairro: "Centro", taxa: 5 };
  const JARDIM = { tipo: "bairro", bairro: "Jardim", taxa: 8 };
  const VILA = { tipo: "bairro", bairro: "Vila", taxa: 6 };

  beforeEach(() => {
    supabase.reset();
  });

  it("adiciona sobre a lista que o banco tem agora e grava só a coluna das faixas", async () => {
    // O banco já tem a Vila, que outro aparelho pôs depois da cópia da tela.
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, faixas_taxa: [CENTRO, VILA] });

    const { data, error, mudou } = await mudarFaixaDeTaxa("t1", { acao: "adicionar", faixa: JARDIM });

    expect(error).toBeNull();
    expect(mudou).toBe(true);
    expect(banco.linha.faixas_taxa).toEqual([CENTRO, VILA, JARDIM]);
    expect(banco.escritas).toHaveLength(1);
    expect(Object.keys(banco.escritas[0]).sort()).toEqual(["faixas_taxa", "tenant_id", "updated_at"]);
    expect(data.faixas_taxa).toEqual([CENTRO, VILA, JARDIM]);
  });

  it("remove sobre a lista que o banco tem agora", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", faixas_taxa: [CENTRO, JARDIM, VILA] });

    const { error, mudou } = await mudarFaixaDeTaxa("t1", { acao: "remover", faixa: { ...CENTRO, uid: "x" } });

    expect(error).toBeNull();
    expect(mudou).toBe(true);
    expect(banco.linha.faixas_taxa).toEqual([JARDIM, VILA]);
  });

  it("estabelecimento sem a linha ainda ganha a primeira faixa", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, null);

    const { error } = await mudarFaixaDeTaxa("t1", { acao: "adicionar", faixa: CENTRO });

    expect(error).toBeNull();
    expect(banco.linha.faixas_taxa).toEqual([CENTRO]);
    expect(banco.linha.tenant_id).toBe("t1");
  });

  it("leitura que falha não grava", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", faixas_taxa: [CENTRO] });
    banco.erroDeLeitura = { message: "sem rede" };

    const { data, error, mudou } = await mudarFaixaDeTaxa("t1", { acao: "adicionar", faixa: JARDIM });

    expect(error).toEqual({ message: "sem rede" });
    expect(data).toBeNull();
    expect(mudou).toBe(false);
    expect(banco.escritas).toHaveLength(0);
  });

  it("remover a faixa que já saiu do banco não grava e devolve a linha lida", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", faixas_taxa: [VILA] });

    const { data, error, mudou } = await mudarFaixaDeTaxa("t1", { acao: "remover", faixa: CENTRO });

    expect(error).toBeNull();
    expect(mudou).toBe(false);
    expect(data.faixas_taxa).toEqual([VILA]);
    expect(banco.escritas).toHaveLength(0);
  });

  it("sem estabelecimento não lê nem grava", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", faixas_taxa: [CENTRO] });

    const { error, mudou } = await mudarFaixaDeTaxa(null, { acao: "adicionar", faixa: JARDIM });

    expect(error).toBeTruthy();
    expect(mudou).toBe(false);
    expect(supabase.calls.filter((c) => c.table === "config_delivery")).toHaveLength(0);
    expect(banco.escritas).toHaveLength(0);
  });
});
