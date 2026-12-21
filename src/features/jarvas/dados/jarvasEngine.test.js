// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const jarvas = vi.hoisted(() => ({
  buscarAvisosParaRepeticao: vi.fn(),
  registrarInsight: vi.fn(),
  atualizarAviso: vi.fn(),
  encerrarAvisos: vi.fn(),
}));
vi.mock("./jarvas", () => jarvas);
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { supabase } from "@/lib/supabase";
import {
  regraEstoque,
  regraDivergenciaCaixa,
  regraPrevisaoRuptura,
  regraResumoDaSemana,
  regraContasVencidas,
  regraCancelamentos,
  criarGravador,
  lerEstoqueControlado,
  executarAnaliseJarvas,
} from "./jarvasEngine";
import { CHAVE_CONVITE, TETO_DO_DETALHE, TETO_DE_ITENS, semanaISO } from "@/features/jarvas/regras/avisosJarvas";
import { hojeLocalISO, diaLocalISO } from "@/utils/datas";

const DIA = 24 * 60 * 60 * 1000;
const dias = (n) => new Date(Date.now() - n * DIA).toISOString();

/** O gravador de mentira: guarda o que cada regra quis avisar. */
function gravadorDeTeste() {
  const g = {
    aviso: vi.fn(async () => ({ acao: "inserir" })),
    semSituacao: vi.fn(async () => {}),
    semSituacaoNas: vi.fn(async () => {}),
    semAbertosDaFamilia: vi.fn(async () => {}),
  };
  g.chaves = () => g.aviso.mock.calls.map(([c]) => c.chave);
  g.de = (chave) => g.aviso.mock.calls.map(([c]) => c).find((c) => c.chave === chave);
  return g;
}

const controle = (ids, subprodutos = []) => ({ produtos: new Set(ids.map(String)), subprodutos });

beforeEach(() => {
  vi.clearAllMocks();
  supabase.reset();
  jarvas.buscarAvisosParaRepeticao.mockResolvedValue({ data: [], error: null });
  jarvas.registrarInsight.mockResolvedValue({ data: { id: "novo" }, error: null });
  jarvas.atualizarAviso.mockResolvedValue({ data: [], error: null });
  jarvas.encerrarAvisos.mockResolvedValue({ data: [], error: null });
  localStorage.clear();
});

describe("regraEstoque: só o que é controlado entra (M-1)", () => {
  it("o defeito: produto que ninguém nunca contou, com a linha zerada que a venda criou, não vira ruptura", async () => {
    const g = gravadorDeTeste();
    await regraEstoque({
      products: [{ id: 1, name: "Pizza", active: true }, { id: 2, name: "Suco", active: true }],
      estoque: { 1: 0, 2: 0 },
      estoqueMinimos: { 1: 10, 2: 10 },
      controle: controle([]),
      gravar: g,
    });
    expect(g.chaves()).not.toContain("estoque:ruptura");
    expect(g.chaves()).not.toContain("estoque:baixo");
  });

  it("sem nenhum produto controlado, o Jarvas convida a começar, em vez do alerta vermelho", async () => {
    const g = gravadorDeTeste();
    await regraEstoque({
      products: [{ id: 1, name: "Pizza", active: true }, { id: 2, name: "Suco", active: true }],
      estoque: { 1: 0, 2: 0 },
      estoqueMinimos: {},
      controle: controle([]),
      gravar: g,
    });
    const convite = g.de(CHAVE_CONVITE);
    expect(convite).toMatchObject({ tipo: "sugestao", severidade: "info", modulo: "estoque", visibilidade: "estrategico" });
    expect(convite.titulo).toBe("Comece a acompanhar o estoque");
    expect(convite.descricao).toContain("contagem");
    expect(convite.acao).toMatchObject({ tipo: "abrir_estoque" });
    expect(g.semSituacao).toHaveBeenCalledWith("estoque:ruptura");
    expect(g.semSituacao).toHaveBeenCalledWith("estoque:baixo");
  });

  it("o convite conta os produtos que têm saldo na tela mas nunca passaram por contagem", async () => {
    const g = gravadorDeTeste();
    await regraEstoque({
      products: [{ id: 1, name: "Pizza" }, { id: 2, name: "Suco" }, { id: 3, name: "Água" }],
      estoque: { 1: 4, 2: 0, 3: 7 },
      estoqueMinimos: {},
      controle: controle([]),
      gravar: g,
    });
    expect(g.de(CHAVE_CONVITE).descricao).toContain("2 produtos têm saldo na tela sem contagem registrada");
  });

  it("com um produto só, a frase do convite fala dele no singular", async () => {
    const g = gravadorDeTeste();
    await regraEstoque({ products: [{ id: 1, name: "Pizza" }], estoque: { 1: 0 }, estoqueMinimos: {}, controle: controle([]), gravar: g });
    expect(g.de(CHAVE_CONVITE).descricao).toMatch(/^O seu produto não tem entrada, contagem ou importação/);
  });

  it("sem produto ativo nenhum, não há o que convidar", async () => {
    const g = gravadorDeTeste();
    await regraEstoque({ products: [], estoque: {}, estoqueMinimos: {}, controle: controle([]), gravar: g });
    expect(g.aviso).not.toHaveBeenCalled();
  });

  it("produto controlado zerado vira um aviso de ruptura com chave estável, sem o dia", async () => {
    const g = gravadorDeTeste();
    await regraEstoque({
      products: [{ id: 1, name: "Suco", active: true }],
      estoque: { 1: 0 },
      estoqueMinimos: {},
      controle: controle([1]),
      gravar: g,
    });
    expect(g.de("estoque:ruptura")).toMatchObject({
      tipo: "alerta", severidade: "danger", modulo: "estoque", visibilidade: "operacional",
      titulo: "Sem estoque: Suco", itens: ["p:1"],
    });
    expect(g.semSituacao).toHaveBeenCalledWith(CHAVE_CONVITE);
  });

  it("M-11: saldo negativo é ruptura, como na regra única do estoque", async () => {
    const g = gravadorDeTeste();
    await regraEstoque({
      products: [{ id: 1, name: "Suco" }],
      estoque: { 1: -3 },
      estoqueMinimos: { 1: 5 },
      controle: controle([1]),
      gravar: g,
    });
    expect(g.de("estoque:ruptura").itens).toEqual(["p:1"]);
  });

  it("abaixo do mínimo cadastrado vira estoque baixo, com o saldo e o mínimo no texto", async () => {
    const g = gravadorDeTeste();
    await regraEstoque({
      products: [{ id: 2, name: "Guaraná", active: true }],
      estoque: { 2: 3 },
      estoqueMinimos: { 2: 5 },
      controle: controle([2]),
      gravar: g,
    });
    const baixo = g.de("estoque:baixo");
    expect(baixo).toMatchObject({ tipo: "sugestao", severidade: "warning", titulo: "Estoque baixo: Guaraná" });
    expect(baixo.descricao).toContain("Guaraná (3 de 5)");
    expect(g.semSituacao).toHaveBeenCalledWith("estoque:ruptura");
  });

  it("acima do mínimo, nada a avisar, e os avisos abertos de estoque se encerram", async () => {
    const g = gravadorDeTeste();
    await regraEstoque({
      products: [{ id: 3, name: "Água" }],
      estoque: { 3: 20 },
      estoqueMinimos: { 3: 5 },
      controle: controle([3]),
      gravar: g,
    });
    expect(g.chaves()).toEqual([]);
    expect(g.semSituacao).toHaveBeenCalledWith("estoque:ruptura");
    expect(g.semSituacao).toHaveBeenCalledWith("estoque:baixo");
  });

  it("produto inativo não está à venda: faltar não é problema", async () => {
    const g = gravadorDeTeste();
    await regraEstoque({
      products: [{ id: 1, name: "Suco", active: false }],
      estoque: { 1: 0 },
      estoqueMinimos: {},
      controle: controle([1]),
      gravar: g,
    });
    expect(g.chaves()).not.toContain("estoque:ruptura");
  });

  it("só os controlados entram na lista, os outros ficam de fora mesmo zerados", async () => {
    const g = gravadorDeTeste();
    await regraEstoque({
      products: [{ id: 1, name: "Coca" }, { id: 2, name: "Prato do dia" }],
      estoque: { 1: 0, 2: 0 },
      estoqueMinimos: {},
      controle: controle([1]),
      gravar: g,
    });
    expect(g.de("estoque:ruptura").itens).toEqual(["p:1"]);
    expect(g.de("estoque:ruptura").descricao).not.toContain("Prato do dia");
  });

  it("M-11: subproduto que controla estoque entra na conta", async () => {
    const g = gravadorDeTeste();
    await regraEstoque({
      products: [{ id: 1, name: "Coca" }],
      estoque: { 1: 20 },
      estoqueMinimos: { 1: 5 },
      controle: controle([1], [{ id: "s-1", nome: "Batata", quantidade: 0, minimo: 5 }, { id: "s-2", nome: "Molho", quantidade: 2, minimo: 5 }]),
      gravar: g,
    });
    expect(g.de("estoque:ruptura")).toMatchObject({ titulo: "Sem estoque: Batata", itens: ["s:s-1"] });
    expect(g.de("estoque:baixo").itens).toEqual(["s:s-2"]);
  });

  it("M-6: com muitos produtos, o aviso guarda o detalhe com teto e o total, e a descrição corta a lista", async () => {
    const g = gravadorDeTeste();
    const products = Array.from({ length: 273 }, (_, i) => ({ id: i + 1, name: `Produto ${i + 1}` }));
    const estoque = Object.fromEntries(products.map((p) => [p.id, 0]));
    await regraEstoque({ products, estoque, estoqueMinimos: {}, controle: controle(products.map((p) => p.id)), gravar: g });
    const ruptura = g.de("estoque:ruptura");
    expect(ruptura.titulo).toBe("Sem estoque: 273 produtos");
    expect(ruptura.dados.total).toBe(273);
    expect(ruptura.dados.produtos).toHaveLength(TETO_DO_DETALHE);
    expect(ruptura.itens).toHaveLength(TETO_DE_ITENS);
    expect(ruptura.descricao).toContain("e mais 263");
    expect(ruptura.acao.params).toEqual({});
  });

  it("sem saber o que é controlado (leitura falhou), não avisa nem encerra nada", async () => {
    const g = gravadorDeTeste();
    await regraEstoque({ products: [{ id: 1, name: "Suco" }], estoque: { 1: 0 }, estoqueMinimos: {}, controle: null, gravar: g });
    expect(g.aviso).not.toHaveBeenCalled();
    expect(g.semSituacao).not.toHaveBeenCalled();
  });

  it("sem os saldos carregados, não inventa ruptura nem encerra a que existe", async () => {
    const g = gravadorDeTeste();
    await regraEstoque({ products: [{ id: 1, name: "Suco" }], estoque: {}, estoqueMinimos: {}, controle: controle([1]), gravar: g });
    expect(g.chaves()).not.toContain("estoque:ruptura");
    expect(g.semSituacao).not.toHaveBeenCalledWith("estoque:ruptura");
  });
});

