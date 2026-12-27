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
import { logAction } from "@/features/auditoria/dados/logger";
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
      for (const m of ["select", "eq", "neq", "order", "limit", "in", "single", "maybeSingle", "gte", "lte", "not", "or", "range"]) {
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
  // Funções do banco: resposta trocada pelo nome, ex.: `respostas["rpc.cancelar_lancamentos_da_venda"]`.
  // TD035: a função que cancela a venda com a senha aceita, por padrão.
  respostas["rpc.cancelar_venda_fechada"] = { data: { cancelada: true, lancamentos_cancelados: 0 }, error: null };
  // Rodada 295 (20270412): o app cancela pela função que também devolve o
  // estoque. Ela responde como a cancelar_venda_fechada (as recusas, a senha
  // errada, o GMC01), mais a parte "estoque" quando cancela. Sem resposta
  // própria preparada, responde o que o teste preparou para a
  // cancelar_venda_fechada, com o estoque de `respostas.estoqueDoBanco`: por
  // padrão, a baixa da venda semeada (1 un de X) voltou, e o saldo ficou 4.
  respostas.estoqueDoBanco = {
    baixas_da_venda: 1,
    devolvido: [{ produto_id: 1, nome: "X", quantidade: 1, saldo: 4, minimo: 0 }],
    nao_saiu: [], a_conferir: [], ja_devolvido: [], sem_baixa: [],
  };
  mockSupabase.rpc.mockImplementation((nome) => {
    if (nome === "cancelar_venda_devolvendo_estoque" && !(`rpc.${nome}` in respostas)) {
      const doCancelamento = respostas["rpc.cancelar_venda_fechada"] ?? { data: null, error: null };
      if (doCancelamento?.data?.cancelada !== true) return Promise.resolve(doCancelamento);
      return Promise.resolve({ ...doCancelamento, data: { ...doCancelamento.data, estoque: respostas.estoqueDoBanco } });
    }
    return Promise.resolve(respostas[`rpc.${nome}`] ?? { data: null, error: null });
  });
}

/** Chamadas à função do banco que cancela os lançamentos da venda (TD029). */
const chamadasCancelarLancamentos = () =>
  mockSupabase.rpc.mock.calls.filter(([nome]) => nome === "cancelar_lancamentos_da_venda");
/**
 * Chamadas à função do banco que cancela a venda conferindo a senha (TD035) e,
 * desde a rodada 295, devolve o estoque na mesma transação (20270412).
 */
const chamadasCancelarVenda = () =>
  mockSupabase.rpc.mock.calls.filter(([nome]) => nome === "cancelar_venda_devolvendo_estoque");
/** Chamadas às funções que mexem no estoque fora do cancelamento. */
const entradasNoEstoque = () =>
  mockSupabase.rpc.mock.calls.filter(([nome]) => nome === "entrada_estoque" || nome === "ajustar_estoque");
const SENHA = "1234";
const FRASE_SENHA_RECUSADA = "Senha incorreta. Apenas admin ou gerente pode cancelar vendas.";

/**
 * Banco sem a 20270412: a função que devolve o estoque não existe, e o app
 * cancela pela cancelar_venda_fechada, sem devolver nada sozinho.
 */
function semADevolucaoNoBanco() {
  respostas["rpc.cancelar_venda_devolvendo_estoque"] = { data: null, error: { code: "PGRST202", message: "Could not find the function public.cancelar_venda_devolvendo_estoque" } };
}

/**
 * Banco sem a 20270203: a função nova não existe, e o app volta ao caminho de
 * antes (senha conferida pela verificar_senha_admin, UPDATE em vendas e a
 * função dos lançamentos). `senhaConfere` é a resposta da verificação.
 */
