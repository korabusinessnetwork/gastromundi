// @vitest-environment jsdom
//
// TD046 e TD044 (rodada 213, migration 20270215): abrir e fechar o caixa pelas
// funções do banco, e a retirada maior que a gaveta recusada no banco.
//
// Antes, abrir gravava três chaves da config direto (fundo, sessão com a hora
// do aparelho e caixa aberto), em três gravações, e fechar gravava o fechamento
// e depois o caixa fechado, em duas. Pela API, a caixa reabria o caixa e zerava
// a soma das retiradas sem senha. Agora abrir_caixa e fechar_caixa gravam tudo
// numa transação só, com a hora do servidor, e recusam o caixa já aberto ou já
// fechado. Estes testes prendem o lado do app: a chamada sai com o que o banco
// espera, o que o banco gravou vai para a tela, as recusas viram a frase certa,
// e o banco que ainda não tem as funções cai no caminho de antes.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, act, waitFor } from "@testing-library/react";

const mockSupabase = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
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

vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({
  emitirEvento: vi.fn(),
  registrarInsight: vi.fn(() => Promise.resolve({ error: null })),
  buscarInsights: vi.fn(() => Promise.resolve({ data: [], error: null })),
}));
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

import { AppProvider } from "./AppContext";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { abrirSessaoDeTeste } from "@/test/sessaoDeTeste";
import { reportarFalha, reportarInconsistencia } from "@/lib/observabilidade";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { storageFilaOffline } from "@/lib/offline/filaApp";
import { CHAVE_FILA_PENDING } from "@/lib/offline/fila";
import {
  CAIXA_JA_ABERTO,
  CAIXA_JA_FECHADO,
  CAIXA_JA_FECHADO_TENTATIVA_ANTERIOR,
  CAIXA_SEM_INTERNET,
  MENSALIDADE_NO_CAIXA,
  ABERTURA_NAO_REGISTRADA,
  FECHAMENTO_NAO_REGISTRADO,
  ABERTURA_SEM_CONFIRMACAO,
  FECHAMENTO_SEM_CONFIRMACAO,
} from "@/features/caixa/regras/caixaNoBanco";

let chamadasTabela = [];
/** O que cada RPC e cada escrita devolvem: `rpc.<nome>` ou `<tabela>.<metodo>`. */
let respostas = {};
/** As linhas da config que o banco tem agora (a carga e a releitura do caixa). */
let configNoBanco = [];
/** As linhas de fechamentos que o banco tem agora (a carga e a releitura do ajuste A-01). */
let fechamentosNoBanco = [];

function comTabelas() {
  mockSupabase.from.mockImplementation((tabela) => {
    let metodo = "select";
    const builder = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "in", "gte", "lte", "not", "or", "range"]) {
      builder[m] = vi.fn(() => builder);
    }
    const resposta = () => {
      if (metodo !== "select") return respostas[`${tabela}.${metodo}`] ?? { data: null, error: null };
      if (tabela === "config") return { data: configNoBanco, error: null };
      if (tabela === "fechamentos") return { data: fechamentosNoBanco, error: null };
      return { data: [], error: null };
    };
    builder.single = vi.fn(() => Promise.resolve(resposta()));
    builder.maybeSingle = builder.single;
    builder.then = (ok, falha) => Promise.resolve(resposta()).then(ok, falha);
    const api = {};
    for (const m of ["select", "insert", "update", "delete", "upsert"]) {
      api[m] = vi.fn((...args) => {
        chamadasTabela.push({ tabela, metodo: m, args });
        if (m !== "select") metodo = m;
        return builder;
      });
    }
    return api;
  });
}

const naTabela = (tabela, metodo) => chamadasTabela.filter((c) => c.tabela === tabela && c.metodo === metodo);
const escritas = () => chamadasTabela.filter((c) => c.metodo !== "select");
const argsRpc = (nome) => mockSupabase.rpc.mock.calls.filter(([fn]) => fn === nome).map(([, args]) => args);