describe("regraDivergenciaCaixa", () => {
  const fech = (id, campos) => ({ id, at: dias(1), user: "Carla", totalVendas: 100, totalConferido: 100, ...campos });

  it("diferença até R$ 1 não gera aviso", async () => {
    const g = gravadorDeTeste();
    await regraDivergenciaCaixa({ fechamentos: [fech(1, { totalConferido: 100.5 })], gravar: g });
    expect(g.aviso).not.toHaveBeenCalled();
  });

  it("falta acima de R$ 1 diz quanto, de quem e qual a ação", async () => {
    const g = gravadorDeTeste();
    await regraDivergenciaCaixa({ fechamentos: [fech(2, { totalConferido: 90 })], gravar: g });
    const aviso = g.de("caixa:divergencia:2");
    expect(aviso).toMatchObject({ tipo: "alerta", severidade: "warning", visibilidade: "estrategico", titulo: "Falta de R$ 10,00 no fechamento do caixa" });
    expect(aviso.descricao).toContain("Carla");
    expect(aviso.descricao).toContain("R$ 100,00");
    expect(aviso.descricao).toContain("R$ 90,00");
    expect(aviso.dados).toMatchObject({ fechamento_id: 2, totalEsperado: 100, totalConferido: 90, operador: "Carla" });
  });

  it("acima de R$ 50 é grave", async () => {
    const g = gravadorDeTeste();
    await regraDivergenciaCaixa({ fechamentos: [fech(3, { totalConferido: 200 })], gravar: g });
    expect(g.de("caixa:divergencia:3")).toMatchObject({ severidade: "danger", titulo: "Sobra de R$ 100,00 no fechamento do caixa" });
  });

  it("Run 1, fechamento com fiado não gera aviso de falta", async () => {
    const g = gravadorDeTeste();
    await regraDivergenciaCaixa({ fechamentos: [fech(10, { totalVendas: 70, totalEsperado: 50, fundo: 0, totalConferido: 50 })], gravar: g });
    expect(g.aviso).not.toHaveBeenCalled();
  });

  it("crítico 8: o fundo de caixa dentro do conferido não conta como sobra", async () => {
    const g = gravadorDeTeste();
    await regraDivergenciaCaixa({ fechamentos: [fech(5, { totalConferido: 150, fundo: 50 })], gravar: g });
    expect(g.aviso).not.toHaveBeenCalled();
  });

  it("M-12: todos os fechamentos da última semana são avaliados, cada um com a sua chave", async () => {
    const g = gravadorDeTeste();
    await regraDivergenciaCaixa({
      fechamentos: [fech(21, { totalConferido: 95 }), fech(20, { at: dias(3), totalConferido: 80 }), fech(19, { at: dias(9), totalConferido: 10 })],
      gravar: g,
    });
    expect(g.chaves().filter((c) => c.startsWith("caixa:divergencia:"))).toEqual(["caixa:divergencia:21", "caixa:divergencia:20"]);
  });

  it("M-12: três fechamentos com diferença do mesmo operador em 30 dias viram um aviso de recorrência", async () => {
    const g = gravadorDeTeste();
    await regraDivergenciaCaixa({
      fechamentos: [
        fech(31, { at: dias(10), totalConferido: 90 }),
        fech(32, { at: dias(15), totalConferido: 95 }),
        fech(33, { at: dias(25), totalConferido: 104 }),
        fech(34, { at: dias(20), user: "Beto", totalConferido: 50 }),
      ],
      gravar: g,
    });
    const rec = g.de("caixa:divergencia_recorrente:Carla");
    expect(rec).toMatchObject({ severidade: "warning", visibilidade: "estrategico", itens: ["f:33", "f:32", "f:31"] });
    expect(rec.titulo).toBe("Diferença no caixa de Carla em 3 fechamentos");
    expect(rec.descricao).toContain("falta de R$ 15,00");
    expect(rec.descricao).toContain("sobra de R$ 4,00");
    expect(g.chaves()).not.toContain("caixa:divergencia_recorrente:Beto");
    expect(g.semAbertosDaFamilia).toHaveBeenCalledWith("caixa:divergencia_recorrente:", ["caixa:divergencia_recorrente:Carla"]);
  });
});

