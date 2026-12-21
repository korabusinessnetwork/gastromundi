import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
const { reportarFalha } = vi.hoisted(() => ({ reportarFalha: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({ reportarFalha }));

import {
  emitirEvento, registrarInsight, buscarInsights, atualizarStatusInsight,
  buscarAvisosParaRepeticao, atualizarAviso, encerrarAvisos, registrarAlertaEstoqueNoBanco, buscarAvisoAbertoPorChave,
} from "./jarvas";
import { supabase } from "@/lib/supabase";

/** Deixa as promises pendentes rodarem (emitirEvento é fire-and-forget). */
const cederOTurno = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Argumentos da última chamada a `metodo` na tabela. */
function payloadDe(tabela, metodo) {
  return supabase.calls.filter((c) => c.table === tabela && c.method === metodo).at(-1)?.args[0];
}

beforeEach(() => {
  supabase.reset();
  vi.clearAllMocks();
});

describe("emitirEvento", () => {
  it("grava tipo, módulo, payload e operador", async () => {
    emitirEvento("venda.finalizada", "pdv", { total: 120 }, "ana");
    await cederOTurno();

    expect(payloadDe("jarvas_eventos", "insert")).toEqual({
      tipo: "venda.finalizada",
      modulo: "pdv",
      payload: { total: 120 },
      operator_id: "ana",
    });
  });

  it("evento sem payload nem operador ainda é gravado", async () => {
    emitirEvento("caixa.fechado", "caixa");
    await cederOTurno();

    expect(payloadDe("jarvas_eventos", "insert")).toEqual({
      tipo: "caixa.fechado",
      modulo: "caixa",
      payload: {},
      operator_id: null,
    });
  });

  it("não devolve promise — quem chama não tem o que awaitar (fire-and-forget)", () => {
    expect(emitirEvento("x", "pdv")).toBeUndefined();
  });

  it("falha do Jarvas não sobe para quem chamou — a operação principal segue", async () => {
    supabase.from.mockImplementationOnce(() => {
      throw new Error("tabela do Jarvas não existe");
    });
    const naUltimaRejeicao = vi.fn();
    process.on("unhandledRejection", naUltimaRejeicao);

    expect(() => emitirEvento("venda.finalizada", "pdv")).not.toThrow();
    await cederOTurno();

    process.off("unhandledRejection", naUltimaRejeicao);
    expect(naUltimaRejeicao).not.toHaveBeenCalled();
  });

  // E-6 do raio-x: o supabase-js não lança quando o banco recusa, ele devolve
  // `{ error }`. Sem olhar o error, a recusa sumia sem rastro.
  it("recusa do banco vai para o relato de falhas, sem o payload do evento", async () => {
    supabase.setTableError("jarvas_eventos", { code: "42501", message: "new row violates row-level security policy", details: "Failing row contains (segredo)" });
    emitirEvento("teste.recusa.um", "pdv", { total: 120, cartao: "segredo" }, "ana");
    await cederOTurno();

    expect(reportarFalha).toHaveBeenCalledTimes(1);
    const [erro, contexto] = reportarFalha.mock.calls[0];
    expect(erro).toEqual({ code: "42501", message: "new row violates row-level security policy" });
    expect(contexto).toEqual({ acao: "emitirEvento", tipo: "teste.recusa.um" });
    expect(JSON.stringify(reportarFalha.mock.calls)).not.toContain("segredo");
  });

  it("a mesma recusa é relatada uma vez por sessão, não a cada evento", async () => {
    supabase.setTableError("jarvas_eventos", { code: "42501", message: "rls" });
    emitirEvento("teste.recusa.dois", "pdv");
    emitirEvento("teste.recusa.dois", "pdv");
    emitirEvento("teste.recusa.dois", "pdv");
    await cederOTurno();

    expect(reportarFalha).toHaveBeenCalledTimes(1);
  });

  it("outro tipo de evento com a mesma recusa é relatado à parte", async () => {
    supabase.setTableError("jarvas_eventos", { code: "42501", message: "rls" });
    emitirEvento("teste.recusa.tres", "pdv");
    emitirEvento("teste.recusa.quatro", "pdv");
    await cederOTurno();

    expect(reportarFalha).toHaveBeenCalledTimes(2);
  });

  it("falha de rede não é bug e não vira relato", async () => {
    supabase.setTableError("jarvas_eventos", { message: "TypeError: Failed to fetch" });
    emitirEvento("teste.rede", "pdv");
    await cederOTurno();

    expect(reportarFalha).not.toHaveBeenCalled();
  });
});

describe("registrarInsight", () => {
  it("aplica os defaults da spec: severidade info e visibilidade operacional", async () => {
    supabase.setTableResult("jarvas_insights", { data: { id: "i1" }, error: null });

    const { data, error } = await registrarInsight({
      tipo: "alerta",
      modulo: "estoque",
      titulo: "Estoque baixo",
      descricao: "Coca abaixo do mínimo.",
    });

    expect(error).toBeNull();
    expect(data).toEqual({ id: "i1" });
    expect(payloadDe("jarvas_insights", "insert")).toEqual({
      tipo: "alerta",
      severidade: "info",
      visibilidade: "operacional",
      modulo: "estoque",
      titulo: "Estoque baixo",
      descricao: "Coca abaixo do mínimo.",
      acao: null,
      origem: {},
    });
  });

  it("preserva ação e origem quando informadas — rastreabilidade é da spec", async () => {
    supabase.setTableResult("jarvas_insights", { data: { id: "i2" }, error: null });
    const acao = { label: "Repor estoque", tipo: "abrir_tela", params: { tela: "estoque" } };
    const origem = { evento_ids: [7, 8], dados: { produto: "Coca" } };

    await registrarInsight({
      tipo: "sugestao",
      severidade: "warning",
      visibilidade: "estrategico",
      modulo: "estoque",
      titulo: "Repor",
      descricao: "Acabando.",
      acao,
      origem,
    });

    expect(payloadDe("jarvas_insights", "insert")).toMatchObject({
      severidade: "warning",
      visibilidade: "estrategico",
      acao,
      origem,
    });
  });

  it("erro do banco volta como error, sem lançar", async () => {
    supabase.setTableError("jarvas_insights", new Error("RLS negou"));
    const { data, error } = await registrarInsight({ tipo: "insight", modulo: "pdv", titulo: "T", descricao: "D" });
    expect(data).toBeNull();
    expect(error).toBeInstanceOf(Error);
  });
});

describe("buscarInsights", () => {
  function chamadasDe(metodo) {
    return supabase.calls.filter((c) => c.method === metodo).map((c) => c.args);
  }

  // M-6: o painel lia a origem (o JSON com a lista de produtos) de 50 avisos a
  // cada abertura, e não usa a origem para nada.
  it("não traz a origem: o painel não usa, e ela era o que pesava", async () => {
    await buscarInsights();
    const colunas = chamadasDe("select")[0][0];
    expect(colunas).not.toMatch(/origem/);
    expect(colunas).toMatch(/acao/);
  });

  it("sem filtros, traz os não resolvidos, mais novos primeiro, no teto de 50", async () => {
    await buscarInsights();

    expect(chamadasDe("in")).toEqual([["status", ["novo", "lido"]]]);
    expect(chamadasDe("order")).toEqual([["created_at", { ascending: false }]]);
    expect(chamadasDe("limit")).toEqual([[50]]);
    expect(chamadasDe("eq")).toEqual([]);
  });

  it("status como texto vira igualdade, não lista", async () => {
    await buscarInsights({ status: "descartado" });
    expect(chamadasDe("in")).toEqual([]);
    expect(chamadasDe("eq")).toEqual([["status", "descartado"]]);
  });

  it("módulo e limite entram no filtro quando informados", async () => {
    await buscarInsights({ modulo: "caixa", limite: 5 });
    expect(chamadasDe("eq")).toEqual([["modulo", "caixa"]]);
    expect(chamadasDe("limit")).toEqual([[5]]);
  });

  it("devolve o que veio do banco", async () => {
    supabase.setTableResult("jarvas_insights", { data: [{ id: "i1" }], error: null });
    const { data, error } = await buscarInsights();
    expect(data).toEqual([{ id: "i1" }]);
    expect(error).toBeNull();
  });
});

describe("atualizarStatusInsight", () => {
  it("registra quem agiu e quando (auditoria da spec)", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-23T18:00:00.000Z"));
    supabase.setTableResult("jarvas_insights", { data: { id: "i1", status: "lido" }, error: null });

    const { data } = await atualizarStatusInsight("i1", "lido", "ana");

    expect(payloadDe("jarvas_insights", "update")).toEqual({
      status: "lido",
      status_por: "ana",
      status_em: "2026-08-23T18:00:00.000Z",
    });
    expect(supabase.calls.filter((c) => c.method === "eq").map((c) => c.args)).toEqual([["id", "i1"]]);
    expect(data).toEqual({ id: "i1", status: "lido" });
    vi.useRealTimers();
  });

  it("ajuste 1 da rodada 219: só mexe em aviso aberto, e o que o Jarvas já encerrou não reabre nem vira erro", async () => {
    supabase.setTableResult("jarvas_insights", { data: null, error: null });
    const { data, error } = await atualizarStatusInsight("i1", "lido", "ana");
    const chamadas = (metodo) => supabase.calls.filter((c) => c.method === metodo).map((c) => c.args);
    expect(chamadas("in")).toEqual([["status", ["novo", "lido"]]]);
    expect(chamadas("maybeSingle")).toHaveLength(1);
    expect(chamadas("single")).toHaveLength(0);
    expect(data).toBeNull();
    expect(error).toBeNull();
  });

  it("sem operador, grava nulo em vez da string 'undefined'", async () => {
    await atualizarStatusInsight("i1", "descartado");
    expect(payloadDe("jarvas_insights", "update")).toMatchObject({ status_por: null });
  });

  it("erro do banco volta como error", async () => {
    supabase.setTableError("jarvas_insights", new Error("timeout"));
    const { data, error } = await atualizarStatusInsight("i1", "executado", "ana");
    expect(data).toBeNull();
    expect(error).toBeInstanceOf(Error);
  });
});

// Rodada 219 (M-2 e M-6): a repetição lê só o que decide, e não o JSON inteiro.
describe("buscarAvisosParaRepeticao", () => {
  const chamadas = (metodo) => supabase.calls.filter((c) => c.method === metodo).map((c) => c.args);

  it("lê a chave e a lista de ids, sem o detalhe de cada produto", async () => {
    await buscarAvisosParaRepeticao({ desdeIso: "2026-12-13T15:00:00.000Z" });
    for (const [colunas] of chamadas("select")) {
      expect(colunas).toContain("chave:origem->>chave");
      expect(colunas).toContain("itens:origem->itens");
      expect(colunas).not.toMatch(/origem,|origem$|dados|acao/);
    }
  });

  it("traz os abertos, os resolvidos dentro do prazo e o convite de sempre, com filtros simples", async () => {
    await buscarAvisosParaRepeticao({ desdeIso: "2026-12-13T15:00:00.000Z" });
    expect(chamadas("select")).toHaveLength(3);
    expect(chamadas("in")).toEqual([["status", ["novo", "lido"]]]);
    expect(chamadas("gte")).toEqual([["status_em", "2026-12-13T15:00:00.000Z"]]);
    expect(chamadas("eq")).toEqual([["origem->>chave", "estoque:convite"]]);
    expect(chamadas("or")).toEqual([]);
  });

  it("junta as três leituras sem repetir o mesmo aviso", async () => {
    supabase.setTableResult("jarvas_insights", { data: [{ id: "i1", chave: "estoque:ruptura" }], error: null });
    const { data, error } = await buscarAvisosParaRepeticao({ desdeIso: "x" });
    expect(error).toBeNull();
    expect(data).toEqual([{ id: "i1", chave: "estoque:ruptura" }]);
  });

  it("devolve o erro para o motor não analisar às cegas", async () => {
    supabase.setTableError("jarvas_insights", { message: "rede" });
    const { data, error } = await buscarAvisosParaRepeticao({ desdeIso: "x" });
    expect(data).toBeNull();
    expect(error).toEqual({ message: "rede" });
  });
});

describe("atualizarAviso e encerrarAvisos", () => {
  const chamadas = (metodo) => supabase.calls.filter((c) => c.method === metodo).map((c) => c.args);

  it("atualiza só o aviso ainda aberto: o que alguém acabou de resolver fica resolvido", async () => {
    await atualizarAviso("i1", { titulo: "T" });
    expect(payloadDe("jarvas_insights", "update")).toEqual({ titulo: "T" });
    expect(chamadas("eq")).toEqual([["id", "i1"]]);
    expect(chamadas("in")).toEqual([["status", ["novo", "lido"]]]);
  });

  it("encerra como resolvido pelo Jarvas, com a hora", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T15:00:00.000Z"));
    await encerrarAvisos(["i1", "i2"]);
    expect(payloadDe("jarvas_insights", "update")).toEqual({
      status: "resolvido", status_por: "Jarvas", status_em: "2026-12-20T15:00:00.000Z",
    });
    expect(chamadas("in")).toEqual([["id", ["i1", "i2"]], ["status", ["novo", "lido"]]]);
    vi.useRealTimers();
  });

  it("lista vazia não chama o banco", async () => {
    await encerrarAvisos([]);
    expect(supabase.calls).toHaveLength(0);
  });
});