function semAFuncaoNova({ senhaConfere = true } = {}) {
  respostas["rpc.cancelar_venda_fechada"] = { data: null, error: { code: "PGRST202", message: "Could not find the function public.cancelar_venda_fechada" } };
  respostas["rpc.verificar_senha_admin"] = { data: senhaConfere, error: null };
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

/**
 * Monta o app com alguém logado (abrirSessaoDeTeste no beforeEach) e espera a
 * carga do login terminar. Sem a espera, a carga das vendas chegava depois da
 * venda semeada e trocava a lista local pela do banco, vazia no teste.
 */
async function montarLogado() {
  const app = montar();
  await waitFor(() => {
    expect(app.current.currentUser).toBeTruthy();
    expect(app.current.loading).toBe(false);
  });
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
  // avisa quando há nota fiscal autorizada para cancelar. Rodada 295: quem
  // devolve é o banco, na mesma chamada que cancela, e só o que a baixa da
  // venda de fato tirou; o app não dá entrada nenhuma.
  it("o estoque volta pelo banco, na mesma chamada que cancela, e o saldo confirmado aparece na hora", async () => {
    const app = montar();
    await comVendaFechada(app);
    mockSupabase.rpc.mockClear();
    await act(async () => {
      await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });
    expect(entradasNoEstoque()).toEqual([]);
    expect(chamadasCancelarVenda()).toHaveLength(1);
    expect(app.current.estoque["1"]).toBe(4);
  });

  it("sem nota autorizada, o retorno diz que não há nota para cancelar", async () => {
    const app = montar();
    await comVendaFechada(app);
    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });
    expect(retorno).toEqual({ error: null, notaAutorizada: false, autorizadoPor: null, pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [] } });
    expect(chamadas.some((c) => c.tabela === "nfce_emitidas" && c.metodo === "select")).toBe(true);
  });

  // TD035 (rodada 205): a senha do gerente é conferida no banco, no mesmo
  // passo que cancela a venda e os lançamentos dela. Antes a tela conferia a
  // senha e o app marcava a venda direto na tabela, o que o caixa conseguia
  // fazer pela API sem senha nenhuma.
  it("cancela a venda pela função do banco, com o motivo e a senha, num passo só", async () => {
    const app = montar();
    await comVendaFechada(app);
    mockSupabase.rpc.mockClear();

    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });

    expect(retorno).toMatchObject({ error: null });
    expect(chamadasCancelarVenda()).toEqual([
      ["cancelar_venda_devolvendo_estoque", { p_venda_id: "venda-1", p_motivo: "cliente desistiu", p_senha: SENHA }],
    ]);
    expect(mockSupabase.rpc.mock.calls.filter(([nome]) => nome === "cancelar_venda_fechada")).toEqual([]);
    // Nem a senha conferida à parte, nem a venda e o lançamento marcados direto:
    // a função faz os três.
    const nomes = mockSupabase.rpc.mock.calls.map(([nome]) => nome);
    expect(nomes).not.toContain("verificar_senha_admin");
    expect(nomes).not.toContain("cancelar_lancamentos_da_venda");
    expect(chamadas.filter((c) => c.tabela === "vendas" && c.metodo === "update")).toEqual([]);
    expect(chamadas.filter((c) => c.tabela === "lancamentos")).toEqual([]);
  });

  // TD035 completo (rodada 207): o banco devolve o gerente ou admin dono da
  // senha, e o nome vai para o retorno e para o registro de atividade.
  it("quem autorizou, devolvido pelo banco, volta no retorno e entra no registro de atividade", async () => {
    respostas["rpc.cancelar_venda_fechada"] = {
      data: { cancelada: true, lancamentos_cancelados: 0, autorizado_por: "Gil Gerente" }, error: null,
    };
    const app = montar();
    await comVendaFechada(app);
    vi.mocked(logAction).mockClear();

    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });

    expect(retorno).toMatchObject({ error: null, autorizadoPor: "Gil Gerente" });
    const registros = vi.mocked(logAction).mock.calls.filter((c) => c[1] === "venda:cancelar");
    expect(registros).toHaveLength(1);
    expect(registros[0][2]).toMatchObject({ autorizadoPor: "Gil Gerente", motivo: "cliente desistiu" });
    expect(registros[0][2].msg).toMatch(/motivo: cliente desistiu · autorizado por Gil Gerente$/);
  });

  it("resposta sem a confirmação: a janela diz que o sistema não confirmou, sem falar em banco", async () => {
    respostas["rpc.cancelar_venda_fechada"] = { data: { cancelada: false }, error: null };
    const app = montar();
    await comVendaFechada(app);

    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });

    expect(retorno).toEqual({ error: { code: "resposta_inesperada", message: "O sistema não confirmou o cancelamento." } });
  });

  it("senha errada não cancela nada e volta como erro da senha, com a frase da janela", async () => {
    const app = montar();
    await comVendaFechada(app);
    respostas["rpc.cancelar_venda_fechada"] = {
      data: { cancelada: false, recusa: "senha_incorreta", mensagem: FRASE_SENHA_RECUSADA },
      error: null,
    };
    mockSupabase.rpc.mockClear();

    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", "errada");
    });

    expect(retorno).toEqual({ error: { code: "senha_incorreta", message: FRASE_SENHA_RECUSADA } });
    expect(app.current.sales.find((s) => s.id === "venda-1").cancelada).toBeFalsy();
    // Venda que não foi cancelada não devolve estoque nem vira evento.
    expect(mockSupabase.rpc.mock.calls.filter(([nome]) => nome === "entrada_estoque")).toEqual([]);
    expect(vi.mocked(emitirEvento).mock.calls.filter((c) => c[0] === "venda.cancelada")).toEqual([]);
  });

  it("muitas tentativas volta como erro da senha, com o aviso do banco", async () => {
    const app = montar();
    await comVendaFechada(app);
    const aviso = "Muitas tentativas de senha. Aguarde um minuto e tente novamente.";
    respostas["rpc.cancelar_venda_fechada"] = { data: null, error: { code: "P0001", message: aviso } };

    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });

    expect(retorno).toEqual({ error: { code: "senha_nao_verificada", message: aviso } });
    expect(app.current.sales.find((s) => s.id === "venda-1").cancelada).toBeFalsy();
  });

  it("recusa do banco (cargo, outro estabelecimento) não marca a venda e é reportada", async () => {
    const app = montar();
    await comVendaFechada(app);
    const recusa = { code: "42501", message: "Seu usuário não pode cancelar vendas." };
    respostas["rpc.cancelar_venda_fechada"] = { data: null, error: recusa };

    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });

    expect(retorno.error).toMatchObject({ code: "42501" });
    expect(reportarFalha).toHaveBeenCalledWith(recusa, expect.objectContaining({ acao: "cancelarVendaFechada", venda_id: "venda-1" }));
    expect(app.current.sales.find((s) => s.id === "venda-1").cancelada).toBeFalsy();
  });

  // Ajuste da revisão da rodada 205: a mensalidade atrasada tem frase própria,
  // sem termo técnico. "Tente novamente" não ajuda, e não é falha do sistema.
  it("estabelecimento bloqueado pela mensalidade: frase própria e não é reportado como falha", async () => {
    const app = montar();
    await comVendaFechada(app);
    respostas["rpc.cancelar_venda_fechada"] = { data: null, error: { code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." } };

    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });

    // Segunda revisão: assinatura_ativa recusa também a assinatura cancelada, e
    // quem está na janela pode ser o próprio gerente. A frase vale para todo
    // bloqueio e diz onde resolver.
    expect(retorno).toEqual({ error: {
      code: "mensalidade_atrasada",
      message: "O sistema está bloqueado pela mensalidade, e a venda só pode ser cancelada depois do pagamento. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.",
    } });
    expect(reportarFalha).not.toHaveBeenCalled();
    expect(app.current.sales.find((s) => s.id === "venda-1").cancelada).toBeFalsy();
  });

  it("não apaga NADA, nem o lançamento financeiro", async () => {
    const app = montar();
    await comVendaFechada(app);

    await act(async () => {
      await app.current.cancelarVendaFechada("venda-1", "erro do caixa", SENHA);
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

  it("a venda cancelada fica marcada no estado local", async () => {
    const app = montar();
    await comVendaFechada(app);

    await act(async () => {
      await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });

    const local = app.current.sales.find((s) => s.id === "venda-1");
    expect(local).toMatchObject({ cancelada: true, motivoCancelamento: "cliente desistiu" });
  });
});

// Ajuste da revisão da rodada 205. O banco recusa com GMC01 a venda que já
// está cancelada. Isso acontece quando a resposta da função se perde depois de
// gravar (Wi-Fi instável) ou quando outro aparelho cancelou antes. Sem tratar à
// parte, toda nova tentativa caía em "Não foi possível cancelar a venda. Tente
// novamente." para sempre, virava falha reportada e o estoque nunca voltava.
//
// Segunda revisão: a venda que o tempo real já marcou como cancelada aqui (a
// janela continuou aberta depois da resposta perdida) cai no mesmo caminho, com
// a mesma resposta: a nota consultada e o estoque a conferir, com o nome de cada
// produto, porque depois do "Entendi" a venda some das telas.
describe("cancelarVendaFechada, venda que o banco já tinha cancelado (GMC01)", () => {
  const jaCanceladaNoBanco = () => {
    respostas["rpc.cancelar_venda_fechada"] = { data: null, error: { code: "GMC01", message: "Esta venda já foi cancelada." } };
  };
  const cancelar = async (app) => {
    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });
    return retorno;
  };
  const PEDE_PARA_CONFERIR_X = "Este produto pode não ter voltado ao estoque: 1 un de X. Conte o que tem na prateleira e compare com o saldo no Estoque: se a contagem passar do saldo em cerca dessa quantidade, dê entrada dela, na mesma unidade.";
  const registrosJaCancelada = () => vi.mocked(logAction).mock.calls.filter((c) => c[1] === "venda:cancelar:ja_cancelada");

  it("marca a venda como cancelada aqui, devolve o código próprio e não é falha", async () => {
    const app = montar();
    await comVendaFechada(app);
    jaCanceladaNoBanco();

    const retorno = await cancelar(app);

    expect(retorno.error).toEqual({ code: "ja_cancelada", message: "Esta venda já foi cancelada." });
    expect(app.current.sales.find((s) => s.id === "venda-1").cancelada).toBe(true);
    expect(reportarFalha).not.toHaveBeenCalled();
    expect(reportarInconsistencia).not.toHaveBeenCalled();
  });

  it("não devolve o estoque sozinho, para não devolver duas vezes, e pede para conferir cada produto pelo nome", async () => {
    const app = montar();
    await comVendaFechada(app);
    jaCanceladaNoBanco();
    mockSupabase.rpc.mockClear();

    const retorno = await cancelar(app);

    expect(mockSupabase.rpc.mock.calls.filter(([nome]) => nome === "entrada_estoque")).toEqual([]);
    expect(retorno.pendencias).toEqual({
      financeiroNaoCancelado: false,
      estoqueNaoDevolvido: [],
      estoqueAConferir: [{ produto_id: "1", nome: "X", quantidade: 1, unidade: "un" }],
    });
    expect(avisosDoCancelamento(retorno)).toEqual(["Esta venda já foi cancelada.", PEDE_PARA_CONFERIR_X]);
  });

  // Quem chegou aqui não cancelou: a venda já estava cancelada. O evento do
  // Jarvas é de quem cancelou; aqui fica só o registro próprio na atividade,
  // para o dono ver que alguém tentou cancelar a venda já cancelada.
  it("registra a tentativa na atividade com uma ação própria, sem emitir de novo o evento do cancelamento", async () => {
    const app = montar();
    await comVendaFechada(app);
    jaCanceladaNoBanco();

    await cancelar(app);

    // Quarta volta: os produtos a conferir vão junto, porque depois do
    // "Entendi" a lista some da janela e o gerente acha ali quanto dar de entrada.
    expect(registrosJaCancelada()).toEqual([[undefined, "venda:cancelar:ja_cancelada", expect.objectContaining({
      venda_id: "venda-1", itens: [{ produto_id: "1", nome: "X", quantidade: 1, unidade: "un" }],
    })]]);
    expect(vi.mocked(logAction).mock.calls.filter((c) => c[1] === "venda:cancelar")).toEqual([]);
    expect(vi.mocked(emitirEvento).mock.calls.filter((c) => c[0] === "venda.cancelada")).toEqual([]);
  });

  // Terceira revisão: o aviso traz quanto conferir, na unidade do estoque,
  // pela mesma conta da devolução (a unidade e o fator do cadastro). O texto
  // da atividade é neutro: no caso mais comum (a resposta se perdeu) quem
  // tentou de novo é quem cancelou.
  describe("com alguém logado e o produto no cadastro", () => {
    beforeEach(() => abrirSessaoDeTeste(mockSupabase));

    const queijo = { id: 7, name: "Queijo", unidade_estoque: "kg", unidade_consumo: "porção", fator_consumo_estoque: 0.15 };
    const vendaDeQueijo = { id: "venda-1", comanda: "5", total: 30, items: [{ id: 7, name: "Porção de queijo", price: 10, qty: 3 }] };

    it("a quantidade a conferir vem na unidade do estoque, com a fração por vírgula", async () => {
      respostas["products.select"] = { data: [queijo], error: null };
      const app = montar();
      await waitFor(() => expect(app.current.products).toHaveLength(1));
      await comVendaFechada(app, vendaDeQueijo);
      jaCanceladaNoBanco();

      const retorno = await cancelar(app);

      expect(retorno.pendencias.estoqueAConferir).toEqual([{ produto_id: "7", nome: "Queijo", quantidade: 0.45, unidade: "kg" }]);
      expect(avisosDoCancelamento(retorno)[1]).toBe(
        "Este produto pode não ter voltado ao estoque: 0,45 kg de Queijo. Conte o que tem na prateleira e compare com o saldo no Estoque: se a contagem passar do saldo em cerca dessa quantidade, dê entrada dela, na mesma unidade.",
      );
    });

    // Quarta volta: fator de conversão tão pequeno que a quantidade arredonda
    // para zero. Não há nada a voltar, e o produto não entra na lista.
    it("produto cuja quantidade no estoque arredonda para zero fica fora da lista", async () => {
      respostas["products.select"] = { data: [{ ...queijo, fator_consumo_estoque: 0.0001 }], error: null };
      const app = montar();
      await waitFor(() => expect(app.current.products).toHaveLength(1));
      await comVendaFechada(app, { ...vendaDeQueijo, items: [{ id: 7, name: "Porção de queijo", price: 10, qty: 1 }] });
      jaCanceladaNoBanco();

      const retorno = await cancelar(app);

      expect(retorno.pendencias.estoqueAConferir).toEqual([]);
      expect(avisosDoCancelamento(retorno)).toEqual(["Esta venda já foi cancelada."]);
    });

    // Revisão final: no cancelamento normal, o produto com quantidade zero não
    // chama a entrada do estoque e não vira "produto que não voltou".
    it("no cancelamento normal, o produto com quantidade zero não chama a entrada nem vira pendência", async () => {
      respostas["products.select"] = { data: [{ ...queijo, fator_consumo_estoque: 0.0001 }], error: null };
      const app = montar();
      await waitFor(() => expect(app.current.products).toHaveLength(1));
      await comVendaFechada(app, { ...vendaDeQueijo, items: [{ id: 7, name: "Porção de queijo", price: 10, qty: 1 }] });
      mockSupabase.rpc.mockClear();

      const retorno = await cancelar(app);

      expect(retorno.error).toBeNull();
      expect(mockSupabase.rpc.mock.calls.filter(([nome]) => nome === "entrada_estoque")).toEqual([]);
      expect(retorno.pendencias.estoqueNaoDevolvido).toEqual([]);
    });

    it("a atividade diz que a venda já constava como cancelada quando a pessoa tentou, sem dizer que outra pessoa cancelou", async () => {
      const app = montar();
      await waitFor(() => expect(app.current.currentUser?.name).toBe("Ana"));
      await comVendaFechada(app);
      jaCanceladaNoBanco();

      await cancelar(app);

      expect(registrosJaCancelada()).toHaveLength(1);
      // Revisão final: a aba Logs mostra só a frase, então a lista vai nela.
      expect(registrosJaCancelada()[0][2].msg).toBe("A venda 5 já constava como cancelada quando Ana tentou cancelar. Conferir no estoque: 1 un de X");
    });
  });

  it("confere a nota fiscal, que a resposta perdida também deixou sem aviso", async () => {
    const app = montar();
    await comVendaFechada(app);
    jaCanceladaNoBanco();
    respostas["nfce_emitidas.select"] = { data: [{ id: "n1" }], error: null };

    const retorno = await cancelar(app);

    expect(retorno.notaAutorizada).toBe(true);
    expect(avisosDoCancelamento(retorno)[1]).toMatch(/^Esta venda tem nota fiscal emitida/);
  });

  it("tentar de novo não chama o banco outra vez e dá a mesma resposta: nota consultada e estoque a conferir", async () => {
    const app = montar();
    await comVendaFechada(app);
    jaCanceladaNoBanco();
    const primeira = await cancelar(app);
    mockSupabase.rpc.mockClear();
    vi.mocked(logAction).mockClear();
    chamadas.length = 0;

    const segunda = await cancelar(app);

    expect(chamadasCancelarVenda()).toEqual([]);
    expect(segunda).toEqual(primeira);
    expect(chamadas.some((c) => c.tabela === "nfce_emitidas" && c.metodo === "select")).toBe(true);
    expect(avisosDoCancelamento(segunda)).toEqual(["Esta venda já foi cancelada.", PEDE_PARA_CONFERIR_X]);
    expect(registrosJaCancelada()).toHaveLength(1);
  });
});