describe("regraPrevisaoRuptura", () => {
  it("consumo que esgota o controlado em até 3 dias gera previsão com chave estável", async () => {
    const g = gravadorDeTeste();
    await regraPrevisaoRuptura({
      products: [{ id: 1, name: "Suco" }],
      estoque: { 1: 3 },
      controle: controle([1]),
      sales: [{ at: dias(1), items: [{ id: 1, qty: 28 }] }],
      gravar: g,
    });
    expect(g.de("estoque:previsao_ruptura")).toMatchObject({ tipo: "sugestao", severidade: "warning", itens: ["p:1"] });
  });

  it("M-1: produto que não controla estoque não entra na previsão", async () => {
    const g = gravadorDeTeste();
    await regraPrevisaoRuptura({
      products: [{ id: 1, name: "Suco" }],
      estoque: { 1: 3 },
      controle: controle([]),
      sales: [{ at: dias(1), items: [{ id: 1, qty: 28 }] }],
      gravar: g,
    });
    expect(g.aviso).not.toHaveBeenCalled();
  });

  it("M-5: venda cancelada não conta no ritmo de consumo", async () => {
    const g = gravadorDeTeste();
    await regraPrevisaoRuptura({
      products: [{ id: 1, name: "Suco" }],
      estoque: { 1: 5 },
      controle: controle([1]),
      sales: [{ at: dias(1), cancelada: true, items: [{ id: 1, qty: 50 }] }],
      gravar: g,
    });
    expect(g.aviso).not.toHaveBeenCalled();
    expect(g.semSituacao).toHaveBeenCalledWith("estoque:previsao_ruptura");
  });

  it("M-11: o consumo é convertido para a unidade do estoque antes de comparar com o saldo", async () => {
    const g = gravadorDeTeste();
    // 28 doses em 14 dias, 0,5 unidade de estoque por dose: 1 unidade por dia.
    // Saldo 5 dura 5 dias. Sem a conversão seriam 2 por dia e 2,5 dias.
    await regraPrevisaoRuptura({
      products: [{ id: 1, name: "Whisky", fator_consumo_estoque: 0.5 }],
      estoque: { 1: 5 },
      controle: controle([1]),
      sales: [{ at: dias(1), items: [{ id: 1, qty: 28 }] }],
      gravar: g,
    });
    expect(g.aviso).not.toHaveBeenCalled();
  });

  it("estoque folgado e produto sem venda não geram previsão", async () => {
    const g = gravadorDeTeste();
    await regraPrevisaoRuptura({
      products: [{ id: 1, name: "Suco" }, { id: 2, name: "Água" }],
      estoque: { 1: 1000, 2: 5 },
      controle: controle([1, 2]),
      sales: [{ at: dias(1), items: [{ id: 1, qty: 28 }] }],
      gravar: g,
    });
    expect(g.aviso).not.toHaveBeenCalled();
  });
});

describe("regraResumoDaSemana (M-9, M-7, M-5)", () => {
  it("alta, queda e previsão viram UM resumo da semana, com a chave da semana", async () => {
    const g = gravadorDeTeste();
    await regraResumoDaSemana({
      sales: [
        { at: dias(1), total: 300, items: [{ name: "Hambúrguer", qty: 14 }, { name: "Salada", qty: 6 }] },
        { at: dias(10), total: 200, items: [{ name: "Hambúrguer", qty: 10 }, { name: "Salada", qty: 10 }] },
        { at: dias(16), total: 100, items: [] },
      ],
      gravar: g,
    });
    expect(g.aviso).toHaveBeenCalledTimes(1);
    const resumo = g.aviso.mock.calls[0][0];
    expect(resumo.chave).toBe(`resumo:semana:${semanaISO(hojeLocalISO())}`);
    expect(resumo).toMatchObject({ tipo: "insight", severidade: "info", visibilidade: "estrategico", titulo: "Resumo da semana" });
    expect(resumo.descricao).toContain("Em alta: Hambúrguer");
    expect(resumo.descricao).toContain("Em queda: Salada");
    expect(resumo.descricao).toContain("Faturamento previsto para esta semana");
  });

  it("M-5: venda cancelada não faz produto aparecer em alta", async () => {
    const g = gravadorDeTeste();
    await regraResumoDaSemana({
      sales: [
        { at: dias(1), cancelada: true, items: [{ name: "Pizza", qty: 20 }] },
        { at: dias(1), items: [{ name: "Pizza", qty: 5 }] },
        { at: dias(10), items: [{ name: "Pizza", qty: 5 }] },
      ],
      gravar: g,
    });
    expect(g.aviso).not.toHaveBeenCalled();
  });

  it("item cancelado também fica de fora da tendência", async () => {
    const g = gravadorDeTeste();
    await regraResumoDaSemana({
      sales: [
        { at: dias(1), items: [{ name: "Pizza", qty: 100, cancelado: true }, { name: "Pizza", qty: 5 }] },
        { at: dias(10), items: [{ name: "Pizza", qty: 10 }] },
      ],
      gravar: g,
    });
    expect(g.aviso.mock.calls[0][0].descricao).toContain("Em queda: Pizza");
  });

  it("M-7: a semana sem venda entra na média, que não é só das semanas boas", async () => {
    const g = gravadorDeTeste();
    await regraResumoDaSemana({
      sales: [
        { at: dias(8), total: 100 },  // semana passada
        { at: dias(29), total: 300 }, // 4 semanas atrás; as duas do meio ficaram zeradas
      ],
      gravar: g,
    });
    const resumo = g.aviso.mock.calls[0][0];
    expect(resumo.dados.previsao).toMatchObject({ somaSemana: [100, 0, 0, 300], media: 100, semanas: 4, semanasComVenda: 2 });
    expect(resumo.descricao).toContain("R$ 100,00, pela média das últimas 4 semanas (2 com venda)");
  });

  it("M-7: estabelecimento com venda de antes das 4 semanas divide pelas 4, mesmo com as mais antigas zeradas", async () => {
    const g = gravadorDeTeste();
    await regraResumoDaSemana({
      sales: [
        { at: dias(8), total: 100 },  // semana passada
        { at: dias(15), total: 100 }, // 2 semanas atrás; a 3ª e a 4ª ficaram zeradas
        { at: dias(40), total: 500 }, // fora das 4 semanas: o estabelecimento já vendia antes
      ],
      gravar: g,
    });
    const resumo = g.aviso.mock.calls[0][0];
    expect(resumo.dados.previsao).toMatchObject({ somaSemana: [100, 100, 0, 0], media: 50, semanas: 4, semanasComVenda: 2 });
    expect(resumo.descricao).toContain("R$ 50,00, pela média das últimas 4 semanas (2 com venda)");
  });

  it("M-7: estabelecimento novo divide pelas semanas desde a primeira venda", async () => {
    const g = gravadorDeTeste();
    await regraResumoDaSemana({
      sales: [{ at: dias(8), total: 100 }, { at: dias(15), total: 300 }],
      gravar: g,
    });
    expect(g.aviso.mock.calls[0][0].dados.previsao).toMatchObject({ media: 200, semanas: 2, semanasComVenda: 2 });
  });

  it("M-5: venda cancelada não entra na previsão de faturamento", async () => {
    const g = gravadorDeTeste();
    await regraResumoDaSemana({
      sales: [
        { at: dias(8), total: 1000, cancelada: true },
        { at: dias(8), total: 100 },
        { at: dias(15), total: 100 },
      ],
      gravar: g,
    });
    expect(g.aviso.mock.calls[0][0].dados.previsao.media).toBe(100);
  });

  it("a semana corrente, ainda pela metade, não entra na previsão", async () => {
    const g = gravadorDeTeste();
    await regraResumoDaSemana({
      sales: [{ at: dias(2), total: 999 }, { at: dias(8), total: 100 }, { at: dias(15), total: 200 }],
      gravar: g,
    });
    expect(g.aviso.mock.calls[0][0].dados.previsao).toMatchObject({ somaSemana: [100, 200, 0, 0], media: 150, semanas: 2 });
  });

  it("sem histórico nem tendência, não há resumo", async () => {
    const g = gravadorDeTeste();
    await regraResumoDaSemana({ sales: [{ at: dias(8), total: 100 }], gravar: g });
    expect(g.aviso).not.toHaveBeenCalled();
  });
});

