// @vitest-environment jsdom
//
// TD036, terceira parte (rodada 209): o ajuste do saldo e a entrada de
// mercadoria da tela de Estoque passam pela ajustar_estoque (migration
// 20270211), que só grava com a liberação dada pela senha de um gerente ou
// admin e deixa a trilha de quem ajustou e quem liberou. Antes o ajuste ia por
// upsert direto em public.estoque, que o banco aceitava de qualquer caixa sem
// senha.
//
// Monta o AppProvider de verdade: o que importa é a costura entre o estado
// otimista do CatalogoProvider, a função do banco e o desfazer.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, act } from "@testing-library/react";
import { filaOffline } from "@/lib/offline/filaApp";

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

import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { reportarFalha, reportarInconsistencia } from "@/lib/observabilidade";
import { AppProvider } from "./AppContext";
import { useContextoCompleto } from "@/test/contextoCompleto";
import {
  LIBERACAO_VENCIDA,
  ESTOQUE_SEM_INTERNET,
  MENSALIDADE_NO_ESTOQUE,
  ESTOQUE_SEM_CONFIRMACAO,
} from "@/features/estoque/regras/liberacaoEstoque";

/** Tudo que foi direto para tabela (não RPC), na ordem. */
let chamadasTabela = [];

function comTabelasVazias() {
  mockSupabase.from.mockImplementation((tabela) => {
    const builder = { metodo: null };
    for (const m of ["select", "eq", "neq", "order", "limit", "in", "single", "maybeSingle", "gte", "lte", "not", "or"]) {
      builder[m] = vi.fn(() => builder);
    }
    builder.then = (ok, falha) => Promise.resolve({ data: [], error: null }).then(ok, falha);
    const api = {};
    for (const m of ["select", "insert", "update", "delete", "upsert"]) {
      api[m] = vi.fn((...args) => {
        chamadasTabela.push({ tabela, metodo: m, args });
        builder.metodo = m;
        return builder;
      });
    }
    return api;
  });
}

const upsertsEm = (tabela) =>
  chamadasTabela.filter((c) => c.tabela === tabela && c.metodo === "upsert").map((c) => c.args[0]);

/** Resultado por nome de função; as que não estão no mapa respondem vazio. */
let respostas = {};
const comRpc = (mapa) => { respostas = mapa; };
const argsRpc = (nome) => mockSupabase.rpc.mock.calls.filter(([fn]) => fn === nome).map(([, args]) => args);

const AJUSTOU = (quantidade, minimo = 5) => ({
  data: { ajustado: true, quantidade, minimo, saldo_antes: 8, autorizado_por: "Gil Gerente", ate: "2026-12-18T22:00:00Z" },
  error: null,
});
const erroRpc = (error) => ({ data: null, error });
const SEM_FUNCAO = erroRpc({ code: "PGRST202", message: "Could not find the function public.ajustar_estoque in the schema cache" });

function montar() {
  const app = { current: null };
  function Sonda() {
    app.current = useContextoCompleto();
    return null;
  }
  render(<AppProvider><Sonda /></AppProvider>);
  return app;
}

/** Põe um saldo na memória do app, como a carga do bootstrap faria. */
async function comSaldo(app, produtoId, quantidade) {
  comRpc({ ajustar_estoque: AJUSTOU(quantidade) });
  await act(async () => { await app.current.updateEstoque(produtoId, quantidade); });
  vi.clearAllMocks();
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  chamadasTabela = [];
  respostas = {};
  comTabelasVazias();
  mockSupabase.rpc.mockImplementation((nome) => Promise.resolve(respostas[nome] ?? { data: null, error: null }));
});