// Segunda revisão da rodada 205. A primeira tentativa perde a resposta (erro de
// rede), a janela continua aberta, e o tempo real traz a venda já cancelada.
// A nova tentativa não chega ao banco: a venda já consta cancelada aqui. Antes
// ela voltava só "Esta venda já foi cancelada.", sem a nota e sem o estoque.
describe("cancelarVendaFechada, a venda que o tempo real marcou como cancelada", () => {
  // Sem sessão nenhum canal de tempo real abre (teste de intrusão de
  // 18/12/2026): o aviso da venda relida só chega a quem está logado.
  beforeEach(() => abrirSessaoDeTeste(mockSupabase));

  const vendaDeDois = {
    id: "venda-1", comanda: "5", total: 13,
    items: [{ id: 1, name: "Coxinha", price: 4, qty: 2 }, { id: 2, name: "Refrigerante", price: 5, qty: 1 }],
  };

  /** O aviso do tempo real de `vendas`, como o canal entrega. */
  const tempoRealDeVendas = () => {
    for (const { value: canal } of mockSupabase.channel.mock.results) {
      const ligacao = canal?.on?.mock.calls.find(([, filtro]) => filtro?.table === "vendas");
      if (ligacao) return ligacao[2];
    }
    return null;
  };

  it("a nova tentativa mostra \"Esta venda já foi cancelada.\" com o aviso do estoque, sem chamar o banco de novo", async () => {
    const app = await montarLogado();
    await comVendaFechada(app, vendaDeDois);
    respostas["rpc.cancelar_venda_fechada"] = { data: null, error: { message: "TypeError: Failed to fetch" } };

    let primeira;
    await act(async () => {
      primeira = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });
    expect(primeira.error).toMatchObject({ message: "TypeError: Failed to fetch" });
    expect(app.current.sales.find((s) => s.id === "venda-1").cancelada).toBeFalsy();

    // O cancelamento tinha gravado: o tempo real traz a venda relida do banco.
    respostas["vendas.select"] = { data: {
      id: "venda-1", comanda: "5", total: 13, at: new Date().toISOString(),
      cancelada: true, motivo_cancelamento: "cliente desistiu", cancelada_por: "Gil Gerente", cancelada_em: new Date().toISOString(),
    }, error: null };
    respostas["venda_itens.select"] = { data: [
      { venda_id: "venda-1", product_id: 1, nome: "Coxinha", preco: 4, qtd: 2 },
      { venda_id: "venda-1", product_id: 2, nome: "Refrigerante", preco: 5, qtd: 1 },
    ], error: null };
    const aoMudar = tempoRealDeVendas();
    expect(aoMudar).toEqual(expect.any(Function));
    await act(async () => { aoMudar({ eventType: "UPDATE", new: { id: "venda-1" } }); });
    await waitFor(() => expect(app.current.sales.find((s) => s.id === "venda-1").cancelada).toBe(true));
    mockSupabase.rpc.mockClear();
    chamadas.length = 0;

    let segunda;
    await act(async () => {
      segunda = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });

    expect(chamadasCancelarVenda()).toEqual([]);
    expect(mockSupabase.rpc.mock.calls.filter(([nome]) => nome === "entrada_estoque")).toEqual([]);
    expect(chamadas.some((c) => c.tabela === "nfce_emitidas" && c.metodo === "select")).toBe(true);
    expect(segunda.error).toEqual({ code: "ja_cancelada", message: "Esta venda já foi cancelada." });
    expect(segunda.pendencias.estoqueAConferir.map((p) => p.nome)).toEqual(["Coxinha", "Refrigerante"]);
    expect(avisosDoCancelamento(segunda)).toEqual([
      "Esta venda já foi cancelada.",
      "Estes produtos podem não ter voltado ao estoque: 2 un de Coxinha, 1 un de Refrigerante. Conte cada um na prateleira e compare com o saldo no Estoque: se a contagem passar do saldo em cerca da quantidade da lista, dê entrada dela, na mesma unidade.",
    ]);
    expect(reportarFalha).not.toHaveBeenCalled();
  });
});