describe("regraContasVencidas: pela data (M-10)", () => {
  it("lê as previstas com vencimento antes de hoje, sem depender de alguém ter aberto o Financeiro", async () => {
    const g = gravadorDeTeste();
    await regraContasVencidas({ gravar: g });
    const or = supabase.calls.find((c) => c.table === "lancamentos" && c.method === "or");
    expect(or.args[0]).toBe(`status.eq.vencido,and(status.eq.previsto,vencimento.lt.${hojeLocalISO()})`);
  });

  it("um aviso só, separando o que é a pagar do que é a receber", async () => {
    supabase.setTableResult("lancamentos", {
      data: [
        { id: "a", tipo: "despesa", valor: 100 },
        { id: "b", tipo: "despesa", valor: 50.5 },
        { id: "c", tipo: "receita", valor: 30 },
      ],
      error: null,
    });
    const g = gravadorDeTeste();
    await regraContasVencidas({ gravar: g });
    const aviso = g.de("financeiro:vencidas");
    expect(aviso).toMatchObject({ tipo: "alerta", severidade: "warning", modulo: "financeiro", itens: ["a", "b", "c"] });
    expect(aviso.titulo).toBe("3 contas vencidas");
    expect(aviso.descricao).toContain("2 a pagar, somando R$ 150,50");
    expect(aviso.descricao).toContain("1 a receber, somando R$ 30,00");
    expect(aviso.acao).toMatchObject({ label: "Ver financeiro", tipo: "abrir_financeiro" });
  });

  it("nenhuma vencida encerra o aviso aberto", async () => {
    const g = gravadorDeTeste();
    await regraContasVencidas({ gravar: g });
    expect(g.aviso).not.toHaveBeenCalled();
    expect(g.semSituacao).toHaveBeenCalledWith("financeiro:vencidas");
  });

  it("erro na leitura não avisa nem encerra (nunca lança)", async () => {
    supabase.setTableError("lancamentos", { message: "falha" });
    const g = gravadorDeTeste();
    await expect(regraContasVencidas({ gravar: g })).resolves.toBeUndefined();
    expect(g.aviso).not.toHaveBeenCalled();
    expect(g.semSituacao).not.toHaveBeenCalled();
  });
});

describe("regraCancelamentos: pela fonte de verdade (M-8, E-4, E-2)", () => {
  const venda = (id, quem, autorizou, quando = dias(1)) => ({ id, cancelada_por: quem, cancelamento_autorizado_por: autorizou, cancelada_em: quando });
  const comanda = (id, quem, autorizou, quando = dias(1)) => ({ id, cancelada_por: quem, autorizada_por: autorizou, cancelada_em: quando, arquivada_em: quando });
  const responder = ({ vendas = [], comandas = [], erro = null } = {}) => {
    supabase.setTableHandler("vendas", () => (erro ? { data: null, error: erro } : { data: vendas, error: null }));
    supabase.setTableHandler("comandas_arquivadas", () => ({ data: comandas, error: null }));
  };

  it("lê as vendas canceladas e as comandas canceladas com senha, nunca o evento gravado pelo navegador", async () => {
    responder();
    await regraCancelamentos({ gravar: gravadorDeTeste() });
    const tabelas = supabase.calls.filter((c) => c.method === "select").map((c) => c.table);
    expect(tabelas).toEqual(expect.arrayContaining(["vendas", "comandas_arquivadas"]));
    expect(tabelas).not.toContain("jarvas_eventos");
  });

  it("a venda já paga cancelada entra na conta, e o aviso diz o nome e quem autorizou", async () => {
    responder({
      comandas: [comanda("c1", "Carla", "Gil"), comanda("c2", "Carla", "Gil"), comanda("c3", "Carla", "Gil")],
      vendas: [venda("v1", "Carla", "Ana"), venda("v2", "Carla", "Gil")],
    });
    const g = gravadorDeTeste();
    await regraCancelamentos({ gravar: g });
    expect(g.aviso).toHaveBeenCalledTimes(1);
    const aviso = g.aviso.mock.calls[0][0];
    expect(aviso.chave).toBe(`pedidos:cancelamentos:Carla:${semanaISO(diaLocalISO(dias(1)))}`);
    expect(aviso).toMatchObject({ tipo: "alerta", severidade: "warning", modulo: "pedidos", visibilidade: "estrategico" });
    expect(aviso.titulo).toBe("5 cancelamentos em 7 dias por Carla");
    expect(aviso.descricao).toContain("3 comandas e 2 vendas já pagas");
    expect(aviso.descricao).toContain("Ana e Gil");
    expect(aviso.itens).toEqual(expect.arrayContaining(["c:c1", "v:v1"]));
    expect(aviso.acao).toMatchObject({ tipo: "abrir_relatorio" });
  });

  it("abaixo de cinco não avisa", async () => {
    responder({ comandas: [comanda("c1", "Carla", "Gil")], vendas: [venda("v1", "Carla", "Gil"), venda("v2", "Carla", "Gil"), venda("v3", "Carla", "Gil")] });
    const g = gravadorDeTeste();
    await regraCancelamentos({ gravar: g });
    expect(g.aviso).not.toHaveBeenCalled();
  });

  it("conta por operador: só quem passa do limite gera aviso", async () => {
    responder({
      comandas: [1, 2, 3, 4, 5].map((i) => comanda(`a${i}`, "Joao", "Gil")).concat([comanda("b1", "Maria", "Gil")]),
    });
    const g = gravadorDeTeste();
    await regraCancelamentos({ gravar: g });
    expect(g.aviso).toHaveBeenCalledTimes(1);
    expect(g.aviso.mock.calls[0][0].dados.operador).toBe("Joao");
  });

  it("E-2: a chave é a semana do cancelamento mais recente, e não muda de um dia para o outro sem cancelamento novo", async () => {
    responder({ comandas: [1, 2, 3, 4, 5].map((i) => comanda(`a${i}`, "Joao", "Gil", "2026-12-15T15:00:00.000Z")) });
    const g1 = gravadorDeTeste();
    await regraCancelamentos({ gravar: g1, agora: Date.parse("2026-12-16T15:00:00.000Z") });
    const g2 = gravadorDeTeste();
    await regraCancelamentos({ gravar: g2, agora: Date.parse("2026-12-21T15:00:00.000Z") });
    expect(g1.aviso.mock.calls[0][0].chave).toBe("pedidos:cancelamentos:Joao:2026-W51");
    expect(g2.aviso.mock.calls[0][0].chave).toBe("pedidos:cancelamentos:Joao:2026-W51");
  });

  it("E-2: na virada da semana, o aviso da semana nova substitui o aberto da anterior, que tem os mesmos cancelamentos", async () => {
    responder({
      comandas: [1, 2, 3, 4, 5].map((i) => comanda(`a${i}`, "Joao", "Gil", "2026-12-20T15:00:00.000Z"))
        .concat([comanda("a6", "Joao", "Gil", "2026-12-21T14:00:00.000Z")]),
    });
    const g = gravadorDeTeste();
    await regraCancelamentos({ gravar: g, agora: Date.parse("2026-12-21T15:00:00.000Z") });
    expect(g.aviso.mock.calls[0][0].chave).toBe("pedidos:cancelamentos:Joao:2026-W52");
    expect(g.semAbertosDaFamilia).toHaveBeenCalledWith("pedidos:cancelamentos:Joao:", ["pedidos:cancelamentos:Joao:2026-W52"], "substituido");
  });

  it("erro na leitura não gera aviso (nunca lança)", async () => {
    responder({ erro: { message: "falha" } });
    const g = gravadorDeTeste();
    await expect(regraCancelamentos({ gravar: g })).resolves.toBeUndefined();
    expect(g.aviso).not.toHaveBeenCalled();
  });
});