const SEM_MIGRATION = { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
const SESSAO_DO_SERVIDOR = "2026-12-19T11:00:00.123Z";

function montar() {
  const app = { current: null };
  function Sonda() {
    app.current = useContextoCompleto();
    return null;
  }
  render(<AppProvider><Sonda /></AppProvider>);
  return app;
}

/** O app aberto com a Ana (admin) logada e a carga terminada. */
async function montarLogado() {
  abrirSessaoDeTeste(mockSupabase);
  const app = montar();
  await waitFor(() => expect(app.current?.currentUser?.username).toBe("ana"));
  await act(async () => {});
  chamadasTabela = [];
  mockSupabase.rpc.mockClear();
  vi.mocked(emitirEvento).mockClear();
  return app;
}

async function abrir(app, fundo) {
  let r;
  await act(async () => { r = await app.current.abrirCaixa(fundo); });
  return r;
}

async function fechar(app, dados) {
  let r;
  await act(async () => { r = await app.current.fecharCaixa(dados); });
  return r;
}

const CONTAGEM = { totalVendas: 100, totalEsperado: 150, totalConferido: 150, conferidoPorMetodo: { dinheiro: 150 }, observacao: null };

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  storageFilaOffline.removeItem?.(CHAVE_FILA_PENDING);
  mockSupabase.auth.getSession.mockResolvedValue({ data: { session: null } });
  chamadasTabela = [];
  respostas = {};
  configNoBanco = [{ key: "caixa_aberto", value: false }, { key: "fundo_atual", value: 0 }];
  fechamentosNoBanco = [];
  comTabelas();
  mockSupabase.rpc.mockImplementation((nome) => Promise.resolve(respostas[`rpc.${nome}`] ?? { data: null, error: null }));
});