// Enquanto a 20270203 não estiver no banco, a função nova não existe. O app
// volta ao caminho de antes, para o merge não depender da ordem de aplicação.
describe("cancelarVendaFechada sem a função nova no banco (caminho de antes da 20270203)", () => {
  it("confere a senha, marca as colunas de cancelamento em vendas e cancela o lançamento pela função dele", async () => {
    const app = montar();
    await comVendaFechada(app);
    semAFuncaoNova();

    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "erro do caixa", SENHA);
    });

    expect(retorno).toMatchObject({ error: null });
    expect(mockSupabase.rpc.mock.calls.filter(([nome]) => nome === "verificar_senha_admin"))
      .toEqual([["verificar_senha_admin", { p_password: SENHA }]]);
    const update = chamadas.find((c) => c.tabela === "vendas" && c.metodo === "update");
    expect(update.payload).toMatchObject({ cancelada: true, motivo_cancelamento: "erro do caixa" });
    expect(update.payload.cancelada_em).toEqual(expect.any(String));
    expect(chamadasCancelarLancamentos()).toEqual([
      ["cancelar_lancamentos_da_venda", { p_venda_id: "venda-1", p_motivo: "erro do caixa" }],
    ]);
    expect(app.current.sales.find((s) => s.id === "venda-1").cancelada).toBe(true);
  });

  it("senha errada é recusada antes de mexer na venda, com a frase da janela", async () => {
    const app = montar();
    await comVendaFechada(app);
    semAFuncaoNova({ senhaConfere: false });

    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "erro do caixa", "errada");
    });

    expect(retorno).toEqual({ error: { code: "senha_incorreta", message: FRASE_SENHA_RECUSADA } });
    expect(chamadas.filter((c) => c.tabela === "vendas" && c.metodo === "update")).toEqual([]);
    expect(chamadasCancelarLancamentos()).toEqual([]);
  });

  it("senha que não deu para conferir (limite de tentativas) volta como erro da senha", async () => {
    const app = montar();
    await comVendaFechada(app);
    semAFuncaoNova();
    const aviso = "Muitas tentativas de senha. Aguarde um minuto e tente novamente.";
    respostas["rpc.verificar_senha_admin"] = { data: null, error: { code: "P0001", message: aviso } };

    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "erro do caixa", SENHA);
    });

    expect(retorno).toEqual({ error: { code: "senha_nao_verificada", message: aviso } });
    expect(chamadas.filter((c) => c.tabela === "vendas" && c.metodo === "update")).toEqual([]);
  });

  it("migration pendente (42703) falha com mensagem explícita, sem fingir sucesso", async () => {
    const app = montar();
    await comVendaFechada(app);
    semAFuncaoNova();
    respostaUpdateVendas = { data: null, error: { code: "42703", message: 'column "cancelada" does not exist' } };

    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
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
    semAFuncaoNova();
    respostaUpdateVendas = { data: [], error: null };

    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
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
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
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

  it("Financeiro que não registra o cancelamento vira pendência e é reportado (caminho de antes da 20270203)", async () => {
    const app = montar();
    await comVendaFechada(app);
    semAFuncaoNova();
    respostas["rpc.cancelar_lancamentos_da_venda"] = { data: null, error: { code: "42501", message: "permission denied" } };
    const retorno = await cancelar(app);
    expect(retorno.error).toBeNull();
    expect(retorno.pendencias.financeiroNaoCancelado).toBe(true);
    expect(reportarFalha).toHaveBeenCalled();
  });

  // Rodada 295: o produto cuja baixa o banco não sabe quanto tirou (a baixa
  // de antes da 20270412) não volta sozinho: vira pendência a conferir, com o
  // nome, e vai para o histórico.
  it("produto que o banco não sabe quanto saiu vira pendência a conferir, com o nome", async () => {
    const app = montar();
    await comVendaFechada(app);
    respostas.estoqueDoBanco = {
      baixas_da_venda: 1, devolvido: [], nao_saiu: [], ja_devolvido: [], sem_baixa: [],
      a_conferir: [{ produto_id: 1, nome: "X", quantidade: 1 }],
    };
    const retorno = await cancelar(app);
    expect(retorno.error).toBeNull();
    expect(retorno.pendencias.estoqueNaoDevolvido).toEqual([]);
    expect(retorno.pendencias.estoqueAConferir).toEqual([{ produto_id: "1", nome: "X", quantidade: 1, unidade: "un" }]);
    expect(avisosDoCancelamento(retorno)).toEqual(["Este produto pode não ter voltado ao estoque: 1 un de X. Conte o que tem na prateleira e compare com o saldo no Estoque: se a contagem passar do saldo em cerca dessa quantidade, dê entrada dela, na mesma unidade."]);
    expect(entradasNoEstoque()).toEqual([]);
    // A aba Logs mostra só a frase, então a lista vai nela.
    const registro = vi.mocked(logAction).mock.calls.find((c) => c[1] === "venda:cancelar:estoque");
    expect(registro[2].msg).toBe("Venda 5 cancelada. Conferir no estoque: 1 un de X.");
  });
});