describe("lerEstoqueControlado", () => {
  it("lê do banco os produtos com entrada, contagem ou importação, e os subprodutos marcados", async () => {
    supabase.setRpcResult("jarvas_estoque_controlado", {
      data: { produtos: [1, 2], subprodutos: [{ id: "s-1", nome: "Batata", quantidade: 0, minimo: 5 }] },
      error: null,
    });
    const r = await lerEstoqueControlado();
    expect([...r.produtos]).toEqual(["1", "2"]);
    expect(r.subprodutos).toHaveLength(1);
  });

  it("banco antes da 20270219: lê a trilha de estoque direto", async () => {
    supabase.setRpcError("jarvas_estoque_controlado", { code: "PGRST202", message: "Could not find the function" });
    supabase.setTableHandler("estoque_ajustes", () => ({ data: [{ produto_id: 3 }], error: null }));
    supabase.setTableHandler("estoque_entradas", () => ({ data: [{ product_id: 4 }], error: null }));
    const r = await lerEstoqueControlado();
    expect([...r.produtos].sort()).toEqual(["3", "4"]);
    expect(r.subprodutos).toEqual([]);
  });

  it("outra falha: não sabe, e o motor não avisa de estoque nesta análise", async () => {
    supabase.setRpcError("jarvas_estoque_controlado", { code: "42501", message: "permission denied" });
    expect(await lerEstoqueControlado()).toBeNull();
  });
});

describe("criarGravador: um aviso por situação no banco (M-2)", () => {
  const candidato = {
    chave: "estoque:ruptura", tipo: "alerta", severidade: "danger", visibilidade: "operacional", modulo: "estoque",
    titulo: "Sem estoque: Suco", descricao: "Acabou o estoque de Suco.", acao: { label: "Repor estoque", tipo: "abrir_estoque", params: {} },
    itens: ["p:1"], dados: { total: 1 },
  };

  it("situação nova entra com a chave, os ids e o detalhe na origem", async () => {
    await criarGravador([]).aviso(candidato);
    expect(jarvas.registrarInsight).toHaveBeenCalledWith({
      tipo: "alerta", severidade: "danger", visibilidade: "operacional", modulo: "estoque",
      titulo: "Sem estoque: Suco", descricao: "Acabou o estoque de Suco.", acao: candidato.acao,
      origem: { chave: "estoque:ruptura", itens: ["p:1"], dados: { total: 1 } },
    });
  });

  it("com o aviso aberto, atualiza o mesmo e volta a ser novo quando há produto novo", async () => {
    const aberto = { id: "i1", status: "lido", chave: "estoque:ruptura", itens: ["p:2"], titulo: "x", descricao: "y", severidade: "danger" };
    await criarGravador([aberto]).aviso(candidato);
    expect(jarvas.registrarInsight).not.toHaveBeenCalled();
    expect(jarvas.atualizarAviso).toHaveBeenCalledWith("i1", {
      titulo: "Sem estoque: Suco", descricao: "Acabou o estoque de Suco.", severidade: "danger", acao: candidato.acao,
      origem: { chave: "estoque:ruptura", itens: ["p:1"], dados: { total: 1 } },
      status: "novo",
    });
  });

  it("a corrida entre dois aparelhos (o banco recusa a cópia pelo índice único) é silenciosa", async () => {
    jarvas.registrarInsight.mockResolvedValueOnce({ data: null, error: { code: "23505", message: "duplicate key" } });
    await expect(criarGravador([]).aviso(candidato)).resolves.toMatchObject({ acao: "inserir" });
  });

  it("a situação que sumiu encerra o aviso aberto dela", async () => {
    const aberto = { id: "i1", status: "novo", chave: "estoque:ruptura" };
    await criarGravador([aberto]).semSituacao("estoque:ruptura");
    expect(jarvas.encerrarAvisos).toHaveBeenCalledWith(["i1"]);
  });

  it("a família que trocou de chave fecha a cópia anterior com o status pedido", async () => {
    const existentes = [
      { id: "w51", status: "novo", chave: "pedidos:cancelamentos:Joao:2026-W51" },
      { id: "w52", status: "novo", chave: "pedidos:cancelamentos:Joao:2026-W52" },
      { id: "outro", status: "novo", chave: "pedidos:cancelamentos:Joao Silva:2026-W51" },
    ];
    await criarGravador(existentes).semAbertosDaFamilia("pedidos:cancelamentos:Joao:", ["pedidos:cancelamentos:Joao:2026-W52"], "substituido");
    expect(jarvas.encerrarAvisos).toHaveBeenCalledWith(["w51"], "substituido");
  });

  it("sem aviso aberto, não chama o banco para encerrar", async () => {
    await criarGravador([]).semSituacao("estoque:ruptura");
    expect(jarvas.encerrarAvisos).not.toHaveBeenCalled();
  });
});

