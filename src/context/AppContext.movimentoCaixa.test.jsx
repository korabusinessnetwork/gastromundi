// @vitest-environment jsdom
//
// TD036, segunda parte (rodada 208): a sangria e o suprimento passam pela
// função do banco registrar_movimento_caixa (migration 20270210), que confere
// cargo, caixa aberto, limite e, acima do limite, a senha do gerente ou admin,
// e grava o autor pelo login. Antes, a tela conferia a senha e o app fazia o
// INSERT direto em caixa_movimentos com autor e "autorizado por" vindos do app,
// o que o caixa fazia pela API sem senha nenhuma.
//
// Estes testes prendem o lado do app: a chamada sai com o que o banco espera
// (e sem autor nem autorizado), a linha devolvida vai para a lista, as recusas
// viram a frase certa, sem internet não vai para a fila, o pagamento de
// entregador continua como o delivery chama, e o banco que ainda não tem a
// função cai no caminho de antes.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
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
import { logAction } from "@/features/auditoria/dados/logger";
import { storageFilaOffline } from "@/lib/offline/filaApp";
import { CHAVE_FILA_PENDING } from "@/lib/offline/fila";
import {
  SENHA_RECUSADA_NA_RETIRADA,
  CAIXA_FECHADO,
  MOVIMENTO_SEM_INTERNET,
  MOVIMENTO_SEM_CONFIRMACAO,
  MENSALIDADE_NO_MOVIMENTO,
  AUTORIZADO_PELA_SENHA_SEM_NOME,
  senhaNecessaria,
} from "@/features/caixa/regras/movimentoNoBanco";

let chamadasTabela = [];
/** O que cada RPC e cada escrita devolvem: `rpc.<nome>` ou `<tabela>.<metodo>`. */
let respostas = {};
let caixaNoBanco = "true";