// Rodada 189, ajuste da revisão do C1, rodada 201 (TD029) e rodada 205
// (TD035). Com a receita do caixa gravando, toda venda cobrada pelo caixa tem
// lançamento, e quem cancela é a própria sessão do caixa. Desde a rodada 205 a
// função que cancela a venda cancela também os lançamentos dela e devolve
// quantos pegou; zero numa venda que cobrou algo continua virando o aviso da
// janela. No caminho de antes da 20270203, a recusa da função dos lançamentos
// também vira o aviso.
describe("cancelarVendaFechada, lançamento que o banco não deixou cancelar", () => {
  const vendaCobrada = {
    ...venda,
    pagamentos: [{ metodo: "fiado", valor: 30 }],
  };
  const cancelar = async (app) => {
    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });
    return retorno;
  };

  it("o caixa cancela a venda cobrada e o lançamento dela, e não sobra pendência", async () => {
    const app = montar();
    await comVendaFechada(app, vendaCobrada);
    respostas["rpc.cancelar_venda_fechada"] = { data: { cancelada: true, lancamentos_cancelados: 1 }, error: null };
    const retorno = await cancelar(app);
    expect(chamadasCancelarVenda()).toHaveLength(1);
    expect(chamadasCancelarLancamentos()).toEqual([]);
    expect(chamadas.filter((c) => c.tabela === "lancamentos" && c.metodo === "update")).toEqual([]);
    expect(retorno.pendencias.financeiroNaoCancelado).toBe(false);
    expect(reportarInconsistencia).not.toHaveBeenCalled();
    expect(avisosDoCancelamento(retorno)).toEqual([]);
  });

  it("venda cobrada sem nenhum lançamento cancelado pela função vira pendência e a janela avisa", async () => {
    const app = montar();
    await comVendaFechada(app, vendaCobrada);
    respostas["rpc.cancelar_venda_fechada"] = { data: { cancelada: true, lancamentos_cancelados: 0 }, error: null };
    const retorno = await cancelar(app);
    expect(retorno.error).toBeNull();
    expect(retorno.pendencias.financeiroNaoCancelado).toBe(true);
    expect(reportarInconsistencia).toHaveBeenCalledWith(
      "write afetou 0 linhas",
      expect.objectContaining({ acao: "cancelarLancamentosDaVenda", tabela: "lancamentos", venda_id: "venda-1" }),
    );
    expect(avisosDoCancelamento(retorno)).toContainEqual(expect.stringContaining("o Financeiro não registrou o cancelamento"));
  });

  it("recusa da função dos lançamentos (caminho de antes da 20270203) vira pendência e a janela avisa", async () => {
    const app = montar();
    await comVendaFechada(app, vendaCobrada);
    semAFuncaoNova();
    respostas["rpc.cancelar_lancamentos_da_venda"] = {
      data: null,
      error: { code: "42501", message: "Seu usuário não pode cancelar lançamentos do Financeiro." },
    };
    const retorno = await cancelar(app);
    expect(retorno.error).toBeNull();
    expect(retorno.pendencias.financeiroNaoCancelado).toBe(true);
    expect(reportarFalha).toHaveBeenCalledWith(
      expect.objectContaining({ code: "42501" }),
      expect.objectContaining({ acao: "cancelarLancamentosDaVenda", venda_id: "venda-1" }),
    );
    expect(avisosDoCancelamento(retorno)).toContainEqual(expect.stringContaining("o Financeiro não registrou o cancelamento"));
  });

  // Integração da rodada 201: enquanto a migration 20270202 não estiver no
  // banco, a função não existe, e o gerente e o admin não podem perder o
  // cancelamento que hoje fazem direto na tabela.
  it("sem as duas funções no banco ainda, volta ao cancelamento direto na tabela", async () => {
    const app = montar();
    await comVendaFechada(app, vendaCobrada);
    semAFuncaoNova();
    respostas["rpc.cancelar_lancamentos_da_venda"] = { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
    respostas["lancamentos.update"] = { data: null, error: null, count: 1 };
    const retorno = await cancelar(app);
    const updates = chamadas.filter((c) => c.tabela === "lancamentos" && c.metodo === "update");
    expect(updates).toHaveLength(1);
    expect(updates[0].payload).toMatchObject({ status: "cancelado", motivo_cancelamento: "cliente desistiu" });
    expect(retorno.pendencias.financeiroNaoCancelado).toBe(false);
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("venda que não cobrou nada não tem lançamento, e zero linhas não é pendência", async () => {
    const app = montar();
    await comVendaFechada(app, { ...venda, total: 0, pagamentos: [{ metodo: "dinheiro", valor: 0 }] });
    respostas["rpc.cancelar_venda_fechada"] = { data: { cancelada: true, lancamentos_cancelados: 0 }, error: null };
    const retorno = await cancelar(app);
    expect(retorno.pendencias.financeiroNaoCancelado).toBe(false);
    expect(avisosDoCancelamento(retorno)).toEqual([]);
  });
});

// TD038 (rodada 206). A venda relida do banco (o tempo real troca a cópia
// local pela relida segundos depois de gravar, e a carga do caixa só tem a
// relida) não trazia o combo: `venda_itens` guardava só o produto de cada
// linha. Cancelar uma venda com combo de vários produtos ou com escolha
// devolvia ao estoque só o principal, sem aviso. Desde a 20270206 o item guarda
// a composição (venda_itens.composicao), e a relida volta com ela.
describe("cancelarVendaFechada, venda relida do banco com combo e escolha (TD038)", () => {
  // Sem sessão nenhum canal de tempo real abre (teste de intrusão de
  // 18/12/2026): a venda relida só chega a quem está logado.
  beforeEach(() => abrirSessaoDeTeste(mockSupabase));

  const COMPOSICAO_DO_COMBO = {
    produtos: [{ id: 2, quantidade: 2, nome: "Refrigerante" }],
    escolhas: [{ produtoId: 3, qtd: 1, nome: "Cheddar" }],
  };
  const COMPOSICAO_DO_PASTEL = { produtos: [], escolhas: [{ produtoId: 4, qtd: 2, nome: "Pastel de carne" }] };
  /** Como o PDV vende: combo com principal, outro produto e escolha, e um combo flexível só de escolhas. */
  const vendaComCombo = {
    id: "venda-1", comanda: "5", total: 58,
    items: [
      { id: 1, name: "Combo Casal", price: 54, qty: 1, combo: {
        comboId: "c1",
        produtos: [{ id: 2, nome: "Refrigerante", quantidade: 2 }],
        escolhas: [{ produtoId: 3, nome: "Cheddar", qtd: 1, preco: 4, grupoId: "g1", regra: "soma" }],
      } },
      { id: null, name: "Monte seu pastel", price: 4, qty: 1, combo: {
        comboId: "c2", escolhas: [{ produtoId: 4, nome: "Pastel de carne", qtd: 2, preco: 2, grupoId: "g2", regra: "soma" }],
      } },
    ],
  };
  const cabecalho = (extra = {}) => ({ id: "venda-1", comanda: "5", total: 58, at: new Date().toISOString(), ...extra });
  const linhasDosItens = (comComposicao) => [
    { venda_id: "venda-1", product_id: 1, nome: "Combo Casal", preco: 54, qtd: 1, composicao: comComposicao ? COMPOSICAO_DO_COMBO : null },
    { venda_id: "venda-1", product_id: null, nome: "Monte seu pastel", preco: 4, qtd: 1, composicao: comComposicao ? COMPOSICAO_DO_PASTEL : null },
  ];

  /** O aviso do tempo real de `vendas`, como o canal entrega. */
  const tempoRealDeVendas = () => {
    for (const { value: canal } of mockSupabase.channel.mock.results) {
      const ligacao = canal?.on?.mock.calls.find(([, filtro]) => filtro?.table === "vendas");
      if (ligacao) return ligacao[2];
    }
    return null;
  };

  /**
   * A venda gravada aqui volta pelo tempo real, relida do banco, e entra no
   * lugar da cópia local (que tinha o combo inteiro, com o comboId).
   */
  async function trocarPelaRelida(app, { comComposicao = true, cancelada = false } = {}) {
    respostas["vendas.select"] = { data: cabecalho(cancelada ? {
      cancelada: true, motivo_cancelamento: "cliente desistiu", cancelada_por: "Gil Gerente", cancelada_em: new Date().toISOString(),
    } : {}), error: null };
    respostas["venda_itens.select"] = { data: linhasDosItens(comComposicao), error: null };
    const aoMudar = tempoRealDeVendas();
    expect(aoMudar).toEqual(expect.any(Function));
    await act(async () => { aoMudar({ eventType: cancelada ? "UPDATE" : "INSERT", new: { id: "venda-1" } }); });
    await waitFor(() => {
      const naTela = app.current.sales.find((s) => s.id === "venda-1");
      expect(naTela.items[0].combo?.comboId).toBeUndefined();
      expect(!!naTela.cancelada).toBe(cancelada);
    });
  }

  const cancelar = async (app) => {
    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });
    return retorno;
  };
  const entradas = () => mockSupabase.rpc.mock.calls
    .filter(([nome]) => nome === "entrada_estoque")
    .map(([, args]) => [args.p_produto_id, args.p_delta]);
  /** O banco (20270412) devolveu o que cada baixa da venda tirou. */
  const bancoDevolveuTudo = () => {
    respostas.estoqueDoBanco = {
      baixas_da_venda: 4,
      devolvido: [
        { produto_id: 1, nome: "Combo Casal", quantidade: 1, saldo: 5, minimo: 1 },
        { produto_id: 2, nome: "Refrigerante", quantidade: 2, saldo: 6, minimo: 1 },
        { produto_id: 3, nome: "Cheddar", quantidade: 1, saldo: 7, minimo: 1 },
        { produto_id: 4, nome: "Pastel de carne", quantidade: 2, saldo: 8, minimo: 1 },
      ],
      nao_saiu: [], a_conferir: [], ja_devolvido: [], sem_baixa: [],
    };
  };

  it("o banco devolve o principal, o outro produto do combo e as escolhas, e nada fica para conferir", async () => {
    const app = await montarLogado();
    await comVendaFechada(app, vendaComCombo);
    await trocarPelaRelida(app);
    bancoDevolveuTudo();
    mockSupabase.rpc.mockClear();

    const retorno = await cancelar(app);

    expect(retorno.error).toBeNull();
    expect(entradas()).toEqual([]);
    expect(retorno.pendencias).toEqual({ financeiroNaoCancelado: false, estoqueNaoDevolvido: [] });
    expect([1, 2, 3, 4].map((id) => app.current.estoque[String(id)])).toEqual([5, 6, 7, 8]);
  });

  it("a venda que já estava cancelada pede para conferir todos os produtos, pelo nome", async () => {
    const app = await montarLogado();
    await comVendaFechada(app, vendaComCombo);
    await trocarPelaRelida(app, { cancelada: true });
    mockSupabase.rpc.mockClear();

    const retorno = await cancelar(app);

    expect(entradas()).toEqual([]);
    expect(retorno.error).toEqual({ code: "ja_cancelada", message: "Esta venda já foi cancelada." });
    expect(retorno.pendencias.estoqueAConferir).toEqual([
      { produto_id: "1", nome: "Combo Casal", quantidade: 1, unidade: "un" },
      { produto_id: "2", nome: "Refrigerante", quantidade: 2, unidade: "un" },
      { produto_id: "3", nome: "Cheddar", quantidade: 1, unidade: "un" },
      { produto_id: "4", nome: "Pastel de carne", quantidade: 2, unidade: "un" },
    ]);
    expect(avisosDoCancelamento(retorno)[1]).toBe(
      "Estes produtos podem não ter voltado ao estoque: 1 un de Combo Casal, 2 un de Refrigerante, 1 un de Cheddar, 2 un de Pastel de carne. Conte cada um na prateleira e compare com o saldo no Estoque: se a contagem passar do saldo em cerca da quantidade da lista, dê entrada dela, na mesma unidade.",
    );
  });

  // Rodada 295: a venda antiga não tem baixa ligada a ela (a chave era
  // aleatória). Nada volta sozinho, e o que o app sabe da venda vai para conferir.
  it("venda antiga, gravada sem a composição e sem baixa ligada: nada volta sozinho, e o principal vai para conferir", async () => {
    const app = await montarLogado();
    await comVendaFechada(app, vendaComCombo);
    await trocarPelaRelida(app, { comComposicao: false });
    respostas.estoqueDoBanco = {
      baixas_da_venda: 0, devolvido: [], nao_saiu: [], a_conferir: [], ja_devolvido: [],
      sem_baixa: [{ produto_id: 1, nome: "Combo Casal" }],
    };
    mockSupabase.rpc.mockClear();

    const retorno = await cancelar(app);

    expect(retorno.error).toBeNull();
    expect(entradas()).toEqual([]);
    expect(retorno.pendencias.estoqueAConferir).toEqual([{ produto_id: "1", nome: "Combo Casal", quantidade: 1, unidade: "un" }]);
  });

  it("a venda da carga do caixa, relida do banco ao abrir o app, também não deixa nada para conferir quando o banco devolveu tudo", async () => {
    abrirSessaoDeTeste(mockSupabase);
    respostas["vendas.select"] = { data: [cabecalho()], error: null };
    respostas["venda_itens.select"] = { data: linhasDosItens(true), error: null };
    const app = await montarLogado();
    await waitFor(() => expect(app.current.sales.map((s) => s.id)).toEqual(["venda-1"]));
    bancoDevolveuTudo();
    mockSupabase.rpc.mockClear();

    const retorno = await cancelar(app);

    expect(retorno.error).toBeNull();
    expect(entradas()).toEqual([]);
    expect(retorno.pendencias).toEqual({ financeiroNaoCancelado: false, estoqueNaoDevolvido: [] });
    const leituraDosItens = chamadas.find((c) => c.tabela === "venda_itens" && c.metodo === "select");
    expect(leituraDosItens.payload).toMatch(/(^|,)composicao(,|$)/);
  });
});

