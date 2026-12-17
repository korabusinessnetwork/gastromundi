// @vitest-environment jsdom
//
// TD009 etapa 3 — os dois caminhos de venda que sobraram fora do `addSale`.
//
// `cancelarVendaFechada` antes marcava `data.cancelada` no blob de `sales` e
// APAGAVA as linhas de `vendas`, `venda_itens` e `venda_pagamentos`. Sem o
// blob, apagar apagaria a venda cancelada do banco inteiro, auditoria junto.
// Agora ele marca as colunas novas e preserva as filhas.
//
// `reenviarVendaOffline` roda toda vez que o dreno passa. O `upsert` antigo
// protegia a LINHA e não o EVENTO: cada passada reemitia `venda.finalizada`.
// Com `jaExistia` no retorno, o evento só sai quando a venda gravou de fato
// (pendência 6 do ADR-013).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, act, waitFor } from "@testing-library/react";

const mockSupabase = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(() => Promise.resolve({ data: null, error: null })),
  channel: vi.fn(() => {
    const ch = { on: vi.fn(() => ch), subscribe: vi.fn(() => ch) };
    return ch;
  }),
  removeChannel: vi.fn(),
  auth: {
    getSession: vi.fn(() => Promise.resolve({ data: { session: null } })),
    signOut: vi.fn(() => Promise.resolve({ error: null })),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
  },
}));
const mockPersistir = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({
  reportarFalha: vi.fn(),
  reportarInconsistencia: vi.fn(),
  setTenantObservabilidade: vi.fn(),
}));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })),
  moduloHabilitado: () => true,
  addonHabilitado: () => false,
}));
vi.mock("@/features/caixa/regras/vendas", async (importOriginal) => ({
  ...(await importOriginal()),
  persistirVendaNormalizada: mockPersistir,
}));

import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { reportarInconsistencia, reportarFalha } from "@/lib/observabilidade";
import { AppProvider } from "./AppContext";
import { avisosDoCancelamento } from "@/features/caixa/regras/avisosDoCancelamento";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { abrirSessaoDeTeste } from "@/test/sessaoDeTeste";

/** Toda chamada `from(x).metodo(...)` registrada, para conferir o que o app fez. */
let chamadas;
/** Resposta do `update` em `vendas` — o que muda entre um teste e outro. */
let respostaUpdateVendas;
/** Resposta trocada por tabela e método, ex.: `respostas["nfce_emitidas.select"]`. */
let respostas;

function montarSupabase() {
  chamadas = [];
  respostaUpdateVendas = { data: [{ id: "venda-1" }], error: null };
  respostas = {};

  mockSupabase.from.mockImplementation((tabela) => {
    const registrar = (metodo, payload, opcoes) => chamadas.push({ tabela, metodo, payload, opcoes });

    const criarBuilder = (resposta) => {
      const builder = {};
      for (const m of ["select", "eq", "neq", "order", "limit", "in", "single", "maybeSingle", "gte", "lte", "not", "or"]) {
        builder[m] = vi.fn(() => builder);
      }
      builder.then = (ok, falha) => Promise.resolve(resposta()).then(ok, falha);
      return builder;
    };

    const api = {};
    for (const m of ["select", "insert", "delete", "upsert"]) {
      api[m] = vi.fn((payload) => {
        registrar(m, payload);
        return criarBuilder(() => respostas[`${tabela}.${m}`] ?? { data: [], error: null });
      });
    }
    api.update = vi.fn((payload, opcoes) => {
      registrar("update", payload, opcoes);
      return criarBuilder(() => (tabela === "vendas" ? respostaUpdateVendas : respostas[`${tabela}.update`] ?? { data: [], error: null }));
    });
    return api;
  });
}

function capturarApp(alvo) {
  return function Sonda() {
    alvo.current = useContextoCompleto();
    return null;
  };
}

function montar() {
  const app = { current: null };
  const Sonda = capturarApp(app);
  render(
    <AppProvider>
      <Sonda />
    </AppProvider>,
  );
  return app;
}

const venda = { id: "venda-1", comanda: "5", total: 30, items: [{ id: 1, name: "X", price: 30, qty: 1 }] };

/** Semeia a venda no estado local pelo caminho normal, sem tocar no banco. */
async function comVendaFechada(app, vendaSemeada = venda) {
  mockPersistir.mockResolvedValue({ ok: true, jaExistia: false, cabecalhoGravado: true, falhas: [] });
  await act(async () => {
    await app.current.addSale(vendaSemeada);
  });
  chamadas.length = 0;
  vi.mocked(emitirEvento).mockClear();
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  mockSupabase.auth.getSession.mockResolvedValue({ data: { session: null } });
  montarSupabase();
});