function comTabelas() {
  mockSupabase.from.mockImplementation((tabela) => {
    let metodo = "select";
    const builder = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "in", "gte", "lte", "not", "or", "range"]) {
      builder[m] = vi.fn(() => builder);
    }
    const resposta = () => {
      if (metodo !== "select") return respostas[`${tabela}.${metodo}`] ?? { data: null, error: null };
      if (tabela === "config") return { data: [{ key: "caixa_aberto", value: caixaNoBanco }], error: null };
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
const argsRpc = (nome) => mockSupabase.rpc.mock.calls.filter(([fn]) => fn === nome).map(([, args]) => args);

const SEM_MIGRATION = { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
const LINHA = {
  id: "m1", tipo: "sangria", valor: 300, motivo: "levado ao cofre", autor: "ana",
  autorizado_por: "Gil Gerente", created_at: "2026-12-18T12:00:00+00:00",
};
const gravou = (linha = LINHA) => ({ data: { registrado: true, movimento: linha }, error: null });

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
  return app;
}

async function registrar(app, dados) {
  let r;
  await act(async () => { r = await app.current.registrarMovimentoCaixa(dados); });
  return r;
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  storageFilaOffline.removeItem?.(CHAVE_FILA_PENDING);
  mockSupabase.auth.getSession.mockResolvedValue({ data: { session: null } });
  chamadasTabela = [];
  respostas = {};
  caixaNoBanco = "true";
  comTabelas();
  mockSupabase.rpc.mockImplementation((nome) => Promise.resolve(respostas[`rpc.${nome}`] ?? { data: null, error: null }));
});

describe("registrar sangria e suprimento pela função do banco", () => {
  it("chama a função com tipo, valor, motivo e senha, sem gravar direto na tabela, e põe na lista a linha que o banco devolveu", async () => {
    const app = await montarLogado();
    respostas["rpc.registrar_movimento_caixa"] = gravou();
    const r = await registrar(app, { tipo: "sangria", valor: "300,00", motivo: "  levado ao cofre  ", senha: "1234", disponivel: 500 });

    expect(argsRpc("registrar_movimento_caixa")).toEqual([{ p_tipo: "sangria", p_valor: 300, p_motivo: "levado ao cofre", p_senha: "1234" }]);
    expect(naTabela("caixa_movimentos", "insert")).toHaveLength(0);
    expect(r).toEqual({ error: null, movimento: LINHA });
    expect(app.current.movimentosCaixa[0]).toEqual(LINHA);
    // A atividade registra quem autorizou pelo que o banco gravou.
    expect(logAction).toHaveBeenCalledWith("ana", "caixa:sangria", expect.objectContaining({ autorizado_por: "Gil Gerente" }));
  });

  it("abaixo do limite vai sem senha (null), e o banco não recebe autor nem quem autorizou", async () => {
    const app = await montarLogado();
    respostas["rpc.registrar_movimento_caixa"] = gravou({ ...LINHA, valor: 50, autorizado_por: null });
    await registrar(app, { tipo: "sangria", valor: 50, motivo: "cofre", disponivel: 500 });

    const [args] = argsRpc("registrar_movimento_caixa");
    expect(args).toEqual({ p_tipo: "sangria", p_valor: 50, p_motivo: "cofre", p_senha: null });
  });

  it("o pagamento de entregador, chamado como o delivery chama, vai sem senha e o nome que o app manda não vai para o banco", async () => {
    // O delivery não é editado nesta rodada: o teste confere que a chamada dele
    // continua a que este teste faz.
    const fonte = readFileSync(join(process.cwd(), "src/features/delivery/desktop/FechamentoEntregadores.jsx"), "utf8");
    const chamada = fonte.match(/registrarMovimentoCaixa\(\{[\s\S]*?\}\)/)?.[0] ?? "";
    expect(chamada.replace(/\s+/g, " ")).toBe(
      "registrarMovimentoCaixa({ tipo: \"sangria\", valor: linha.aPagar, motivo, autorizadoPor: currentUser?.username, disponivel: dinheiroNaGaveta, })",
    );

    const app = await montarLogado();
    // Acima do limite: o banco aceita a gerência sem senha e grava o nome dela.
    respostas["rpc.registrar_movimento_caixa"] = gravou({ ...LINHA, valor: 350, motivo: "Pagamento entregador João, 3 entregas", autorizado_por: "Ana" });
    const r = await registrar(app, {
      tipo: "sangria", valor: 350, motivo: "Pagamento entregador João, 3 entregas", autorizadoPor: "ana", disponivel: 500,
    });

    expect(argsRpc("registrar_movimento_caixa")).toEqual([
      { p_tipo: "sangria", p_valor: 350, p_motivo: "Pagamento entregador João, 3 entregas", p_senha: null },
    ]);
    expect(r.error).toBe(null);
    expect(r.movimento.autorizado_por).toBe("Ana");
  });

  it("o motivo longo do pagamento de entregador é cortado no teto, como sempre foi, e cabe no banco", async () => {
    const app = await montarLogado();
    respostas["rpc.registrar_movimento_caixa"] = gravou();
    await registrar(app, {
      tipo: "sangria", valor: 80, motivo: `Pagamento entregador ${"Maximiliano ".repeat(8)}, 2 entregas`, autorizadoPor: "ana", disponivel: 500,
    });

    expect(argsRpc("registrar_movimento_caixa")[0].p_motivo).toHaveLength(60);
  });

  it("senha errada volta com a frase da janela, e nada entra na lista", async () => {
    const app = await montarLogado();
    respostas["rpc.registrar_movimento_caixa"] = {
      data: { registrado: false, recusa: "senha_incorreta", mensagem: SENHA_RECUSADA_NA_RETIRADA }, error: null,
    };
    const r = await registrar(app, { tipo: "sangria", valor: 300, motivo: "cofre", senha: "errada", disponivel: 500 });

    expect(r.error).toEqual({ code: "senha_incorreta", message: SENHA_RECUSADA_NA_RETIRADA });
    expect(app.current.movimentosCaixa).toEqual([]);
  });

  it("muitas tentativas volta como recusa da senha, com a frase do banco", async () => {
    const app = await montarLogado();
    const frase = "Muitas tentativas de senha. Aguarde um minuto e tente novamente.";
    respostas["rpc.registrar_movimento_caixa"] = { data: null, error: { code: "P0001", message: frase } };
    const r = await registrar(app, { tipo: "sangria", valor: 300, motivo: "cofre", senha: "1234", disponivel: 500 });

    expect(r.error).toEqual({ code: "senha_nao_verificada", message: frase });
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("sem senha acima do limite do banco (o limite mudou em outro aparelho), pede a senha com o limite do banco", async () => {
    const app = await montarLogado();
    respostas["rpc.registrar_movimento_caixa"] = {
      data: { registrado: false, recusa: "senha_necessaria", mensagem: "x", limite: 150 }, error: null,
    };
    const r = await registrar(app, { tipo: "sangria", valor: 180, motivo: "cofre", disponivel: 500 });

    expect(r).toEqual({ error: { code: "senha_necessaria", message: senhaNecessaria(150) }, limite: 150 });
    // O banco ainda na 20270210 não manda o já retirado, e o app não inventa um.
    expect(Object.keys(r)).not.toContain("jaRetirado");
  });

  it("TD047: a recusa pela soma do caixa aberto traz o limite inteiro e o já retirado do banco, e a frase diz quanto saiu sem senha", async () => {
    const app = await montarLogado();
    // Ajuste 1 da revisão: 'limite' é o que ainda cabe sem senha (para a aba
    // velha abrir o campo da senha), e o limite inteiro vem em 'limite_total'.
    respostas["rpc.registrar_movimento_caixa"] = {
      data: { registrado: false, recusa: "senha_necessaria", mensagem: "x", limite: 50, limite_total: 200, ja_retirado: 150 }, error: null,
    };
    const r = await registrar(app, { tipo: "sangria", valor: 60, motivo: "cofre", disponivel: 500 });

    expect(r).toEqual({ error: { code: "senha_necessaria", message: senhaNecessaria(200, 150) }, limite: 200, jaRetirado: 150 });
    expect(Object.keys(r)).toContain("jaRetirado");
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("caixa fechado no banco: frase própria, e a tela passa a mostrar o caixa fechado", async () => {
    const app = await montarLogado();
    respostas["rpc.registrar_movimento_caixa"] = { data: null, error: { code: "GMC04", message: CAIXA_FECHADO } };
    const r = await registrar(app, { tipo: "suprimento", valor: 30, motivo: "troco", disponivel: 0 });

    expect(r.error).toEqual({ code: "caixa_fechado", message: CAIXA_FECHADO });
    expect(app.current.caixaAberto).toBe(false);
  });

  it("caixa fechado lido antes da chamada: nem chama a função", async () => {
    const app = await montarLogado();
    caixaNoBanco = "false";
    const r = await registrar(app, { tipo: "sangria", valor: 30, motivo: "cofre", disponivel: 500 });

    expect(r.error).toEqual({ code: "caixa_fechado", message: CAIXA_FECHADO });
    expect(argsRpc("registrar_movimento_caixa")).toHaveLength(0);
  });

  it("sem internet diz que precisa de conexão, não grava, não vai para a fila e não conta como falha do sistema", async () => {
    const app = await montarLogado();
    respostas["rpc.registrar_movimento_caixa"] = { data: null, error: { message: "TypeError: Failed to fetch" } };
    const r = await registrar(app, { tipo: "sangria", valor: 30, motivo: "cofre", disponivel: 500 });

    expect(r.error).toEqual({ code: "sem_conexao", message: MOVIMENTO_SEM_INTERNET });
    expect(naTabela("caixa_movimentos", "insert")).toHaveLength(0);
    expect(JSON.parse(storageFilaOffline.getItem(CHAVE_FILA_PENDING) ?? "[]")).toEqual([]);
    expect(reportarFalha).not.toHaveBeenCalled();
    expect(app.current.movimentosCaixa).toEqual([]);
  });

  it("mensalidade atrasada diz onde regularizar", async () => {
    const app = await montarLogado();
    respostas["rpc.registrar_movimento_caixa"] = {
      data: null, error: { code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." },
    };
    const r = await registrar(app, { tipo: "sangria", valor: 30, motivo: "cofre", disponivel: 500 });

    expect(r.error).toEqual({ code: "mensalidade_atrasada", message: MENSALIDADE_NO_MOVIMENTO });
  });

  it("resposta sem a confirmação: avisa sem a palavra banco e registra a inconsistência", async () => {
    const app = await montarLogado();
    respostas["rpc.registrar_movimento_caixa"] = { data: { registrado: true }, error: null };
    const r = await registrar(app, { tipo: "sangria", valor: 30, motivo: "cofre", disponivel: 500 });

    expect(r.error).toEqual({ code: "resposta_inesperada", message: MOVIMENTO_SEM_CONFIRMACAO });
    expect(reportarInconsistencia).toHaveBeenCalled();
    expect(app.current.movimentosCaixa).toEqual([]);
  });

  it("erro desconhecido do banco: recado genérico, sem texto técnico, e registra a falha", async () => {
    const app = await montarLogado();
    respostas["rpc.registrar_movimento_caixa"] = { data: null, error: { code: "XX000", message: "internal error at caixa_movimentos" } };
    const r = await registrar(app, { tipo: "sangria", valor: 30, motivo: "cofre", disponivel: 500 });

    expect(r.error.message).toBe("Não foi possível registrar agora. Tente novamente.");
    expect(reportarFalha).toHaveBeenCalled();
  });
});

describe("banco ainda sem a função: o caminho de antes, por pouco tempo", () => {
  it("com senha: confere a senha à parte e grava direto, com o autor do login e o autorizado sem nome", async () => {
    const app = await montarLogado();
    respostas["rpc.registrar_movimento_caixa"] = SEM_MIGRATION;
    respostas["rpc.verificar_senha_admin"] = { data: true, error: null };
    respostas["caixa_movimentos.insert"] = { data: { ...LINHA, autorizado_por: AUTORIZADO_PELA_SENHA_SEM_NOME }, error: null };
    const r = await registrar(app, { tipo: "sangria", valor: 300, motivo: "cofre", senha: "1234", disponivel: 500 });

    expect(argsRpc("verificar_senha_admin")).toEqual([{ p_password: "1234" }]);
    const [{ args: [linha] }] = naTabela("caixa_movimentos", "insert");
    expect(linha).toEqual(expect.objectContaining({
      tipo: "sangria", valor: 300, motivo: "cofre", autor: "ana", autorizado_por: AUTORIZADO_PELA_SENHA_SEM_NOME,
    }));
    expect(r.error).toBe(null);
    expect(app.current.movimentosCaixa[0].autorizado_por).toBe(AUTORIZADO_PELA_SENHA_SEM_NOME);
  });

  it("senha errada não grava nada", async () => {
    const app = await montarLogado();
    respostas["rpc.registrar_movimento_caixa"] = SEM_MIGRATION;
    respostas["rpc.verificar_senha_admin"] = { data: false, error: null };
    const r = await registrar(app, { tipo: "sangria", valor: 300, motivo: "cofre", senha: "errada", disponivel: 500 });

    expect(r.error).toEqual({ code: "senha_incorreta", message: SENHA_RECUSADA_NA_RETIRADA });
    expect(naTabela("caixa_movimentos", "insert")).toHaveLength(0);
  });

  it("o pagamento de entregador grava como antes, com o usuário que o delivery mandou", async () => {
    const app = await montarLogado();
    respostas["rpc.registrar_movimento_caixa"] = SEM_MIGRATION;
    respostas["caixa_movimentos.insert"] = { data: { ...LINHA, autorizado_por: "ana" }, error: null };
    const r = await registrar(app, { tipo: "sangria", valor: 350, motivo: "Pagamento entregador João, 3 entregas", autorizadoPor: "ana", disponivel: 500 });

    expect(argsRpc("verificar_senha_admin")).toHaveLength(0);
    const [{ args: [linha] }] = naTabela("caixa_movimentos", "insert");
    expect(linha.autorizado_por).toBe("ana");
    expect(r.error).toBe(null);
  });

  it("sem internet no caminho de antes também diz que precisa de conexão", async () => {
    const app = await montarLogado();
    respostas["rpc.registrar_movimento_caixa"] = SEM_MIGRATION;
    respostas["caixa_movimentos.insert"] = { data: null, error: { message: "TypeError: Failed to fetch" } };
    const r = await registrar(app, { tipo: "suprimento", valor: 30, motivo: "troco", disponivel: 0 });

    expect(r.error).toEqual({ code: "sem_conexao", message: MOVIMENTO_SEM_INTERNET });
  });
});