describe("executarAnaliseJarvas: repetição entre dias e depois de executado (S-4, S-9)", () => {
  const GERENTE = { id: 1, role: "gerente", permissions: {} };
  const ctx = (extra = {}) => ({
    products: [{ id: 1, name: "Suco", active: true }],
    estoque: { 1: 0 },
    estoqueMinimos: {},
    sales: [],
    fechamentos: [],
    currentUser: GERENTE,
    tenantId: "A",
    ...extra,
  });
  const controlado = () => supabase.setRpcResult("jarvas_estoque_controlado", { data: { produtos: [1], subprodutos: [] }, error: null });

  afterEach(() => vi.useRealTimers());

  it("caixa não analisa: não lê aviso nenhum nem pergunta ao banco", async () => {
    await executarAnaliseJarvas(ctx({ currentUser: { id: 2, role: "caixa", permissions: {} } }));
    expect(jarvas.buscarAvisosParaRepeticao).not.toHaveBeenCalled();
    expect(supabase.rpc).not.toHaveBeenCalled();
    expect(jarvas.registrarInsight).not.toHaveBeenCalled();
  });

  it("garçom também não", async () => {
    await executarAnaliseJarvas(ctx({ currentUser: { id: 3, role: "garcom", permissions: {} } }));
    expect(jarvas.buscarAvisosParaRepeticao).not.toHaveBeenCalled();
  });

  it("o defeito S-4: no dia seguinte, com o aviso de ontem aberto, não nasce outro", async () => {
    controlado();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-19T15:00:00.000Z"));
    await executarAnaliseJarvas(ctx());
    const primeiro = jarvas.registrarInsight.mock.calls.find(([l]) => l.origem.chave === "estoque:ruptura")[0];

    jarvas.registrarInsight.mockClear();
    jarvas.buscarAvisosParaRepeticao.mockResolvedValue({
      data: [{ id: "i1", status: "novo", created_at: "2026-12-19T15:00:00.000Z", status_em: null,
        titulo: primeiro.titulo, descricao: primeiro.descricao, severidade: primeiro.severidade,
        chave: primeiro.origem.chave, itens: primeiro.origem.itens }],
      error: null,
    });
    localStorage.clear();
    vi.setSystemTime(new Date("2026-12-20T15:00:00.000Z"));
    await executarAnaliseJarvas(ctx());

    expect(jarvas.registrarInsight.mock.calls.filter(([l]) => l.origem.chave === "estoque:ruptura")).toHaveLength(0);
    expect(jarvas.atualizarAviso).not.toHaveBeenCalled();
  });

  it("o defeito M-2: executado há uma hora, o mesmo aviso não volta", async () => {
    controlado();
    jarvas.buscarAvisosParaRepeticao.mockResolvedValue({
      data: [{ id: "i1", status: "executado", status_em: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
        chave: "estoque:ruptura", itens: ["p:1"], titulo: "Sem estoque: Suco", descricao: "x", severidade: "danger" }],
      error: null,
    });
    await executarAnaliseJarvas(ctx());
    expect(jarvas.registrarInsight.mock.calls.filter(([l]) => l.origem.chave === "estoque:ruptura")).toHaveLength(0);
  });

  it("as cópias abertas com o dia na chave, gravadas por uma aba que ainda não atualizou, se fecham como substituídas", async () => {
    controlado();
    jarvas.buscarAvisosParaRepeticao.mockResolvedValue({
      data: [
        { id: "velha", status: "novo", chave: "estoque:ruptura:2026-12-21", titulo: "Ruptura de estoque: 273 produto(s) zerado(s)", descricao: "x" },
        { id: "alta", status: "lido", chave: "vendas:alta:2026-12-21", titulo: "x", descricao: "y" },
        { id: "imediato", status: "novo", chave: "estoque:oversell:produto:1", titulo: "x", descricao: "y" },
      ],
      error: null,
    });
    await executarAnaliseJarvas(ctx());
    expect(jarvas.encerrarAvisos).toHaveBeenCalledWith(["velha", "alta"], "substituido");
  });

  it("sem cópia do formato antigo, não chama o banco para fechar", async () => {
    controlado();
    await executarAnaliseJarvas(ctx({ estoque: { 1: 50 } }));
    expect(jarvas.encerrarAvisos.mock.calls.filter(([, status]) => status === "substituido")).toHaveLength(0);
  });

  it("a leitura da repetição pede só os resolvidos dentro do prazo", async () => {
    controlado();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T15:00:00.000Z"));
    await executarAnaliseJarvas(ctx());
    expect(jarvas.buscarAvisosParaRepeticao).toHaveBeenCalledWith({ desdeIso: "2026-12-13T15:00:00.000Z" });
  });
});