describe("cancelarVendaFechada, cancelar é marcar, não apagar (TD009 etapa 3)", () => {
  // R-07: cancelar a venda devolve ao estoque o que ela tinha baixado, e
  // avisa quando há nota fiscal autorizada para cancelar.
  it("devolve o estoque dos produtos da venda", async () => {
    const app = montar();
    await comVendaFechada(app);
    mockSupabase.rpc.mockClear();
    await act(async () => {
      await app.current.cancelarVendaFechada("venda-1", "cliente desistiu");
    });
    const entradas = mockSupabase.rpc.mock.calls.filter(([nome]) => nome === "entrada_estoque");
    expect(entradas).toHaveLength(1);
    expect(entradas[0][1]).toMatchObject({ p_produto_id: "1", p_delta: 1 });
  });

  it("sem nota autorizada, o retorno diz que não há nota para cancelar", async () => {
    const app = montar();
    await comVendaFechada(app);
    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu");
    });
    expect(retorno).toEqual({ error: null, notaAutorizada: false, pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [] } });
    expect(chamadas.some((c) => c.tabela === "nfce_emitidas" && c.metodo === "select")).toBe(true);
  });

  it("marca as colunas de cancelamento em vendas", async () => {
    const app = montar();
    await comVendaFechada(app);

    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu");
    });

    expect(retorno).toMatchObject({ error: null });
    const update = chamadas.find((c) => c.tabela === "vendas" && c.metodo === "update");
    expect(update.payload).toMatchObject({ cancelada: true, motivo_cancelamento: "cliente desistiu" });
    expect(update.payload.cancelada_em).toEqual(expect.any(String));
  });

  it("não apaga NADA, nem o lançamento financeiro", async () => {
    const app = montar();
    await comVendaFechada(app);

    await act(async () => {
      await app.current.cancelarVendaFechada("venda-1", "erro do caixa");
    });

    const apagadas = chamadas.filter((c) => c.metodo === "delete").map((c) => c.tabela);
    expect(apagadas).not.toContain("venda_itens");
    expect(apagadas).not.toContain("venda_pagamentos");
    expect(apagadas).not.toContain("vendas");
    // O lançamento TAMBÉM deixou de ser apagado (migração 20261217). Duas
    // razões, e a segunda é a que decide:
    //
    //   1. Um fiado desfeito precisa continuar aparecendo no Financeiro
    //      como desfeito. Apagando, o histórico do cliente fica com um
    //      buraco sem nome e ninguém sabe que houve uma venda ali.
    //   2. O banco agora RECUSA o DELETE nessa tabela (policy RESTRICTIVE).
    //      Manter o delete não o tornaria verdade: ele passaria a apagar 0
    //      linhas em silêncio, e a venda cancelada ficaria com a conta a
    //      receber viva — pior que qualquer um dos dois comportamentos.
    expect(apagadas).not.toContain("lancamentos");
  });

  it("marca o lançamento como cancelado, com quem e por quê", async () => {
    const app = montar();
    await comVendaFechada(app);

    await act(async () => {
      await app.current.cancelarVendaFechada("venda-1", "erro do caixa");
    });

    const update = chamadas.find((c) => c.tabela === "lancamentos" && c.metodo === "update");
    expect(update).toBeDefined();
    expect(update.payload).toMatchObject({
      status: "cancelado",
      motivo_cancelamento: "erro do caixa",
    });
    expect(update.payload.cancelado_em).toEqual(expect.any(String));
  });

  it("a venda cancelada fica marcada no estado local", async () => {
    const app = montar();
    await comVendaFechada(app);

    await act(async () => {
      await app.current.cancelarVendaFechada("venda-1", "cliente desistiu");
    });

    const local = app.current.sales.find((s) => s.id === "venda-1");
    expect(local).toMatchObject({ cancelada: true, motivoCancelamento: "cliente desistiu" });
  });

  it("migration pendente (42703) falha com mensagem explícita, sem fingir sucesso", async () => {
    const app = montar();
    await comVendaFechada(app);
    respostaUpdateVendas = { data: null, error: { code: "42703", message: 'column "cancelada" does not exist' } };

    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu");
    });

    expect(retorno.error.code).toBe("migration_pendente");
    expect(retorno.error.message).toContain("20260920_vendas_cancelamento");
    expect(reportarInconsistencia).toHaveBeenCalled();
    // Fingir que cancelou seria pior que o erro: a venda seguiria no relatório
    // e o operador não saberia. O estado local não muda.
    expect(app.current.sales.find((s) => s.id === "venda-1").cancelada).toBeFalsy();
  });

  it("update que não pega linha nenhuma (RLS) não vira cancelamento silencioso", async () => {
    const app = montar();
    await comVendaFechada(app);
    respostaUpdateVendas = { data: [], error: null };

    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu");
    });

    expect(retorno.error.code).toBe("no_rows_updated");
    expect(app.current.sales.find((s) => s.id === "venda-1").cancelada).toBeFalsy();
  });
});