// Ajuste da revisão da rodada 331 (menor). A conta do app passou a ter os
// outros produtos do combo sem principal. Na venda feita antes da rodada, e na
// do delivery cancelada entre o deploy do app e a migration, eles nunca saíram
// do estoque, o banco não acha baixa deles, e a janela dizia "Este produto pode
// não ter voltado ao estoque" para eles. A resposta do banco diz o que saiu.
describe("cancelarVendaFechada, combo sem principal vendido antes da rodada 331", () => {
  const monteSeu = (escolhas) => ({
    id: "venda-1", comanda: "5", total: 30,
    items: [{ id: null, name: "Monte seu lanche", price: 30, qty: 1, combo: {
      comboId: "c3", produtos: [{ id: 2, nome: "Refrigerante", quantidade: 1 }], escolhas,
    } }],
  });
  const cancelar = async (app) => {
    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });
    return retorno;
  };
  const registroDoEstoque = () => vi.mocked(logAction).mock.calls.find((c) => c[1] === "venda:cancelar:estoque");

  it("a escolha volta e o produto fixo, que não tinha saído, não vira aviso", async () => {
    const app = montar();
    await comVendaFechada(app, monteSeu([{ produtoId: 3, nome: "Cheddar", qtd: 1, preco: 0, grupoId: "g1", regra: "soma" }]));
    respostas.estoqueDoBanco = {
      baixas_da_venda: 1, nao_saiu: [], a_conferir: [], ja_devolvido: [],
      devolvido: [{ produto_id: 3, nome: "Cheddar", quantidade: 1, saldo: 7, minimo: 1 }],
      sem_baixa: [{ produto_id: 2, nome: "Refrigerante" }],
    };
    vi.mocked(logAction).mockClear();

    const retorno = await cancelar(app);

    expect(retorno.error).toBeNull();
    expect(entradasNoEstoque()).toEqual([]);
    expect(retorno.pendencias).toEqual({ financeiroNaoCancelado: false, estoqueNaoDevolvido: [] });
    expect(avisosDoCancelamento(retorno)).toEqual([]);
    expect(registroDoEstoque()[2].msg).toBe(
      "Venda 5 cancelada. Voltou ao estoque: 1 un de Cheddar. Não voltou porque a venda não tinha tirado do estoque: 1 un de Refrigerante.",
    );
  });

  it("a venda só do combo, sem baixa nenhuma no banco, também não pede para conferir", async () => {
    const app = montar();
    await comVendaFechada(app, monteSeu([]));
    respostas.estoqueDoBanco = {
      baixas_da_venda: 0, devolvido: [], nao_saiu: [], a_conferir: [], ja_devolvido: [],
      sem_baixa: [{ produto_id: 2, nome: "Refrigerante" }],
    };

    const retorno = await cancelar(app);

    expect(retorno.pendencias).toEqual({ financeiroNaoCancelado: false, estoqueNaoDevolvido: [] });
    expect(avisosDoCancelamento(retorno)).toEqual([]);
  });
});