// Ajuste 1 da revisão da rodada 219: cada caso nasceu falhando no motor da
// construção, pelo comportamento descrito no nome.
describe("ajuste 1 da revisão: o que a revisão achou", () => {
  const AGORA = Date.parse("2026-12-23T15:00:00.000Z"); // quarta-feira, semana 2026-W52
  const antesDeAgora = (n) => new Date(AGORA - n * DIA).toISOString();
  const encerradosComo = (status) => jarvas.encerrarAvisos.mock.calls
    .filter(([, s]) => (s ?? "resolvido") === status)
    .flatMap(([ids]) => ids);

  describe("cancelamentos: o cancelamento novo fura a espera do aviso resolvido", () => {
    const responder = ({ vendas = [], comandas = [] }) => {
      supabase.setTableHandler("vendas", () => ({ data: vendas, error: null }));
      supabase.setTableHandler("comandas_arquivadas", () => ({ data: comandas, error: null }));
    };
    const quando = "2026-12-22T15:00:00.000Z";
    const comanda = (id) => ({ id, cancelada_por: "Carla", autorizada_por: "Gil", cancelada_em: quando, arquivada_em: quando });
    const venda = (id) => ({ id, cancelada_por: "Carla", cancelamento_autorizado_por: "Gil", cancelada_em: quando });
    const chave = `pedidos:cancelamentos:Carla:${semanaISO(diaLocalISO(new Date(quando)))}`;
    const cincoComandas = [1, 2, 3, 4, 5].map((i) => comanda(String(i)));
    const descartado = {
      id: "c1", status: "descartado", status_em: "2026-12-22T18:00:00.000Z", chave,
      itens: cincoComandas.map((c) => `c:${c.id}`), titulo: "5 cancelamentos em 7 dias por Carla", descricao: "x", severidade: "warning",
    };

    it("o defeito: descartado com 5, mais 10 vendas pagas canceladas na mesma semana, o aviso volta com 15", async () => {
      responder({ comandas: cincoComandas, vendas: Array.from({ length: 10 }, (_, i) => venda(`v${i + 1}`)) });
      await regraCancelamentos({ gravar: criarGravador([descartado], AGORA), agora: AGORA });
      expect(jarvas.registrarInsight).toHaveBeenCalledTimes(1);
      const aviso = jarvas.registrarInsight.mock.calls[0][0];
      expect(aviso.titulo).toBe("15 cancelamentos em 7 dias por Carla");
      expect(aviso.origem.chave).toBe(chave);
      expect(aviso.origem.itens).toHaveLength(15);
    });

    it("sem cancelamento novo, o descartado continua segurado", async () => {
      responder({ comandas: cincoComandas });
      await regraCancelamentos({ gravar: criarGravador([descartado], AGORA), agora: AGORA });
      expect(jarvas.registrarInsight).not.toHaveBeenCalled();
    });

    it("o texto leva ao caminho que existe: o Relatório, aba Cancelamentos", async () => {
      responder({ comandas: cincoComandas });
      const g = gravadorDeTeste();
      await regraCancelamentos({ gravar: g, agora: AGORA });
      expect(g.aviso.mock.calls[0][0].descricao).toContain("Confira os motivos no Relatório, aba Cancelamentos.");
    });
  });

  describe("resumo da semana: um aberto por vez", () => {
    const vendasDeDuasSemanas = [
      { at: antesDeAgora(8), total: 300, items: [] },
      { at: antesDeAgora(15), total: 200, items: [] },
    ];
    const resumo = (id, semana, status = "novo") => ({
      id, status, chave: `resumo:semana:${semana}`, titulo: "Resumo da semana",
      descricao: "Faturamento previsto para esta semana: R$ 500,00.", severidade: "info",
    });

    it("o defeito: com o resumo de W50 aberto, a análise de W52 grava o novo e fecha o de W50 como substituído", async () => {
      await regraResumoDaSemana({ sales: vendasDeDuasSemanas, gravar: criarGravador([resumo("r50", "2026-W50")], AGORA), agora: AGORA });
      expect(jarvas.registrarInsight.mock.calls[0][0].origem.chave).toBe("resumo:semana:2026-W52");
      expect(jarvas.encerrarAvisos).toHaveBeenCalledWith(["r50"], "substituido");
    });

    it("com o resumo desta semana já dado, o da semana anterior que ficou aberto também se fecha", async () => {
      await regraResumoDaSemana({
        sales: vendasDeDuasSemanas,
        gravar: criarGravador([resumo("r52", "2026-W52"), resumo("r51", "2026-W51", "lido")], AGORA),
        agora: AGORA,
      });
      expect(jarvas.registrarInsight).not.toHaveBeenCalled();
      expect(jarvas.encerrarAvisos).toHaveBeenCalledWith(["r51"], "substituido");
    });

    it("sem resumo nesta semana, o da semana passada não fica no sino falando de uma semana que acabou", async () => {
      await regraResumoDaSemana({ sales: [], gravar: criarGravador([resumo("r51", "2026-W51")], AGORA), agora: AGORA });
      expect(jarvas.registrarInsight).not.toHaveBeenCalled();
      expect(encerradosComo("resolvido")).toEqual(["r51"]);
    });
  });

  describe("alertas imediatos por produto: fecham com a situação", () => {
    const aberto = (id, chave, status = "novo") => ({ id, status, chave, titulo: "x", descricao: "y" });
    const imediatos = [
      aberto("min1", "estoque:minimo:produto:1"),          // Coca, controlada e ainda baixa: fica
      aberto("min3", "estoque:minimo:produto:3", "lido"),  // Água, controlada e reposta: fecha
      aberto("min2", "estoque:minimo:produto:2"),          // Prato, não controla: fecha
      aberto("over2", "estoque:oversell:produto:2"),       // não controla: fecha
      aberto("over1", "estoque:oversell:produto:1"),       // controlada: fica até alguém conferir a contagem
      aberto("falhou2", "estoque:baixa-falhou:produto:2"), // não controla: fecha
      aberto("falhou3", "estoque:baixa-falhou:produto:3"), // controlada: fica
      aberto("sist", "estoque:baixa-falhou:sistemica"),    // é do sistema: fica
      aberto("sub", "estoque:baixa-falhou:subproduto:5a110000-0000-0000-0000-000000000001"),
      aberto("desc3", "estoque:minimo:produto:3", "descartado"),
    ];
    const cenario = {
      products: [{ id: 1, name: "Coca" }, { id: 2, name: "Prato do dia" }, { id: 3, name: "Água" }],
      estoque: { 1: 2, 2: 0, 3: 20 },
      estoqueMinimos: { 1: 5, 3: 5 },
    };

    it("o defeito: o mínimo da Água reposta e os imediatos do produto que não controla estoque se encerram como resolvidos", async () => {
      await regraEstoque({ ...cenario, controle: controle([1, 3]), gravar: criarGravador(imediatos, AGORA) });
      expect(encerradosComo("resolvido").sort()).toEqual(["falhou2", "min2", "min3", "over2"]);
    });

    it("sem nenhum produto controlado, os imediatos de produto se encerram e o convite entra", async () => {
      await regraEstoque({ ...cenario, controle: controle([]), gravar: criarGravador(imediatos, AGORA) });
      expect(encerradosComo("resolvido").sort()).toEqual(["falhou2", "falhou3", "min1", "min2", "min3", "over1", "over2"]);
      expect(jarvas.registrarInsight.mock.calls.map(([l]) => l.origem.chave)).toEqual([CHAVE_CONVITE]);
    });

    it("sem saber o que é controlado, nenhum imediato é tocado", async () => {
      await regraEstoque({ ...cenario, controle: null, gravar: criarGravador(imediatos, AGORA) });
      expect(jarvas.encerrarAvisos).not.toHaveBeenCalled();
    });

    it("sem os saldos carregados, nenhum imediato é tocado", async () => {
      await regraEstoque({ ...cenario, estoque: {}, controle: controle([1, 3]), gravar: criarGravador(imediatos, AGORA) });
      expect(jarvas.encerrarAvisos).not.toHaveBeenCalled();
    });
  });

  describe("mensalidade vencida: o banco esconde as tabelas sem erro", () => {
    const GERENTE = { id: 1, role: "gerente", permissions: {} };
    const ctx = { products: [], estoque: {}, estoqueMinimos: {}, sales: [], fechamentos: [], currentUser: GERENTE, tenantId: "M" };

    it("o defeito: com a mensalidade vencida, o motor não analisa, não encerra nada e tenta de novo na próxima carga", async () => {
      supabase.setRpcResult("assinatura_atual_ativa", { data: false, error: null });
      jarvas.buscarAvisosParaRepeticao.mockResolvedValue({
        data: [{ id: "venc", status: "novo", chave: "financeiro:vencidas", titulo: "2 contas vencidas", descricao: "x" }],
        error: null,
      });
      await executarAnaliseJarvas(ctx);
      expect(jarvas.encerrarAvisos).not.toHaveBeenCalled();
      expect(jarvas.registrarInsight).not.toHaveBeenCalled();
      expect(localStorage.getItem("jarvas_ultima_analise:M")).toBeNull();
    });

    it("com a mensalidade em dia, a conta vencida que foi paga encerra o aviso", async () => {
      supabase.setRpcResult("assinatura_atual_ativa", { data: true, error: null });
      jarvas.buscarAvisosParaRepeticao.mockResolvedValue({
        data: [{ id: "venc", status: "novo", chave: "financeiro:vencidas", titulo: "2 contas vencidas", descricao: "x" }],
        error: null,
      });
      await executarAnaliseJarvas(ctx);
      expect(jarvas.encerrarAvisos).toHaveBeenCalledWith(["venc"]);
    });
  });
});