describe("reenviarVendaOffline, idempotência do evento (ADR-013 pendência 6)", () => {
  // Rodada 193 (C9): a fila só é reenviada com alguém logado.
  beforeEach(() => abrirSessaoDeTeste(mockSupabase));

  /** Enfileira a venda e deixa o dreno passar (o efeito dispara sozinho). */
  async function drenar(app) {
    await act(async () => {
      app.current.enfileirarOffline({ tipo: "insert_venda", payload: { id: venda.id, data: venda } });
    });
    await waitFor(() => expect(mockPersistir).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });
  }

  it("venda que já existia no banco não reemite venda.finalizada", async () => {
    mockPersistir.mockResolvedValue({ ok: true, jaExistia: true, cabecalhoGravado: true, falhas: [] });
    const app = montar();
    await waitFor(() => expect(app.current.loading).toBe(false));

    await drenar(app);

    const finalizadas = vi.mocked(emitirEvento).mock.calls.filter((c) => c[0] === "venda.finalizada");
    expect(finalizadas).toHaveLength(0);
  });

  it("venda que gravou agora emite venda.finalizada uma vez", async () => {
    mockPersistir.mockResolvedValue({ ok: true, jaExistia: false, cabecalhoGravado: true, falhas: [] });
    const app = montar();
    await waitFor(() => expect(app.current.loading).toBe(false));

    await drenar(app);

    const finalizadas = vi.mocked(emitirEvento).mock.calls.filter((c) => c[0] === "venda.finalizada");
    expect(finalizadas).toHaveLength(1);
    expect(finalizadas[0][2]).toMatchObject({ venda_id: "venda-1" });
  });

  it("cabeçalho que não gravou devolve erro e a venda não sai da fila por sucesso falso", async () => {
    const erro = { message: "TypeError: Failed to fetch" };
    mockPersistir.mockResolvedValue({ ok: false, jaExistia: false, cabecalhoGravado: false, falhas: [{ etapa: "vendas", error: erro }] });
    const app = montar();
    await waitFor(() => expect(app.current.loading).toBe(false));

    await drenar(app);

    const finalizadas = vi.mocked(emitirEvento).mock.calls.filter((c) => c[0] === "venda.finalizada");
    expect(finalizadas).toHaveLength(0);
    // Erro de rede: o dreno para e a venda continua pendente.
    expect(app.current.pendenciasOffline).toBeGreaterThan(0);
  });

  it("o reenvio não escreve em sales", async () => {
    mockPersistir.mockResolvedValue({ ok: true, jaExistia: false, cabecalhoGravado: true, falhas: [] });
    const app = montar();
    await waitFor(() => expect(app.current.loading).toBe(false));

    await drenar(app);

    expect(chamadas.filter((c) => c.tabela === "sales" && c.metodo !== "select")).toHaveLength(0);
  });
});