describe("registrarAlertaEstoqueNoBanco (M-3)", () => {
  it("chama a função do banco com o tipo e os dados, sem texto montado no aparelho", async () => {
    supabase.setRpcResult("jarvas_registrar_alerta_estoque", { data: "gravado", error: null });
    const r = await registrarAlertaEstoqueNoBanco("oversell", { produto_id: 7, vendido: 3, disponivel: 1 });
    expect(supabase.rpc).toHaveBeenCalledWith("jarvas_registrar_alerta_estoque", {
      p_tipo: "oversell", p_dados: { produto_id: 7, vendido: 3, disponivel: 1 },
    });
    expect(r).toEqual({ data: "gravado", error: null });
  });
});

describe("buscarAvisoAbertoPorChave (caminho de antes da 20270219)", () => {
  const chamadas = (metodo) => supabase.calls.filter((c) => c.method === metodo).map((c) => c.args);

  it("procura um aviso aberto pela chave, lendo só o id", async () => {
    supabase.setTableResult("jarvas_insights", { data: [{ id: "i1" }], error: null });
    const r = await buscarAvisoAbertoPorChave("estoque:oversell:produto:7");
    expect(chamadas("select")).toEqual([["id"]]);
    expect(chamadas("eq")).toEqual([["origem->>chave", "estoque:oversell:produto:7"]]);
    expect(chamadas("in")).toEqual([["status", ["novo", "lido"]]]);
    expect(r).toEqual({ existe: true, error: null });
  });

  it("sem resposta do banco, diz que não sabe", async () => {
    supabase.setTableError("jarvas_insights", { message: "rede" });
    const r = await buscarAvisoAbertoPorChave("x");
    expect(r).toEqual({ existe: false, error: { message: "rede" } });
  });
});