describe("abrir o caixa pela função do banco (TD046)", () => {
  it("chama abrir_caixa só com o fundo, sem gravar a config direto, e a tela fica com o que o banco gravou", async () => {
    const app = await montarLogado();
    expect(app.current.caixaAberto).toBe(false);
    respostas["rpc.abrir_caixa"] = { data: { aberto: true, fundo: 150, sessao_aberta_em: SESSAO_DO_SERVIDOR }, error: null };

    const r = await abrir(app, 150);

    expect(argsRpc("abrir_caixa")).toEqual([{ p_fundo: 150 }]);
    expect(escritas()).toEqual([]);
    expect(r).toEqual({ error: null });
    expect(app.current.caixaAberto).toBe(true);
    expect(app.current.fundoAtual).toBe(150);
    // A sessão é a hora do servidor, e não a do aparelho.
    expect(app.current.sessaoAbertaEm).toBe(SESSAO_DO_SERVIDOR);
    expect(emitirEvento).toHaveBeenCalledWith("caixa.aberto", "caixa", {}, "ana");
  });

  it("caixa aberto em outro aparelho: relê o caixa do banco e devolve a frase, sem gravar nada", async () => {
    const app = await montarLogado();
    respostas["rpc.abrir_caixa"] = { data: null, error: { code: "GMC05", message: CAIXA_JA_ABERTO } };
    configNoBanco = [
      { key: "caixa_aberto", value: true }, { key: "fundo_atual", value: 80 }, { key: "sessao_aberta_em", value: SESSAO_DO_SERVIDOR },
    ];

    const r = await abrir(app, 150);

    expect(r.error).toEqual({ code: "caixa_ja_aberto", message: CAIXA_JA_ABERTO });
    expect(app.current.caixaAberto).toBe(true);
    expect(app.current.fundoAtual).toBe(80);
    expect(app.current.sessaoAbertaEm).toBe(SESSAO_DO_SERVIDOR);
    expect(escritas()).toEqual([]);
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("mensalidade, cargo e sem internet: a frase certa, o caixa continua fechado e nada vai para a fila", async () => {
    const app = await montarLogado();
    for (const [error, esperado] of [
      [{ code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." }, { code: "mensalidade_atrasada", message: MENSALIDADE_NO_CAIXA }],
      [{ code: "42501", message: "Seu usuário não pode abrir nem fechar o caixa." }, { code: "recusado", message: "Seu usuário não pode abrir nem fechar o caixa." }],
      [{ message: "TypeError: Failed to fetch" }, { code: "sem_conexao", message: CAIXA_SEM_INTERNET }],
    ]) {
      respostas["rpc.abrir_caixa"] = { data: null, error };
      const r = await abrir(app, 150);
      expect(r.error).toEqual(esperado);
      expect(app.current.caixaAberto).toBe(false);
    }
    expect(escritas()).toEqual([]);
    expect(window.localStorage.getItem(CHAVE_FILA_PENDING)).toBeNull();
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("recusa que não é conhecida: o recado de sempre, e fica registrada como falha", async () => {
    const app = await montarLogado();
    respostas["rpc.abrir_caixa"] = { data: null, error: { code: "XX000", message: "internal error" } };
    const r = await abrir(app, 150);
    expect(r.error).toEqual({ code: "falha", message: ABERTURA_NAO_REGISTRADA });
    expect(reportarFalha).toHaveBeenCalledTimes(1);
    expect(app.current.caixaAberto).toBe(false);
  });

  it("a função respondeu sem dizer que abriu: relê o caixa do banco e pede para conferir", async () => {
    const app = await montarLogado();
    respostas["rpc.abrir_caixa"] = { data: null, error: null };
    const r = await abrir(app, 150);
    expect(r.error).toEqual({ code: "resposta_inesperada", message: ABERTURA_SEM_CONFIRMACAO });
    expect(reportarInconsistencia).toHaveBeenCalledTimes(1);
    expect(app.current.caixaAberto).toBe(false);
  });

  it("banco ainda sem a função: o caminho de antes, as três chaves gravadas na config", async () => {
    const app = await montarLogado();
    respostas["rpc.abrir_caixa"] = SEM_MIGRATION;

    const r = await abrir(app, 150);

    expect(r).toEqual({ error: null });
    const gravadas = naTabela("config", "upsert").map((c) => c.args[0]);
    expect(gravadas.map((g) => g.key).sort()).toEqual(["caixa_aberto", "fundo_atual", "sessao_aberta_em"]);
    expect(gravadas.find((g) => g.key === "fundo_atual").value).toBe(150);
    expect(gravadas.find((g) => g.key === "caixa_aberto").value).toBe(true);
    expect(app.current.caixaAberto).toBe(true);
  });

  it("banco ainda sem a função e a gravação recusada: o recado de sempre, e o caixa continua fechado", async () => {
    const app = await montarLogado();
    respostas["rpc.abrir_caixa"] = SEM_MIGRATION;
    respostas["config.upsert"] = { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };

    const r = await abrir(app, 150);

    expect(r.error).toEqual({ code: "falha", message: ABERTURA_NAO_REGISTRADA });
    expect(app.current.caixaAberto).toBe(false);
  });
});

describe("fechar o caixa pela função do banco (TD046)", () => {
  /** O app com o caixa aberto no banco e na tela. */
  async function comCaixaAberto() {
    configNoBanco = [
      { key: "caixa_aberto", value: true }, { key: "fundo_atual", value: 50 }, { key: "sessao_aberta_em", value: SESSAO_DO_SERVIDOR },
    ];
    const app = await montarLogado();
    expect(app.current.caixaAberto).toBe(true);
    return app;
  }

  it("chama fechar_caixa com a contagem, quem fechou e o fundo, sem gravar direto, e a tela fica com o fechamento que o banco gravou", async () => {
    const app = await comCaixaAberto();
    const gravado = { ...CONTAGEM, id: 1, fundo: 50, user: "Ana", role: "admin", at: "2026-12-19T20:00:00.000Z" };
    respostas["rpc.fechar_caixa"] = { data: { fechado: true, fechamento: { id: 77, created_at: "2026-12-19T20:00:00Z", data: gravado } }, error: null };

    const r = await fechar(app, CONTAGEM);

    const [args] = argsRpc("fechar_caixa");
    expect(args.p_fechamento).toEqual(expect.objectContaining({ ...CONTAGEM, fundo: 50, user: "Ana", role: "admin" }));
    expect(typeof args.p_fechamento.id).toBe("number");
    expect(escritas()).toEqual([]);
    expect(r).toEqual({ error: null, fechamento: gravado });
    expect(app.current.caixaAberto).toBe(false);
    expect(app.current.fechamentos[0]).toEqual(gravado);
    expect(emitirEvento).toHaveBeenCalledWith("caixa.fechado", "caixa", { total_vendas: 100, total_conferido: 150 }, "ana");
  });

  it("caixa fechado em outro aparelho: a tela passa a mostrar o caixa fechado e diz que este fechamento não foi registrado", async () => {
    const app = await comCaixaAberto();
    respostas["rpc.fechar_caixa"] = { data: null, error: { code: "GMC04", message: CAIXA_JA_FECHADO } };
    // O fechamento que o outro aparelho gravou.
    const doOutro = { ...CONTAGEM, id: 9, user: "Bia", role: "caixa", at: "2026-12-19T19:00:00.000Z" };
    fechamentosNoBanco = [{ id: 76, created_at: "2026-12-19T19:00:00Z", data: doOutro }];

    const r = await fechar(app, CONTAGEM);

    expect(r.error).toEqual({ code: "caixa_ja_fechado", message: CAIXA_JA_FECHADO });
    expect(app.current.caixaAberto).toBe(false);
    // Ajuste A-01: a lista do Relatório, aba Fechamentos, relida do banco.
    expect(naTabela("fechamentos", "select")).toHaveLength(1);
    expect(app.current.fechamentos).toEqual([doOutro]);
    expect(escritas()).toEqual([]);
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  // Ajuste A-01 da revisão de segurança: a fechar_caixa gravou, mas a resposta
  // não chegou (o prazo de 20 s). A nova tentativa recebe o caixa já fechado, e
  // a frase "este fechamento não foi registrado" seria falsa para quem tentou.
  for (const [semResposta, resposta] of [
    ["sem internet (o prazo de 20 s)", { data: null, error: { message: "A conexão com o servidor demorou demais (tempo limite). Verifique a internet e tente de novo." } }],
    ["a função respondeu sem dizer que fechou", { data: { fechado: false }, error: null }],
  ]) {
    it(`${semResposta} e, na nova tentativa, o caixa já fechado: a frase não nega o registro e a lista traz o fechamento gravado`, async () => {
      const app = await comCaixaAberto();
      respostas["rpc.fechar_caixa"] = resposta;
      const primeira = await fechar(app, CONTAGEM);
      expect(["sem_conexao", "resposta_inesperada"]).toContain(primeira.error.code);
      expect(app.current.caixaAberto).toBe(true);

      const gravado = { ...CONTAGEM, id: 1, fundo: 50, user: "Ana", role: "admin", at: "2026-12-19T20:00:00.000Z" };
      fechamentosNoBanco = [{ id: 77, created_at: "2026-12-19T20:00:00Z", data: gravado }];
      respostas["rpc.fechar_caixa"] = { data: null, error: { code: "GMC04", message: CAIXA_JA_FECHADO } };
      const segunda = await fechar(app, CONTAGEM);

      expect(segunda.error).toEqual({ code: "caixa_ja_fechado", message: CAIXA_JA_FECHADO_TENTATIVA_ANTERIOR });
      expect(app.current.caixaAberto).toBe(false);
      expect(app.current.fechamentos).toEqual([gravado]);
      expect(escritas()).toEqual([]);
    });
  }

  it("depois de um fechamento confirmado, a tentativa sem resposta de antes não vale mais: o caixa já fechado volta a dizer que este não foi registrado", async () => {
    const app = await comCaixaAberto();
    respostas["rpc.fechar_caixa"] = { data: null, error: { message: "TypeError: Failed to fetch" } };
    await fechar(app, CONTAGEM);
    const gravado = { ...CONTAGEM, id: 1, fundo: 50, user: "Ana", role: "admin", at: "2026-12-19T20:00:00.000Z" };
    respostas["rpc.fechar_caixa"] = { data: { fechado: true, fechamento: { id: 77, created_at: "2026-12-19T20:00:00Z", data: gravado } }, error: null };
    expect((await fechar(app, CONTAGEM)).error).toBe(null);

    respostas["rpc.fechar_caixa"] = { data: null, error: { code: "GMC04", message: CAIXA_JA_FECHADO } };
    expect((await fechar(app, CONTAGEM)).error).toEqual({ code: "caixa_ja_fechado", message: CAIXA_JA_FECHADO });
  });

  it("a releitura dos fechamentos falhou: a lista fica como estava, e a frase do caixa já fechado continua", async () => {
    const app = await comCaixaAberto();
    respostas["rpc.fechar_caixa"] = { data: null, error: { code: "GMC04", message: CAIXA_JA_FECHADO } };
    const lerDeVerdade = mockSupabase.from.getMockImplementation();
    mockSupabase.from.mockImplementation((tabela) => {
      const api = lerDeVerdade(tabela);
      if (tabela !== "fechamentos") return api;
      const falha = { order: () => falha, limit: () => Promise.resolve({ data: null, error: { message: "TypeError: Failed to fetch" } }) };
      return { ...api, select: () => falha };
    });

    const r = await fechar(app, CONTAGEM);

    expect(r.error).toEqual({ code: "caixa_ja_fechado", message: CAIXA_JA_FECHADO });
    expect(app.current.caixaAberto).toBe(false);
    expect(app.current.fechamentos).toEqual([]);
  });

  it("sem internet: a frase da conexão, e o caixa continua aberto", async () => {
    const app = await comCaixaAberto();
    respostas["rpc.fechar_caixa"] = { data: null, error: { message: "TypeError: Failed to fetch" } };
    const r = await fechar(app, CONTAGEM);
    expect(r.error).toEqual({ code: "sem_conexao", message: CAIXA_SEM_INTERNET });
    expect(app.current.caixaAberto).toBe(true);
    expect(app.current.fechamentos).toEqual([]);
  });

  it("a função respondeu sem dizer que fechou: pede para conferir os fechamentos, sem inventar um", async () => {
    const app = await comCaixaAberto();
    respostas["rpc.fechar_caixa"] = { data: { fechado: false }, error: null };
    const r = await fechar(app, CONTAGEM);
    expect(r.error).toEqual({ code: "resposta_inesperada", message: FECHAMENTO_SEM_CONFIRMACAO });
    expect(reportarInconsistencia).toHaveBeenCalledTimes(1);
    expect(app.current.fechamentos).toEqual([]);
  });

  it("banco ainda sem a função: o caminho de antes, o fechamento gravado e depois o caixa fechado", async () => {
    const app = await comCaixaAberto();
    respostas["rpc.fechar_caixa"] = SEM_MIGRATION;

    const r = await fechar(app, CONTAGEM);

    expect(r.error).toBe(null);
    expect(r.statusNaoMudou).toBe(false);
    expect(naTabela("fechamentos", "insert")[0].args[0]).toEqual({ data: expect.objectContaining({ ...CONTAGEM, fundo: 50, user: "Ana" }) });
    expect(naTabela("config", "upsert").map((c) => c.args[0])).toEqual([{ key: "caixa_aberto", value: false }]);
    expect(app.current.caixaAberto).toBe(false);
  });

  it("banco ainda sem a função e o fechamento recusado: o recado de sempre, e o caixa continua aberto", async () => {
    const app = await comCaixaAberto();
    respostas["rpc.fechar_caixa"] = SEM_MIGRATION;
    respostas["fechamentos.insert"] = { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };

    const r = await fechar(app, CONTAGEM);

    expect(r.error).toEqual({ code: "falha", message: FECHAMENTO_NAO_REGISTRADO });
    expect(naTabela("config", "upsert")).toHaveLength(0);
    expect(app.current.caixaAberto).toBe(true);
  });

  it("banco ainda sem a função, fechamento gravado e o caixa aberto recusado: avisa que o status não mudou", async () => {
    const app = await comCaixaAberto();
    respostas["rpc.fechar_caixa"] = SEM_MIGRATION;
    respostas["config.upsert"] = { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };

    const r = await fechar(app, CONTAGEM);

    expect(r.error).toBe(null);
    expect(r.statusNaoMudou).toBe(true);
  });
});

describe("retirada maior que a gaveta recusada no banco (TD044)", () => {
  it("a recusa da gaveta volta com a frase do banco, nada entra na lista e não é falha do sistema", async () => {
    configNoBanco = [{ key: "caixa_aberto", value: true }, { key: "fundo_atual", value: 50 }];
    const app = await montarLogado();
    const frase = "A gaveta tem R$ 80,00, não dá para retirar mais que isso.";
    respostas["rpc.registrar_movimento_caixa"] = { data: null, error: { code: "GMC06", message: frase } };

    let r;
    await act(async () => { r = await app.current.registrarMovimentoCaixa({ tipo: "sangria", valor: 100, motivo: "cofre", disponivel: 500 }); });

    expect(r.error).toEqual({ code: "gaveta_sem_dinheiro", message: frase });
    expect(app.current.movimentosCaixa).toEqual([]);
    expect(reportarFalha).not.toHaveBeenCalled();
  });
});