// Ajuste da revisão de segurança da rodada 219 (A-1, A-2 e o menor da revisão
// final): cada caso marcado "o defeito" nasceu falhando no motor do ajuste 1.
describe("ajuste da revisão de segurança: falha de leitura não vira resolvido, e um aviso por produto e situação", () => {
  const AGORA = Date.parse("2026-12-23T15:00:00.000Z");
  const aberto = (id, chave) => ({ id, status: "novo", chave, titulo: "x", descricao: "y" });
  const encerradosComo = (status) => jarvas.encerrarAvisos.mock.calls
    .filter(([, s]) => (s ?? "resolvido") === status)
    .flatMap(([ids]) => ids);

  describe("A-1: a lista de produtos que não carregou não fecha aviso de estoque", () => {
    const abertos = [
      aberto("r1", "estoque:ruptura"),
      aberto("b1", "estoque:baixo"),
      aberto("pr1", "estoque:previsao_ruptura"),
      aberto("m1", "estoque:minimo:produto:1"),
      aberto("o2", "estoque:oversell:produto:2"),
    ];

    it("o defeito: sem a lista de produtos e com o que é controlado conhecido, nada de estoque se encerra nem entra", async () => {
      await regraEstoque({
        products: [], estoque: { 1: 0, 2: 3 }, estoqueMinimos: { 2: 5 }, controle: controle([1, 2]),
        gravar: criarGravador(abertos, AGORA),
      });
      expect(jarvas.encerrarAvisos).not.toHaveBeenCalled();
      expect(jarvas.registrarInsight).not.toHaveBeenCalled();
    });

    it("o defeito: a previsão de ruptura também não se encerra sem a lista de produtos", async () => {
      await regraPrevisaoRuptura({
        products: [], estoque: { 1: 3 }, controle: controle([1]), sales: [],
        gravar: criarGravador(abertos, AGORA), agora: AGORA,
      });
      expect(jarvas.encerrarAvisos).not.toHaveBeenCalled();
    });

    it("o defeito, pela análise inteira: o Suco continua controlado e zerado, e nenhum aviso de estoque dele se fecha", async () => {
      supabase.setRpcResult("jarvas_estoque_controlado", { data: { produtos: [1, 2], subprodutos: [] }, error: null });
      jarvas.buscarAvisosParaRepeticao.mockResolvedValue({ data: abertos, error: null });
      await executarAnaliseJarvas({
        products: [], estoque: { 1: 0, 2: 3 }, estoqueMinimos: { 2: 5 }, sales: [], fechamentos: [],
        currentUser: { id: 1, role: "gerente", permissions: {} }, tenantId: "A1",
      });
      expect(encerradosComo("resolvido")).toEqual([]);
    });

    it("o menor da revisão final: produto controlado fora da lista carregada não tem o alerta da venda encerrado", async () => {
      const existentes = [
        aberto("m1", "estoque:minimo:produto:1"),   // Coca, controlada, fora da lista, zerada: fica
        aberto("m2", "estoque:minimo:produto:2"),   // Água, na lista e reposta: fecha
        aberto("o9", "estoque:oversell:produto:9"), // fora da lista: não dá para dizer que não controla
      ];
      await regraEstoque({
        products: [{ id: 2, name: "Água" }], estoque: { 1: 0, 2: 50 }, estoqueMinimos: {}, controle: controle([1, 2]),
        gravar: criarGravador(existentes, AGORA),
      });
      expect(encerradosComo("resolvido")).toEqual(["m2"]);
    });

    it("com a lista carregada, o produto que não controla estoque continua tendo os alertas da venda encerrados", async () => {
      const existentes = [aberto("o3", "estoque:oversell:produto:3"), aberto("f3", "estoque:baixa-falhou:produto:3")];
      await regraEstoque({
        products: [{ id: 2, name: "Água" }, { id: 3, name: "Prato do dia" }], estoque: { 2: 50, 3: 0 }, estoqueMinimos: {},
        controle: controle([2]), gravar: criarGravador(existentes, AGORA),
      });
      expect(encerradosComo("resolvido").sort()).toEqual(["f3", "o3"]);
    });
  });

  describe("A-2: um aviso só por produto e situação", () => {
    it("o defeito: com o aviso do motor aberto, o alerta da venda do mesmo produto se fecha como substituído", async () => {
      const existentes = [aberto("m1", "estoque:minimo:produto:1"), aberto("m9", "estoque:minimo:produto:9")];
      await regraEstoque({
        products: [{ id: 1, name: "Suco" }, { id: 9, name: "Coca" }], estoque: { 1: 0, 9: 2 }, estoqueMinimos: { 9: 5 },
        controle: controle([1, 9]), gravar: criarGravador(existentes, AGORA),
      });
      expect(jarvas.registrarInsight.mock.calls.map(([l]) => l.titulo).sort()).toEqual(["Estoque baixo: Coca", "Sem estoque: Suco"]);
      expect(encerradosComo("substituido").sort()).toEqual(["m1", "m9"]);
    });

    it("com o aviso do motor segurado (alguém descartou ontem), o alerta da venda fica: é o único aviso do produto", async () => {
      const existentes = [
        aberto("m1", "estoque:minimo:produto:1"),
        { id: "r1", status: "descartado", status_em: new Date(AGORA - DIA).toISOString(), chave: "estoque:ruptura",
          itens: ["p:1"], titulo: "Sem estoque: Suco", descricao: "x", severidade: "danger" },
      ];
      await regraEstoque({
        products: [{ id: 1, name: "Suco" }], estoque: { 1: 0 }, estoqueMinimos: {}, controle: controle([1]),
        gravar: criarGravador(existentes, AGORA),
      });
      expect(jarvas.registrarInsight).not.toHaveBeenCalled();
      expect(jarvas.encerrarAvisos).not.toHaveBeenCalled();
    });

    it("a venda sem estoque do mesmo produto continua: é outra situação (a diferença na contagem)", async () => {
      const existentes = [aberto("o1", "estoque:oversell:produto:1")];
      await regraEstoque({
        products: [{ id: 1, name: "Suco" }], estoque: { 1: 0 }, estoqueMinimos: {}, controle: controle([1]),
        gravar: criarGravador(existentes, AGORA),
      });
      expect(jarvas.encerrarAvisos).not.toHaveBeenCalled();
    });

    // Segundo ajuste da revisão da rodada 219: o texto do aviso do motor nomeia
    // só os 10 primeiros ("e mais 2"). O alerta da venda do produto que o texto
    // não nomeia é o único lugar onde o nome dele aparece, então fica.
    it("o defeito: com doze produtos sem estoque, só os dez que o texto do motor nomeia têm o alerta da venda substituído", async () => {
      const ids = Array.from({ length: 12 }, (_, i) => i + 1);
      const existentes = ids.map((id) => aberto(`m${id}`, `estoque:minimo:produto:${id}`));
      await regraEstoque({
        products: ids.map((id) => ({ id, name: `Produto ${id}` })),
        estoque: Object.fromEntries(ids.map((id) => [id, 0])), estoqueMinimos: {},
        controle: controle(ids), gravar: criarGravador(existentes, AGORA),
      });
      const [aviso] = jarvas.registrarInsight.mock.calls.map(([l]) => l);
      expect(aviso.descricao).toContain("Produto 10 e mais 2.");
      expect(aviso.descricao).not.toContain("Produto 11");
      expect(encerradosComo("substituido").sort()).toEqual(ids.slice(0, 10).map((id) => `m${id}`).sort());
    });
  });
});