// Rodada 295 (defeito g2 do QA de 24/12/2026, migration 20270412). A baixa da
// venda trava o saldo em zero, e o cancelamento devolvia a quantidade vendida
// pela entrada_estoque: a venda feita com o saldo zero não tirava nada, e o
// cancelamento punha 1, uma unidade sem origem. Agora quem devolve é o banco,
// na mesma transação do cancelamento, e só o que cada baixa da venda de fato
// tirou. Em nenhum caminho o app dá entrada sozinho.
describe("cancelarVendaFechada devolve só o que saiu do estoque (rodada 295)", () => {
  const cancelar = async (app) => {
    let retorno;
    await act(async () => {
      retorno = await app.current.cancelarVendaFechada("venda-1", "cliente desistiu", SENHA);
    });
    return retorno;
  };
  const CONFERIR_X = [{ produto_id: "1", nome: "X", quantidade: 1, unidade: "un" }];
  const registrosDoEstoque = () => vi.mocked(logAction).mock.calls.filter((c) => c[1] === "venda:cancelar:estoque");

  it("a venda feita com o saldo zero não põe unidade nenhuma no estoque, e a janela fecha sem pendência", async () => {
    const app = montar();
    await comVendaFechada(app);
    respostas.estoqueDoBanco = {
      baixas_da_venda: 1, devolvido: [], a_conferir: [], ja_devolvido: [], sem_baixa: [],
      nao_saiu: [{ produto_id: 1, nome: "X", quantidade: 1 }],
    };
    mockSupabase.rpc.mockClear();
    vi.mocked(logAction).mockClear();

    const retorno = await cancelar(app);

    expect(entradasNoEstoque()).toEqual([]);
    expect(retorno).toEqual({ error: null, notaAutorizada: false, autorizadoPor: null, pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [] } });
    expect(avisosDoCancelamento(retorno)).toEqual([]);
    expect(app.current.estoque["1"]).toBeUndefined();
    expect(registrosDoEstoque()).toHaveLength(1);
    expect(registrosDoEstoque()[0][2]).toMatchObject({
      msg: "Venda 5 cancelada. Não voltou porque a venda não tinha tirado do estoque: 1 un de X.",
      venda_id: "venda-1",
      nao_saiu: CONFERIR_X,
    });
  });

  it("o que voltou fica no histórico, com a quantidade", async () => {
    const app = montar();
    await comVendaFechada(app);
    vi.mocked(logAction).mockClear();

    await cancelar(app);

    expect(registrosDoEstoque()[0][2]).toMatchObject({
      msg: "Venda 5 cancelada. Voltou ao estoque: 1 un de X.",
      devolvido: CONFERIR_X,
    });
  });

  it("banco sem a 20270412: cancela pela função de antes, não dá entrada nenhuma e manda conferir", async () => {
    const app = montar();
    await comVendaFechada(app);
    semADevolucaoNoBanco();
    mockSupabase.rpc.mockClear();

    const retorno = await cancelar(app);

    expect(mockSupabase.rpc.mock.calls.map(([nome]) => nome).filter((n) => n.startsWith("cancelar_venda"))).toEqual([
      "cancelar_venda_devolvendo_estoque", "cancelar_venda_fechada",
    ]);
    expect(entradasNoEstoque()).toEqual([]);
    expect(retorno).toEqual({
      error: null, notaAutorizada: false, autorizadoPor: null,
      pendencias: { financeiroNaoCancelado: false, estoqueNaoDevolvido: [], estoqueAConferir: CONFERIR_X },
    });
    expect(avisosDoCancelamento(retorno)).toEqual([
      "Este produto pode não ter voltado ao estoque: 1 un de X. Conte o que tem na prateleira e compare com o saldo no Estoque: se a contagem passar do saldo em cerca dessa quantidade, dê entrada dela, na mesma unidade.",
    ]);
  });

  it("banco antes da 20270203 (o caminho direto na tabela): também não dá entrada, e manda conferir", async () => {
    const app = montar();
    await comVendaFechada(app);
    semAFuncaoNova();
    mockSupabase.rpc.mockClear();

    const retorno = await cancelar(app);

    expect(retorno.error).toBeNull();
    expect(entradasNoEstoque()).toEqual([]);
    expect(retorno.pendencias.estoqueAConferir).toEqual(CONFERIR_X);
  });

  it("a devolução que falhou no banco: a venda fica cancelada, nada volta sozinho e tudo vai para conferir", async () => {
    const app = montar();
    await comVendaFechada(app);
    respostas.estoqueDoBanco = { falhou: true };

    const retorno = await cancelar(app);

    expect(retorno.error).toBeNull();
    expect(app.current.sales.find((s) => s.id === "venda-1").cancelada).toBe(true);
    expect(entradasNoEstoque()).toEqual([]);
    expect(retorno.pendencias.estoqueAConferir).toEqual(CONFERIR_X);
  });

  // Ajuste 1 da revisão: a falha de sempre (outra rodada mudando o formato da
  // composição, por exemplo) fazia todo cancelamento pedir conferência sem a
  // equipe saber. Vai para o registro de erros com o código do banco, nunca
  // com a mensagem.
  it("a devolução que falhou no banco é reportada à equipe, com o código do erro e sem a mensagem", async () => {
    const app = montar();
    await comVendaFechada(app);
    respostas.estoqueDoBanco = { falhou: true, codigo: "22P02" };

    await cancelar(app);

    expect(reportarInconsistencia).toHaveBeenCalledTimes(1);
    expect(reportarInconsistencia).toHaveBeenCalledWith(
      "devolução do estoque falhou no banco",
      { acao: "cancelarVendaFechada", tabela: "estoque", venda_id: "venda-1", codigo: "22P02" },
    );
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("a devolução que falhou num banco que ainda não manda o código também é reportada, com o código nulo", async () => {
    const app = montar();
    await comVendaFechada(app);
    respostas.estoqueDoBanco = { falhou: true };

    await cancelar(app);

    expect(reportarInconsistencia).toHaveBeenCalledWith(
      "devolução do estoque falhou no banco",
      { acao: "cancelarVendaFechada", tabela: "estoque", venda_id: "venda-1", codigo: null },
    );
  });

  it("a devolução que deu certo, e o banco sem a função nova, não reportam nada", async () => {
    const app = montar();
    await comVendaFechada(app);
    await cancelar(app);
    expect(reportarInconsistencia).not.toHaveBeenCalled();

    const outra = montar();
    await comVendaFechada(outra);
    semADevolucaoNoBanco();
    await cancelar(outra);
    expect(reportarInconsistencia).not.toHaveBeenCalled();
  });

  it("cancelar de novo (GMC01 da função nova) não devolve nada e pede para conferir, como antes", async () => {
    const app = montar();
    await comVendaFechada(app);
    respostas["rpc.cancelar_venda_devolvendo_estoque"] = { data: null, error: { code: "GMC01", message: "Esta venda já foi cancelada." } };
    mockSupabase.rpc.mockClear();

    const retorno = await cancelar(app);

    expect(retorno.error).toEqual({ code: "ja_cancelada", message: "Esta venda já foi cancelada." });
    expect(entradasNoEstoque()).toEqual([]);
    expect(retorno.pendencias.estoqueAConferir).toEqual(CONFERIR_X);
    expect(mockSupabase.rpc.mock.calls.filter(([nome]) => nome === "cancelar_venda_fechada")).toEqual([]);
  });
});