describe("CatalogoProvider, ajuste do saldo pela ajustar_estoque (TD036, rodada 209)", () => {
  it("o ajuste vai pela função, com o modo saldo, o número absoluto e uma chave, sem upsert na tabela", async () => {
    comRpc({ ajustar_estoque: AJUSTOU(25) });
    const app = montar();

    let retorno;
    await act(async () => { retorno = await app.current.updateEstoque(1, 25); });

    expect(retorno).toEqual({ error: null });
    const [args] = argsRpc("ajustar_estoque");
    expect(args).toMatchObject({ p_produto_id: 1, p_modo: "saldo", p_quantidade: 25 });
    expect(typeof args.p_op_id).toBe("string");
    expect(args.p_op_id.length).toBeGreaterThan(0);
    expect(upsertsEm("estoque")).toHaveLength(0);
    expect(app.current.estoque[1]).toBe(25);
    expect(app.current.estoqueMinimos[1]).toBe(5);
    expect(emitirEvento).toHaveBeenCalledWith("estoque.ajustado", "estoque", { produto_id: 1, quantidade: 25 }, undefined);
  });

  it("zerar continua sendo um ajuste legítimo", async () => {
    comRpc({ ajustar_estoque: AJUSTOU(0) });
    const app = montar();

    await act(async () => { await app.current.updateEstoque(1, 0); });

    expect(argsRpc("ajustar_estoque")[0]).toMatchObject({ p_modo: "saldo", p_quantidade: 0 });
    expect(app.current.estoque[1]).toBe(0);
  });

  it("vale o saldo que o banco devolveu (a gravação reenviada devolve o de agora)", async () => {
    comRpc({ ajustar_estoque: { data: { ajustado: true, repetido: true, quantidade: 31, minimo: 4 }, error: null } });
    const app = montar();

    await act(async () => { await app.current.updateEstoque(1, 25); });

    expect(app.current.estoque[1]).toBe(31);
    expect(app.current.estoqueMinimos[1]).toBe(4);
  });

  it("saldo ou mínimo do banco que não é número finito não entra na tela (ajuste 1 da revisão)", async () => {
    // O numeric do banco não tem teto: um número gigante chega no JSON e o
    // JavaScript lê como infinito. Fica o número digitado e o mínimo de antes.
    const app = montar();
    await comSaldo(app, 1, 8);
    comRpc({ ajustar_estoque: { data: { ajustado: true, quantidade: Infinity, minimo: "1e400" }, error: null } });

    let retorno;
    await act(async () => { retorno = await app.current.updateEstoque(1, 25); });

    expect(retorno).toEqual({ error: null });
    expect(app.current.estoque[1]).toBe(25);
    expect(app.current.estoqueMinimos[1]).toBe(5);
  });

  it("cada gravação leva uma chave própria", async () => {
    comRpc({ ajustar_estoque: AJUSTOU(25) });
    const app = montar();

    await act(async () => { await app.current.updateEstoque(1, 25); });
    await act(async () => { await app.current.updateEstoque(1, 25); });

    const [primeira, segunda] = argsRpc("ajustar_estoque");
    expect(segunda.p_op_id).not.toBe(primeira.p_op_id);
  });

  it("mostra o número na hora (otimista) e desfaz quando a liberação venceu no banco", async () => {
    const app = montar();
    await comSaldo(app, 1, 8);

    let soltar;
    mockSupabase.rpc.mockImplementation(() => new Promise((r) => { soltar = r; }));
    let pendente;
    await act(async () => { pendente = app.current.updateEstoque(1, 25); });
    expect(app.current.estoque[1]).toBe(25);

    let retorno;
    await act(async () => {
      soltar(erroRpc({ code: "GME01", message: LIBERACAO_VENCIDA }));
      retorno = await pendente;
    });

    expect(retorno.error).toEqual({ code: "liberacao_vencida", message: LIBERACAO_VENCIDA });
    expect(app.current.estoque[1]).toBe(8);
    // A liberação vencida é regra, não falha do sistema.
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("produto que não tinha linha volta a não ter quando o ajuste é recusado", async () => {
    comRpc({ ajustar_estoque: erroRpc({ code: "42501", message: "Seu usuário não tem a permissão Estoque. O dono pode liberar em Configurações, Usuários." }) });
    const app = montar();

    let retorno;
    await act(async () => { retorno = await app.current.updateEstoque(7, 12); });

    expect(retorno.error.code).toBe("recusado");
    expect(retorno.error.message).toMatch(/permissão Estoque/);
    expect(app.current.estoque).not.toHaveProperty("7");
  });

  it("sem internet diz que precisa de conexão, desfaz, não vai para a fila e não conta como falha do sistema", async () => {
    comRpc({ ajustar_estoque: erroRpc({ message: "TypeError: Failed to fetch" }) });
    const app = montar();

    let retorno;
    await act(async () => { retorno = await app.current.updateEstoque(1, 25); });

    expect(retorno.error).toEqual({ code: "sem_conexao", message: ESTOQUE_SEM_INTERNET });
    expect(app.current.estoque).not.toHaveProperty("1");
    expect(await filaOffline.listar()).toHaveLength(0);
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("a mensalidade bloqueada tem a frase de onde resolver", async () => {
    comRpc({ ajustar_estoque: erroRpc({ code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." }) });
    const app = montar();

    let retorno;
    await act(async () => { retorno = await app.current.updateEstoque(1, 25); });

    expect(retorno.error).toEqual({ code: "mensalidade_atrasada", message: MENSALIDADE_NO_ESTOQUE });
  });

  it("erro desconhecido desfaz e fica registrado como falha, sem texto técnico com código conhecido", async () => {
    comRpc({ ajustar_estoque: erroRpc({ code: "XX000", message: "algo quebrou" }) });
    const app = montar();

    let retorno;
    await act(async () => { retorno = await app.current.updateEstoque(1, 25); });

    expect(retorno.error).toBeTruthy();
    expect(["liberacao_vencida", "sem_conexao", "recusado", "mensalidade_atrasada"]).not.toContain(retorno.error.code);
    expect(reportarFalha).toHaveBeenCalled();
    expect(app.current.estoque).not.toHaveProperty("1");
  });

  it("resposta sem dizer que gravou desfaz e avisa", async () => {
    comRpc({ ajustar_estoque: { data: null, error: null } });
    const app = montar();

    let retorno;
    await act(async () => { retorno = await app.current.updateEstoque(1, 25); });

    expect(retorno.error).toEqual({ code: "resposta_inesperada", message: ESTOQUE_SEM_CONFIRMACAO });
    expect(reportarInconsistencia).toHaveBeenCalled();
    expect(app.current.estoque).not.toHaveProperty("1");
  });

  it("quantidade inválida é recusada antes de encostar no banco", async () => {
    const app = montar();

    for (const valor of [NaN, Infinity, -Infinity, undefined, "abc", {}, null, "", "   "]) {
      let retorno;
      await act(async () => { retorno = await app.current.updateEstoque(1, valor); });
      expect(retorno.error, `saldo ${String(valor)} deveria ser recusado`).toBeTruthy();
    }
    expect(argsRpc("ajustar_estoque")).toHaveLength(0);
    expect(upsertsEm("estoque")).toHaveLength(0);
  });

  it("banco ainda sem a função: grava pelo caminho de antes, até a migration rodar", async () => {
    comRpc({ ajustar_estoque: SEM_FUNCAO });
    const app = montar();

    let retorno;
    await act(async () => { retorno = await app.current.updateEstoque(1, 25); });

    expect(retorno).toEqual({ error: null });
    expect(upsertsEm("estoque")).toContainEqual(expect.objectContaining({ produto_id: 1, quantidade: 25 }));
    expect(app.current.estoque[1]).toBe(25);
  });
});

describe("CatalogoProvider, entrada de mercadoria pela ajustar_estoque (TD036, rodada 209)", () => {
  it("a entrada da tela vai pela função, com o modo entrada e o quanto entrou, e vale o saldo do banco", async () => {
    comRpc({ ajustar_estoque: AJUSTOU(48) });
    const app = montar();
    await comSaldo(app, 1, 40);
    comRpc({ ajustar_estoque: AJUSTOU(48) });

    let retorno;
    await act(async () => { retorno = await app.current.registrarEntradaNoEstoque(1, 5); });

    expect(retorno).toEqual({ error: null });
    expect(argsRpc("ajustar_estoque")[0]).toMatchObject({ p_produto_id: 1, p_modo: "entrada", p_quantidade: 5 });
    expect(argsRpc("entrada_estoque")).toHaveLength(0);
    // Outro aparelho deu entrada no meio: vale o 48 do banco, não o 45 da tela.
    expect(app.current.estoque[1]).toBe(48);
    expect(emitirEvento).toHaveBeenCalledWith("estoque.entrada", "estoque", { produto_id: 1, quantidade: 5 }, undefined);
  });

  it("saldo do banco que não é número finito não entra na tela: fica a soma (ajuste 1 da revisão)", async () => {
    const app = montar();
    await comSaldo(app, 1, 40);
    comRpc({ ajustar_estoque: { data: { ajustado: true, quantidade: Infinity, minimo: 5 }, error: null } });

    await act(async () => { await app.current.registrarEntradaNoEstoque(1, 5); });

    expect(app.current.estoque[1]).toBe(45);
  });

  it("mostra a soma na hora e desfaz quando a liberação venceu", async () => {
    const app = montar();
    await comSaldo(app, 1, 40);

    let soltar;
    mockSupabase.rpc.mockImplementation(() => new Promise((r) => { soltar = r; }));
    let pendente;
    await act(async () => { pendente = app.current.registrarEntradaNoEstoque(1, 5); });
    expect(app.current.estoque[1]).toBe(45);

    let retorno;
    await act(async () => {
      soltar(erroRpc({ code: "GME01", message: LIBERACAO_VENCIDA }));
      retorno = await pendente;
    });
    expect(retorno.error.code).toBe("liberacao_vencida");
    expect(app.current.estoque[1]).toBe(40);
  });

  it("entrada inválida é recusada antes de encostar no banco", async () => {
    const app = montar();
    for (const valor of [0, -3, NaN, Infinity, null, undefined, "abc"]) {
      let retorno;
      await act(async () => { retorno = await app.current.registrarEntradaNoEstoque(1, valor); });
      expect(retorno.error, `entrada de ${String(valor)} deveria ser recusada`).toBeTruthy();
    }
    expect(mockSupabase.rpc).not.toHaveBeenCalledWith("ajustar_estoque", expect.anything());
  });

  // TD037 (rodada 333, decisão do dono de 26/12/2026): a entrada_estoque, que
  // soma sem senha e sem trilha, é só do gerente e do administrador (migration
  // 20270512). O app não a chama mais por nenhum caminho: a entrada da tela é
  // sempre a da senha.
  it("banco ainda sem a ajustar_estoque: a entrada não cai na entrada_estoque, desfaz a soma e avisa (TD037)", async () => {
    comRpc({ ajustar_estoque: SEM_FUNCAO, entrada_estoque: { data: [{ quantidade: 45, minimo: 10 }], error: null } });
    const app = montar();
    await comSaldo(app, 1, 40);
    comRpc({ ajustar_estoque: SEM_FUNCAO, entrada_estoque: { data: [{ quantidade: 45, minimo: 10 }], error: null } });

    let retorno;
    await act(async () => { retorno = await app.current.registrarEntradaNoEstoque(1, 5); });

    expect(argsRpc("entrada_estoque")).toHaveLength(0);
    expect(retorno.error).toBeTruthy();
    expect(app.current.estoque[1]).toBe(40);
    expect(emitirEvento).toHaveBeenCalledWith("estoque.entrada.falhou", "estoque", expect.objectContaining({ produto_id: 1, quantidade: 5 }), undefined);
    expect(emitirEvento).not.toHaveBeenCalledWith("estoque.entrada", "estoque", expect.anything(), undefined);
  });

  it("o catálogo não oferece mais a entrada sem senha (TD037)", () => {
    const app = montar();

    expect(app.current.entradaEstoque).toBeUndefined();
    expect(typeof app.current.registrarEntradaNoEstoque).toBe("function");
  });

  it("o mínimo continua gravando direto, sem senha", async () => {
    const app = montar();

    await act(async () => { await app.current.setMinimoEstoque(1, 12); });

    expect(upsertsEm("estoque")).toContainEqual(expect.objectContaining({ produto_id: 1, minimo: 12 }));
    expect(upsertsEm("estoque")[0]).not.toHaveProperty("quantidade");
    expect(argsRpc("ajustar_estoque")).toHaveLength(0);
  });
});