// Item 4 da varredura de 2026-12-16: o cancelamento terminava como sucesso
// total mesmo quando a consulta da nota falhava, o Financeiro não registrava o
// cancelamento ou um produto não voltava ao estoque. Agora o retorno diz o que
// ficou pendente, para a janela avisar em vez de fechar calada.
describe("cancelarVendaFechada devolve o que ficou pendente", () => {
  const cancelar = async (app) => {
    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu");
    });
    return retorno;
  };

  it("consulta da nota que falha vira \"não sei\" (null), não \"sem nota\"", async () => {
    const app = montar();
    await comVendaFechada(app);
    respostas["nfce_emitidas.select"] = { data: null, error: { message: "JWT expired" } };
    const retorno = await cancelar(app);
    expect(retorno.error).toBeNull();
    expect(retorno.notaAutorizada).toBeNull();
  });

  it("com nota autorizada, devolve true", async () => {
    const app = montar();
    await comVendaFechada(app);
    respostas["nfce_emitidas.select"] = { data: [{ id: "n1" }], error: null };
    const retorno = await cancelar(app);
    expect(retorno.notaAutorizada).toBe(true);
  });

  it("Financeiro que não registra o cancelamento vira pendência e é reportado", async () => {
    const app = montar();
    await comVendaFechada(app);
    respostas["lancamentos.update"] = { data: null, error: { code: "42501", message: "permission denied" } };
    const retorno = await cancelar(app);
    expect(retorno.error).toBeNull();
    expect(retorno.pendencias.financeiroNaoCancelado).toBe(true);
    expect(reportarFalha).toHaveBeenCalled();
  });

  it("produto que não volta ao estoque vira pendência com o nome", async () => {
    const app = montar();
    await comVendaFechada(app);
    mockSupabase.rpc.mockImplementation((nome) =>
      Promise.resolve(nome === "entrada_estoque"
        ? { data: null, error: { code: "42501", message: "permission denied" } }
        : { data: null, error: null }));
    try {
      const retorno = await cancelar(app);
      expect(retorno.error).toBeNull();
      expect(retorno.pendencias.estoqueNaoDevolvido).toHaveLength(1);
      expect(retorno.pendencias.estoqueNaoDevolvido[0]).toMatchObject({ produto_id: "1" });
    } finally {
      mockSupabase.rpc.mockImplementation(() => Promise.resolve({ data: null, error: null }));
    }
  });
});

// Rodada 189, ajuste da revisão do C1. Com a receita do caixa gravando, toda
// venda cobrada pelo caixa tem lançamento, e quem cancela é a própria sessão
// do caixa (a senha do gerente só autoriza). O caixa não tem regra de UPDATE
// nem de SELECT em `lancamentos`: o banco responde sem erro e sem linha
// nenhuma, e a venda cancelada continuava somando no Financeiro sem aviso.
describe("cancelarVendaFechada, lançamento que o banco não deixou cancelar", () => {
  const vendaCobrada = {
    ...venda,
    pagamentos: [{ metodo: "fiado", valor: 30 }],
  };
  const cancelar = async (app) => {
    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu");
    });
    return retorno;
  };

  it("pede ao banco a contagem das linhas que o cancelamento pegou", async () => {
    const app = montar();
    await comVendaFechada(app, vendaCobrada);
    await cancelar(app);
    const update = chamadas.find((c) => c.tabela === "lancamentos" && c.metodo === "update");
    expect(update.opcoes).toEqual({ count: "exact" });
  });

  it("banco do caixa (sem erro e nenhuma linha) vira pendência e a janela avisa", async () => {
    const app = montar();
    await comVendaFechada(app, vendaCobrada);
    respostas["lancamentos.update"] = { data: null, error: null, count: 0 };
    const retorno = await cancelar(app);
    expect(retorno.error).toBeNull();
    expect(retorno.pendencias.financeiroNaoCancelado).toBe(true);
    expect(reportarInconsistencia).toHaveBeenCalledWith(
      "write afetou 0 linhas",
      expect.objectContaining({ acao: "cancelarLancamentosDaVenda", tabela: "lancamentos", venda_id: "venda-1" }),
    );
    expect(avisosDoCancelamento(retorno)).toContainEqual(expect.stringContaining("o Financeiro não registrou o cancelamento"));
  });

  it("lançamento cancelado de fato não vira pendência", async () => {
    const app = montar();
    await comVendaFechada(app, vendaCobrada);
    respostas["lancamentos.update"] = { data: null, error: null, count: 1 };
    const retorno = await cancelar(app);
    expect(retorno.pendencias.financeiroNaoCancelado).toBe(false);
    expect(reportarInconsistencia).not.toHaveBeenCalled();
  });

  it("venda que não cobrou nada não tem lançamento, e zero linhas não é pendência", async () => {
    const app = montar();
    await comVendaFechada(app, { ...venda, total: 0, pagamentos: [{ metodo: "dinheiro", valor: 0 }] });
    respostas["lancamentos.update"] = { data: null, error: null, count: 0 };
    const retorno = await cancelar(app);
    expect(retorno.pendencias.financeiroNaoCancelado).toBe(false);
    expect(avisosDoCancelamento(retorno)).toEqual([]);
  });
});
