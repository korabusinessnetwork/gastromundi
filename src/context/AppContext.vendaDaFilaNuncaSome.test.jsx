// @vitest-environment jsdom
//
// Rodada 212 (TD050): a venda fechada sem internet era descartada da fila, com o
// dinheiro já recebido, quando o reenvio era recusado por motivo que não era a
// rede. Decisões do dono:
//   1. Mensalidade bloqueada: a fila para e guarda tudo (vendas, comandas,
//      lançamentos); regularizada, sobe sozinha na próxima passada. Um aviso diz
//      quantos registros esperam.
//   2. Cargo que não grava venda logado (o garçom): a venda e o que depende dela
//      esperam na fila, sem ir ao banco, até entrar alguém que grava venda; o que
//      o garçom pode gravar (as comandas) continua subindo.
//   3. Outra recusa definitiva da venda paga: a venda fica guardada com o aviso
//      e o botão "Tentar de novo"; o suporte é avisado uma vez.
//
// O banco falso faz o que o banco de verdade faz (medido no banco montado pelos
// cenários, com todas as migrations): com a mensalidade bloqueada, a pergunta
// assinatura_atual_ativa() diz falso, a gravação recusa com 42501 e o nome da
// regra da mensalidade, e a alteração e a exclusão da comanda passam EM
// SILÊNCIO sem gravar nada; com o garçom, a venda e o lançamento recusam pela
// regra sem nome e a baixa de estoque recusa com P0001.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, screen, fireEvent } from "@testing-library/react";

const banco = vi.hoisted(() => ({}));

const mockSupabase = vi.hoisted(() => {
  const ERRO_DE_REDE = { message: "TypeError: Failed to fetch" };
  const FRENTE_DE_CAIXA = ["caixa", "gerente", "admin"];
  // O banco decide pelo cargo do token (ajuste 1 da revisão: pode não ser o da
  // aba); sem login, nenhum.
  const cargo = () => (banco.semLogin ? null : (banco.cargoDoToken ?? banco.perfil?.role));
  const regraDaMensalidade = (tabela, operacao) => ({
    code: "42501",
    message: `new row violates row-level security policy "${tabela}_assinatura_${operacao}" for table "${tabela}"`,
  });
  const regraSemNome = (tabela) => ({ code: "42501", message: `new row violates row-level security policy for table "${tabela}"` });
  const resposta = (fn) => {
    const builder = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "in", "single", "maybeSingle", "gte", "lte", "not", "or", "range"]) {
      builder[m] = () => builder;
    }
    builder.then = (ok, falha) => Promise.resolve()
      .then(() => (banco.online ? fn() : { data: null, error: ERRO_DE_REDE }))
      .then(ok, falha);
    return builder;
  };
  return {
    from: (tabela) => ({
      select: () => {
        const b = resposta(() => ({ data: [], error: null }));
        if (tabela === "users") b.single = () => Promise.resolve({ data: banco.perfil, error: null });
        return b;
      },
      insert: (linhas) => resposta(() => {
        const lista = Array.isArray(linhas) ? linhas : [linhas];
        if (tabela === "lancamentos") {
          if (banco.mensalidadeBloqueada) return { data: null, error: regraDaMensalidade("lancamentos", "insert") };
          const pode = ["gerente", "admin"].includes(cargo()) || (cargo() === "caixa" && lista.every((l) => l.origem === "venda"));
          if (!pode) return { data: null, error: regraSemNome("lancamentos") };
          banco.gravacoes.push(...lista.map((l) => `lancamento:${l.id}`));
        }
        return { data: null, error: null };
      }),
      upsert: (linha) => resposta(() => {
        if (tabela === "pending") {
          if (banco.mensalidadeBloqueada) return { data: null, error: regraDaMensalidade("pending", "insert") };
          banco.gravacoes.push(`comanda:${linha.id}`);
        }
        return { data: null, error: null };
      }),
      update: (campos) => {
        const b = resposta(() => {
          // A regra RESTRICTIVE de UPDATE esconde a linha: zero linhas, sem erro.
          if (tabela === "pending" && !banco.mensalidadeBloqueada) banco.gravacoes.push(`comanda-alterada:${b.__id}:${campos.total}`);
          return { data: [], error: null };
        });
        const eqOriginal = b.eq;
        b.eq = (coluna, valor) => { b.__id = valor; return eqOriginal(coluna, valor); };
        return b;
      },
      delete: () => {
        // Rodada 220: a exclusão da comanda pede de volta a linha apagada. A
        // regra RESTRICTIVE da mensalidade esconde a linha: zero linhas, sem erro.
        const b = resposta(() => {
          if (tabela !== "pending") return { data: null, error: null };
          if (banco.mensalidadeBloqueada) return { data: [], error: null };
          banco.gravacoes.push(`comanda-apagada:${b.__id}`);
          return { data: [{ id: b.__id }], error: null };
        });
        const eqOriginal = b.eq;
        b.eq = (coluna, valor) => { b.__id = valor; return eqOriginal(coluna, valor); };
        return b;
      },
    }),
    rpc: (nome, args) => ({ then: (ok, falha) => Promise.resolve().then(() => {
      if (!banco.online) return { data: null, error: ERRO_DE_REDE };
      banco.rpcs.push(nome);
      if (nome === "assinatura_atual_ativa") {
        if (banco.semAPergunta) return { data: null, error: { code: "PGRST202", message: "Could not find the function public.assinatura_atual_ativa" } };
        return { data: !banco.mensalidadeBloqueada, error: null };
      }
      if (nome === "registrar_venda_completa") {
        if (banco.vendas.includes(args.p_venda.id)) return { data: "ja_existia", error: null };
        if (banco.recusarVenda) return { data: null, error: banco.recusarVenda };
        if (!FRENTE_DE_CAIXA.includes(cargo())) return { data: null, error: regraSemNome("vendas") };
        if (banco.mensalidadeBloqueada) return { data: null, error: regraDaMensalidade("vendas", "insert") };
        banco.vendas.push(args.p_venda.id);
        banco.gravacoes.push(`venda:${args.p_venda.id}`);
        banco.aoGravarVenda?.(args.p_venda.id);
        return { data: "gravada", error: null };
      }
      if (nome === "autorizar_desconto") return { data: { autorizado: true, autorizado_por: "Gil Gerente" }, error: null };
      if (nome === "baixar_estoque") {
        if (!FRENTE_DE_CAIXA.includes(cargo())) return { data: null, error: { code: "P0001", message: "Sem permissão para baixar estoque." } };
        // Roda como dono: passa mesmo com a mensalidade bloqueada.
        banco.gravacoes.push(`baixa:${args.p_produto_id}`);
        return { data: [{ quantidade: 10, minimo: 0 }], error: null };
      }
      if (nome === "gravar_itens_comanda") {
        // Com a mensalidade bloqueada, a leitura da comanda não acha a linha e a
        // função devolve nulo, sem gravar e sem erro.
        if (!banco.mensalidadeBloqueada) banco.gravacoes.push(`itens:${args.p_id}`);
        return { data: null, error: null };
      }
      return { data: null, error: null };
    }).then(ok, falha) }),
    channel: () => {
      const ch = { on: () => ch, subscribe: () => ch };
      return ch;
    },
    removeChannel: () => {},
    auth: {
      getSession: () => Promise.resolve({ data: { session: banco.sessao } }),
      signOut: () => Promise.resolve({ error: null }),
      signInWithPassword: () => Promise.resolve(banco.proximoLogin ?? { data: null, error: { message: "nao usado" } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  };
});

vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({
  reportarFalha: vi.fn(),
  reportarInconsistencia: vi.fn(),
  setTenantObservabilidade: vi.fn(),
}));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/fiscal/dados/fiscal", async (importOriginal) => ({
  ...(await importOriginal()),
  emitirDocumentoFiscal: vi.fn(() => {
    banco.gravacoes.push("nota");
    return Promise.resolve({ status: "autorizada" });
  }),
}));
vi.mock("@/features/estoque/regras/estoque", async (importOriginal) => ({
  ...(await importOriginal()),
  gerarAlertaBaixaFalhou: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })),
  moduloHabilitado: () => true,
  addonHabilitado: () => false,
}));

import { reportarFalha } from "@/lib/observabilidade";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { gerarAlertaBaixaFalhou } from "@/features/estoque/regras/estoque";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, TOKEN_DE_TESTE, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { VENDA_SEM_DADOS_NO_AVISO, ENTRAR_PARA_TENTAR_DE_NOVO } from "@/features/caixa/regras/esperaDaFila";
import { AppProvider } from "./AppContext";
import { useContextoCompleto } from "@/test/contextoCompleto";

const PERFIL_GARCOM = { id: 3, name: "Gabi", username: "gabi", role: "garcom", auth_id: "auth-gabi", permissions: null };
const PERFIL_CAIXA = { id: 2, name: "Carla", username: "carla", role: "caixa", auth_id: "auth-carla", permissions: null };

const VENDA = {
  id: "venda-paga",
  comanda: "7",
  subtotal: 12,
  valorTaxa: 0,
  valorAjuste: 0,
  total: 12,
  items: [{ id: 4, name: "Pão de queijo", price: 6, qty: 2 }],
  pagamentos: [{ metodo: "pix", valor: 12 }],
};
const RECEITA = {
  tipo: "insert_lancamento",
  dados: { id: "receita-1", tipo: "receita", categoria: "vendas", descricao: "Venda, comanda 7", valor: 12,
    competencia: "2026-12-19", status: "recebido", origem: "venda", venda_id: "venda-paga", cliente_id: null },
  usuario: "carla",
};
const NOTA = { tipo: "emitir_nfce", vendaId: "venda-paga", venda: VENDA, usuario: "carla" };
const BAIXA = { tipo: "rpc_baixar_estoque", produtoId: 4, qtd: 2, opId: "op-baixa-1" };

let onLineOriginal;

async function rede(ligada) {
  banco.online = ligada;
  await act(async () => {
    window.dispatchEvent(new Event(ligada ? "online" : "offline"));
  });
  for (let i = 0; i < 8; i++) await act(async () => {});
}

function montar() {
  const app = { current: null };
  function Sonda() {
    app.current = useContextoCompleto();
    return null;
  }
  render(<AppProvider><Sonda /></AppProvider>);
  return app;
}

/** Enfileira, sem internet, o que o caixa deixa na fila ao fechar a comanda. */
async function enfileirar(app, ...ops) {
  await act(async () => {
    for (const op of ops) app.current.enfileirarOffline(op);
  });
}

const vendaNaFila = { tipo: "insert_venda", payload: { id: VENDA.id, data: VENDA } };

/** Entra no aparelho com `perfil` pela tela de login. */
async function entrar(app, perfil) {
  banco.perfil = perfil;
  banco.semLogin = false;
  banco.sessao = { access_token: TOKEN_DE_TESTE, user: { id: perfil.auth_id } };
  banco.proximoLogin = { data: { user: { id: perfil.auth_id }, session: { access_token: TOKEN_DE_TESTE } }, error: null };
  guardarTokenDeTeste();
  let r;
  await act(async () => { r = await app.current.login(perfil.username, "senha"); });
  for (let i = 0; i < 10; i++) await act(async () => {});
  expect(r).toEqual({ ok: true });
}

async function sair(app) {
  await act(async () => { await app.current.logout(); });
  for (let i = 0; i < 3; i++) await act(async () => {});
}

const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const tokenCom = (carga) => `${b64url({ alg: "HS256" })}.${b64url(carga)}.x`;
const RECUSA_DO_BANCO = { code: "23514", message: "new row for relation \"vendas\" violates check constraint \"vendas_total_check\"" };
const indicador = () => screen.queryByRole("status");
const perguntas = () => banco.rpcs.filter((n) => n === "assinatura_atual_ativa").length;

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  Object.assign(banco, {
    online: true, vendas: [], gravacoes: [], rpcs: [], mensalidadeBloqueada: false, semAPergunta: false,
    recusarVenda: null, proximoLogin: null, semLogin: false, cargoDoToken: null, aoGravarVenda: null,
    sessao: { access_token: TOKEN_DE_TESTE, user: { id: PERFIL_CAIXA.auth_id } },
    perfil: PERFIL_CAIXA,
  });
  guardarTokenDeTeste();
  onLineOriginal = Object.getOwnPropertyDescriptor(window.navigator, "onLine");
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => banco.online });
});

afterEach(() => {
  vi.useRealTimers();
  if (onLineOriginal) Object.defineProperty(window.navigator, "onLine", onLineOriginal);
  else delete window.navigator.onLine;
});

describe("estabelecimento bloqueado pela mensalidade (decisão 1)", () => {
  it("a fila para e guarda tudo, sem gravar nada em silêncio, e sobe sozinha na passada seguinte à regularização", async () => {
    // O reenvio de cada minuto é o que sobe a fila "sem ninguém tocar".
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const app = montar();
    await act(async () => {});
    await rede(false);
    await enfileirar(app,
      { tipo: "update", id: "comanda-3", changes: { total: 30 } },
      { tipo: "update_itens", id: "comanda-3", items: [], baseUids: [], total: 30 },
      vendaNaFila, BAIXA, RECEITA, NOTA,
      { tipo: "delete", id: "comanda-7" });

    banco.mensalidadeBloqueada = true;
    await rede(true);
    // O banco disse que está bloqueado: nada foi gravado, nem a alteração da
    // comanda que ele aceitaria em silêncio sem gravar, nem a baixa de estoque
    // que ele aceitaria de verdade.
    expect(banco.gravacoes).toEqual([]);
    expect(banco.rpcs).toEqual(["assinatura_atual_ativa"]);
    expect(filaOffline.tamanho()).toBe(7);
    expect(filaOffline.listar().every((op) => !op.retida)).toBe(true);
    expect(reportarFalha).not.toHaveBeenCalled();
    // O aviso diz que há registros esperando, sem o número de operações da fila
    // (ajuste da revisão da rodada 293), e nada aparece como "enviando".
    expect(indicador()).toHaveTextContent("Há registros guardados esperando a mensalidade ser regularizada");
    expect(app.current.esperaDaFila).toEqual({ motivo: "mensalidade", quantidade: 7 });
    expect(screen.queryByText(/Enviando/)).toBeNull();

    // A passada de cada minuto pergunta de novo, uma vez, e para.
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    for (let i = 0; i < 5; i++) await act(async () => {});
    expect(perguntas()).toBe(2);
    expect(banco.gravacoes).toEqual([]);
    expect(filaOffline.tamanho()).toBe(7);

    // A mensalidade é regularizada. Ninguém toca em nada: a passada seguinte sobe tudo, em ordem.
    banco.mensalidadeBloqueada = false;
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    for (let i = 0; i < 8; i++) await act(async () => {});
    expect(banco.gravacoes).toEqual([
      "comanda-alterada:comanda-3:30", "itens:comanda-3", "venda:venda-paga", "baixa:4", "lancamento:receita-1", "nota",
      "comanda-apagada:comanda-7",
    ]);
    expect(filaOffline.tamanho()).toBe(0);
    expect(indicador()).toBeNull();
  });

  it("sem a resposta da pergunta, a recusa da regra da mensalidade para a fila e guarda a venda, sem descartar", async () => {
    banco.semAPergunta = true;
    const app = montar();
    await act(async () => {});
    await rede(false);
    await enfileirar(app, vendaNaFila, RECEITA);
    banco.mensalidadeBloqueada = true;
    await rede(true);

    expect(banco.rpcs).toEqual(["assinatura_atual_ativa", "registrar_venda_completa"]);
    expect(filaOffline.listar().map((op) => [op.tipo, op.retida ?? null])).toEqual([["insert_venda", null], ["insert_lancamento", null]]);
    expect(app.current.vendasGuardadas).toEqual([]);
    expect(reportarFalha).not.toHaveBeenCalled();
    expect(indicador()).toHaveTextContent("Há registros guardados esperando a mensalidade ser regularizada");
    expect(app.current.esperaDaFila).toEqual({ motivo: "mensalidade", quantidade: 2 });

    banco.mensalidadeBloqueada = false;
    await rede(false);
    await rede(true);
    expect(banco.gravacoes).toEqual(["venda:venda-paga", "lancamento:receita-1"]);
    expect(filaOffline.tamanho()).toBe(0);
    expect(indicador()).toBeNull();
  });
});

describe("garçom logado quando a internet volta (decisão 2)", () => {
  it("as comandas sobem; a venda, a baixa, a receita e a nota esperam sem ir ao banco; o caixa entra e elas sobem, a venda primeiro", async () => {
    banco.perfil = PERFIL_GARCOM;
    banco.sessao = { access_token: TOKEN_DE_TESTE, user: { id: PERFIL_GARCOM.auth_id } };
    const app = montar();
    await act(async () => {});
    expect(app.current.currentUser).toMatchObject({ username: "gabi" });
    await rede(false);
    await enfileirar(app, vendaNaFila, BAIXA, RECEITA, NOTA, { tipo: "delete", id: "comanda-7" }, { tipo: "update", id: "comanda-9", changes: { total: 8 } });

    await rede(true);
    // O garçom grava comanda: elas sobem.
    expect(banco.gravacoes).toEqual(["comanda-apagada:comanda-7", "comanda-alterada:comanda-9:8"]);
    // O resto nem foi ao banco: não houve recusa, alerta de estoque, nem registro de falha.
    expect(banco.rpcs.filter((n) => n !== "assinatura_atual_ativa")).toEqual([]);
    expect(filaOffline.listar().map((op) => [op.tipo, op.retida ?? null])).toEqual([
      ["insert_venda", null], ["rpc_baixar_estoque", null], ["insert_lancamento", null], ["emitir_nfce", null],
    ]);
    expect(reportarFalha).not.toHaveBeenCalled();
    expect(gerarAlertaBaixaFalhou).not.toHaveBeenCalled();
    expect(app.current.vendasGuardadas).toEqual([]);
    expect(indicador()).toHaveTextContent("Há registros guardados esperando o caixa, o gerente ou o admin entrar neste aparelho");
    expect(app.current.esperaDaFila).toEqual({ motivo: "quem_grava", quantidade: 4 });

    // A rede pisca: continua sem ir ao banco.
    await rede(false);
    await rede(true);
    expect(banco.rpcs.filter((n) => n !== "assinatura_atual_ativa")).toEqual([]);
    expect(filaOffline.tamanho()).toBe(4);

    // O garçom sai e a caixa entra: tudo sobe, a venda antes da receita e da nota.
    await act(async () => { await app.current.logout(); });
    for (let i = 0; i < 3; i++) await act(async () => {});
    await entrar(app, PERFIL_CAIXA);
    expect(banco.gravacoes.slice(2)).toEqual(["venda:venda-paga", "baixa:4", "lancamento:receita-1", "nota"]);
    expect(filaOffline.tamanho()).toBe(0);
    expect(indicador()).toBeNull();
  });
});

describe("outra recusa definitiva da venda paga (decisão 3)", () => {
  const RECUSA = { code: "23514", message: "new row for relation \"vendas\" violates check constraint \"vendas_total_check\"" };

  it("a venda fica guardada com o aviso e o Tentar de novo, a receita e a nota esperam com ela, e o suporte é avisado uma vez", async () => {
    const app = montar();
    await act(async () => {});
    await rede(false);
    await enfileirar(app, vendaNaFila, RECEITA, NOTA);
    banco.recusarVenda = RECUSA;
    await rede(true);

    expect(filaOffline.listar().map((op) => [op.tipo, op.retida?.motivo ?? null])).toEqual([
      ["insert_venda", "venda_recusada"], ["insert_lancamento", "venda_guardada"], ["emitir_nfce", "venda_guardada"],
    ]);
    expect(banco.gravacoes).toEqual([]);
    expect(screen.getByText("Uma venda está guardada neste aparelho")).toBeInTheDocument();
    expect(screen.getByText("O sistema recusou esta venda ao enviar, e ela ficou guardada aqui para não se perder.")).toBeInTheDocument();
    expect(screen.getByText(/Comanda 7, total R\$\s?12,00/)).toBeInTheDocument();
    expect(reportarFalha).toHaveBeenCalledTimes(1);
    expect(reportarFalha).toHaveBeenCalledWith(
      expect.objectContaining({ code: "23514" }),
      expect.objectContaining({ acao: "drenarPendenciasOffline", op: "insert_venda", venda_id: "venda-paga" }),
    );
    expect(emitirEvento).toHaveBeenCalledWith("venda.gravacao.incompleta", "pdv", expect.objectContaining({ venda_id: "venda-paga" }), "carla");
    // Nada disso conta como "enviando".
    expect(indicador()).toBeNull();

    // A rede pisca: a guardada não é reenviada sozinha, e o suporte não é avisado de novo.
    await rede(false);
    await rede(true);
    expect(banco.rpcs.filter((n) => n === "registrar_venda_completa")).toHaveLength(1);
    expect(reportarFalha).toHaveBeenCalledTimes(1);

    // Tentar de novo, e o banco recusa outra vez: continua guardada, sem novo aviso ao suporte.
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" })); });
    for (let i = 0; i < 8; i++) await act(async () => {});
    expect(banco.rpcs.filter((n) => n === "registrar_venda_completa")).toHaveLength(2);
    expect(filaOffline.tamanho()).toBe(3);
    expect(screen.getByText("O sistema recusou esta venda de novo. Anote a comanda e o total e fale com o suporte.")).toBeInTheDocument();
    expect(reportarFalha).toHaveBeenCalledTimes(1);

    // O banco volta a aceitar: Tentar de novo sobe a venda, e a receita e a nota atrás dela.
    banco.recusarVenda = null;
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" })); });
    for (let i = 0; i < 8; i++) await act(async () => {});
    expect(banco.gravacoes).toEqual(["venda:venda-paga", "lancamento:receita-1", "nota"]);
    expect(filaOffline.tamanho()).toBe(0);
    expect(screen.queryByText("Uma venda está guardada neste aparelho")).toBeNull();
  });
});

// Ajuste 1 da revisão da rodada 212: os achados da revisão e da revisão de
// segurança, cada um reproduzido aqui antes da correção.
describe("ajuste 1 da revisão", () => {
  const passadas = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => {}); };

  // P-02 e A-01: a guarda do desconto contava como recusa da venda.
  it("a venda guardada pelo desconto, autorizada e recusada por outro motivo, vai ao suporte uma vez e não diz de novo", async () => {
    const app = montar();
    await act(async () => {});
    await rede(false);
    await enfileirar(app, vendaNaFila);
    banco.recusarVenda = { code: "GMD01", message: "Desconto sem a autorização registrada." };
    await rede(true);
    expect(filaOffline.listar().map((op) => op.retida?.motivo)).toEqual(["desconto_sem_autorizacao"]);
    expect(reportarFalha).not.toHaveBeenCalled();

    // O gerente autoriza; o banco recusa a venda por outro motivo.
    banco.recusarVenda = RECUSA_DO_BANCO;
    fireEvent.change(screen.getByLabelText(/Senha do gerente ou admin/), { target: { value: "senha-do-gil" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Autorizar e enviar" })); });
    await passadas();
    expect(banco.rpcs.filter((n) => n === "registrar_venda_completa")).toHaveLength(2);
    expect(filaOffline.listar().map((op) => op.retida?.motivo)).toEqual(["venda_recusada"]);
    expect(screen.getByText("O sistema recusou esta venda ao enviar, e ela ficou guardada aqui para não se perder.")).toBeInTheDocument();
    expect(screen.queryByText(/recusou esta venda de novo/)).toBeNull();
    expect(reportarFalha).toHaveBeenCalledTimes(1);
    expect(reportarFalha).toHaveBeenCalledWith(
      expect.objectContaining({ code: "23514" }),
      expect.objectContaining({ op: "insert_venda", venda_id: "venda-paga" }),
    );
    expect(emitirEvento.mock.calls.filter(([nome]) => nome === "venda.gravacao.incompleta")).toHaveLength(1);

    // Recusada de novo pelo mesmo motivo: agora sim "de novo", sem outro aviso ao suporte.
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" })); });
    await passadas();
    expect(screen.getByText("O sistema recusou esta venda de novo. Anote a comanda e o total e fale com o suporte.")).toBeInTheDocument();
    expect(reportarFalha).toHaveBeenCalledTimes(1);
  });

  // P-03 e menor 3: a marca da mensalidade ficava depois da troca de login.
  it("a caixa sai e o garçom entra: a marca da mensalidade cai, e o indicador diz que falta o caixa", async () => {
    const app = montar();
    await act(async () => {});
    await rede(false);
    await enfileirar(app, vendaNaFila, RECEITA);
    banco.mensalidadeBloqueada = true;
    await rede(true);
    expect(indicador()).toHaveTextContent("Há registros guardados esperando a mensalidade ser regularizada");

    // A mensalidade é paga em outro aparelho, e antes da passada seguinte a caixa sai e o garçom entra.
    banco.mensalidadeBloqueada = false;
    await sair(app);
    await entrar(app, PERFIL_GARCOM);
    // Só há o que o garçom não grava: nada foi perguntado ao banco.
    expect(perguntas()).toBe(1);
    expect(indicador()).toHaveTextContent("Há registros guardados esperando o caixa, o gerente ou o admin entrar neste aparelho");
    expect(app.current.esperaDaFila).toEqual({ motivo: "quem_grava", quantidade: 2 });
  });

  // P-01: a passada conferia a sessão só no começo.
  it("a caixa sai no meio da passada: nada é descartado nem carimbado, e tudo sobe quando ela volta", async () => {
    const VENDA_2 = { ...VENDA, id: "venda-2", comanda: "8" };
    const RECEITA_2 = { ...RECEITA, dados: { ...RECEITA.dados, id: "receita-2", venda_id: "venda-2", descricao: "Venda, comanda 8" } };
    const app = montar();
    await act(async () => {});
    await rede(false);
    await enfileirar(app, vendaNaFila, RECEITA, { tipo: "insert_venda", payload: { id: "venda-2", data: VENDA_2 } }, RECEITA_2);
    // A caixa sai (o botão Sair, a inatividade, o fim do turno) logo depois que a primeira venda subiu.
    banco.aoGravarVenda = (id) => {
      if (id !== "venda-paga") return;
      banco.semLogin = true;
      void app.current.logout();
    };
    await rede(true);
    await passadas();
    expect(banco.gravacoes).toEqual(["venda:venda-paga"]);
    expect(filaOffline.listar().map((op) => [op.tipo, op.retida ?? null])).toEqual([
      ["insert_lancamento", null], ["insert_venda", null], ["insert_lancamento", null],
    ]);
    expect(reportarFalha).not.toHaveBeenCalled();
    expect(app.current.vendasGuardadas).toEqual([]);

    // A caixa volta: a receita da primeira venda, a segunda venda e a receita dela sobem, em ordem.
    banco.aoGravarVenda = null;
    await entrar(app, PERFIL_CAIXA);
    expect(banco.gravacoes).toEqual(["venda:venda-paga", "lancamento:receita-1", "venda:venda-2", "lancamento:receita-2"]);
    expect(filaOffline.tamanho()).toBe(0);
  });

  // Menor 1: a venda sem os dados fazia o reenvio lançar e travava a fila.
  it("a venda sem os dados não trava a fila: fica guardada com o aviso, e o que vem depois sobe uma vez", async () => {
    const app = montar();
    await act(async () => {});
    await rede(false);
    await enfileirar(app,
      { tipo: "update", id: "comanda-3", changes: { total: 30 } },
      { tipo: "insert_venda", payload: { id: "venda-sem-dados", data: null } },
      { tipo: "delete", id: "comanda-7" });
    await rede(true);
    expect(banco.gravacoes).toEqual(["comanda-alterada:comanda-3:30", "comanda-apagada:comanda-7"]);
    expect(filaOffline.listar().map((op) => [op.tipo, op.retida?.motivo ?? null])).toEqual([["insert_venda", "venda_recusada"]]);
    // Ajuste 2 da revisão: diz o que ela é e quando foi guardada, manda falar com
    // o suporte, e não oferece o Tentar de novo, que nunca a resolveria.
    expect(screen.getByText(/^Venda sem os dados, guardada em \d\d\/\d\d às \d\d:\d\d$/)).toBeInTheDocument();
    expect(screen.getByText(VENDA_SEM_DADOS_NO_AVISO)).toBeInTheDocument();
    expect(screen.queryByText("Venda sem comanda")).toBeNull();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(reportarFalha).toHaveBeenCalledTimes(1);
    expect(reportarFalha).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ op: "insert_venda", venda_id: "venda-sem-dados" }));

    // A passada seguinte não reenvia o que já subiu.
    await rede(false);
    await rede(true);
    expect(banco.gravacoes).toHaveLength(2);
  });

  // Menor 4: a op de outro estabelecimento contava como "enviando" para sempre.
  it("a op de outro estabelecimento não aparece como enviando nem esconde o aviso da espera", async () => {
    banco.perfil = PERFIL_GARCOM;
    banco.sessao = { access_token: TOKEN_DE_TESTE, user: { id: PERFIL_GARCOM.auth_id } };
    const app = montar();
    await act(async () => {});
    await rede(false);
    await enfileirar(app, vendaNaFila);
    // Uma comanda de outro estabelecimento ficou neste aparelho (a sessão dele saiu sem internet).
    filaOffline.enfileirar({ tipo: "update", id: "comanda-de-outra-loja", changes: { total: 5 }, __tenant: "outro-estabelecimento" });
    await rede(true);
    expect(banco.gravacoes).toEqual([]);
    expect(filaOffline.tamanho()).toBe(2);
    expect(indicador()).toHaveTextContent("Há registros guardados esperando o caixa, o gerente ou o admin entrar neste aparelho");
    expect(app.current.esperaDaFila).toEqual({ motivo: "quem_grava", quantidade: 1 });
    expect(screen.queryByText(/Enviando/)).toBeNull();
  });

  // Menor 5: a espera usava o cargo da aba, e o banco decide pelo do token.
  it("a aba é da caixa, mas o token guardado é do garçom: a venda espera, sem ir ao banco", async () => {
    // Outra aba deste navegador entrou depois com o garçom: o token guardado, o
    // mesmo para todas as abas e o que vai ao banco, é o dele.
    const tokenDoGarcom = tokenCom({ sub: PERFIL_GARCOM.auth_id, app_metadata: { tenant_id: TENANT_DE_TESTE, gastro_role: "garcom" } });
    banco.sessao = { access_token: tokenDoGarcom, user: { id: PERFIL_CAIXA.auth_id } };
    banco.cargoDoToken = "garcom";
    window.localStorage.setItem("sb-teste-auth-token", JSON.stringify({ access_token: tokenDoGarcom }));
    const app = montar();
    await act(async () => {});
    expect(app.current.currentUser).toMatchObject({ role: "caixa" });
    await rede(false);
    await enfileirar(app, vendaNaFila, { tipo: "delete", id: "comanda-7" });
    await rede(true);
    expect(banco.rpcs.filter((n) => n === "registrar_venda_completa")).toEqual([]);
    expect(banco.gravacoes).toEqual(["comanda-apagada:comanda-7"]);
    expect(filaOffline.listar().map((op) => [op.tipo, op.retida ?? null])).toEqual([["insert_venda", null]]);
    expect(reportarFalha).not.toHaveBeenCalled();
    expect(indicador()).toHaveTextContent("Há registros guardados esperando o caixa, o gerente ou o admin entrar neste aparelho");
    expect(app.current.esperaDaFila).toEqual({ motivo: "quem_grava", quantidade: 1 });
  });
});

// Ajuste 2 da revisão da rodada 212. O token do Supabase guardado no navegador é
// um só para todas as abas da mesma origem (o do último login), e a gravação vai
// com ele: o banco grava no estabelecimento DELE (vendas.tenant_id é
// tenant_atual_id(), e nem registrar_venda_completa nem o lançamento mandam o
// estabelecimento). Com o token de outro estabelecimento, a venda paga de A
// entraria no caixa de B e sumiria da fila de A. A fila só sai quando o token é
// do estabelecimento da sessão da aba.
describe("ajuste 2 da revisão: o token guardado de outro estabelecimento", () => {
  const passadas = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => {}); };
  const OUTRO_ESTABELECIMENTO = "66666666-6666-6666-6666-666666666666";
  const guardarToken = (appMetadata) => window.localStorage.setItem("sb-teste-auth-token",
    JSON.stringify({ access_token: tokenCom({ sub: "auth-outro", app_metadata: appMetadata }) }));
  const filaComo = () => filaOffline.listar().map((op) => [op.tipo, op.__tenant ?? null, op.retida ?? null]);

  it("a aba do garçom de A com o token de um caixa de B: nada vai ao banco, e a venda e a receita esperam em A", async () => {
    banco.perfil = PERFIL_GARCOM;
    banco.sessao = { access_token: TOKEN_DE_TESTE, user: { id: PERFIL_GARCOM.auth_id } };
    const app = montar();
    await act(async () => {});
    expect(app.current.currentUser).toMatchObject({ role: "garcom" });
    await rede(false);
    await enfileirar(app, vendaNaFila, RECEITA);
    // Outra aba deste navegador entrou com um caixa de B: o token guardado é o dele.
    banco.cargoDoToken = "caixa";
    guardarToken({ tenant_id: OUTRO_ESTABELECIMENTO, gastro_role: "caixa" });
    await rede(true);
    expect(banco.rpcs).toEqual([]);
    expect(banco.gravacoes).toEqual([]);
    expect(filaComo()).toEqual([["insert_venda", TENANT_DE_TESTE, null], ["insert_lancamento", TENANT_DE_TESTE, null]]);
    expect(reportarFalha).not.toHaveBeenCalled();
    expect(app.current.vendasGuardadas).toEqual([]);
  });

  it("a aba do caixa de A com o token de B: nada vai ao banco (o caso que já existia antes da rodada)", async () => {
    const app = montar();
    await act(async () => {});
    await rede(false);
    await enfileirar(app, vendaNaFila, RECEITA, { tipo: "delete", id: "comanda-7" });
    banco.cargoDoToken = "caixa";
    guardarToken({ tenant_id: OUTRO_ESTABELECIMENTO, gastro_role: "caixa" });
    await rede(true);
    expect(banco.rpcs).toEqual([]);
    expect(banco.gravacoes).toEqual([]);
    expect(filaOffline.tamanho()).toBe(3);
    expect(filaOffline.listar().every((op) => !op.retida)).toBe(true);
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("o token trocado para B no meio da passada a faz parar, sem carimbo e sem descarte; com o de A de volta, sobe", async () => {
    const app = montar();
    await act(async () => {});
    await rede(false);
    await enfileirar(app, vendaNaFila, RECEITA);
    // Logo depois que a venda subiu, outra aba entrou com um caixa de B.
    banco.aoGravarVenda = () => guardarToken({ tenant_id: OUTRO_ESTABELECIMENTO, gastro_role: "caixa" });
    await rede(true);
    await passadas();
    expect(banco.gravacoes).toEqual(["venda:venda-paga"]);
    expect(filaComo()).toEqual([["insert_lancamento", TENANT_DE_TESTE, null]]);
    expect(reportarFalha).not.toHaveBeenCalled();

    // O token volta a ser de A (a caixa entra de novo): a receita sobe.
    banco.aoGravarVenda = null;
    guardarTokenDeTeste();
    await rede(false);
    await rede(true);
    expect(banco.gravacoes).toEqual(["venda:venda-paga", "lancamento:receita-1"]);
    expect(filaOffline.tamanho()).toBe(0);
  });

  it("a aba do garçom com o token de quem entrou no Console (sem estabelecimento, cargo plataforma): a venda espera", async () => {
    banco.perfil = PERFIL_GARCOM;
    banco.sessao = { access_token: TOKEN_DE_TESTE, user: { id: PERFIL_GARCOM.auth_id } };
    const app = montar();
    await act(async () => {});
    await rede(false);
    await enfileirar(app, vendaNaFila);
    banco.cargoDoToken = "plataforma";
    guardarToken({ gastro_role: "plataforma" });
    await rede(true);
    expect(banco.rpcs.filter((n) => n === "registrar_venda_completa")).toEqual([]);
    expect(filaComo()).toEqual([["insert_venda", TENANT_DE_TESTE, null]]);
    expect(reportarFalha).not.toHaveBeenCalled();
    expect(app.current.vendasGuardadas).toEqual([]);
  });

  it("a aba do caixa com o token do garçom: a venda recusada diz quem precisa entrar, sem o Tentar de novo", async () => {
    // A venda já estava guardada pela recusa do banco quando outra aba entrou com o garçom.
    filaOffline.enfileirar({
      ...vendaNaFila, __tenant: TENANT_DE_TESTE,
      retida: { motivo: "venda_recusada", codigo: "23514", em: "2026-12-19T12:00:00.000Z" },
      guardadaPorMotivo: { venda_recusada: 1 },
    });
    banco.cargoDoToken = "garcom";
    guardarToken({ tenant_id: TENANT_DE_TESTE, gastro_role: "garcom" });
    const app = montar();
    await act(async () => {});
    await passadas(3);
    expect(app.current.currentUser).toMatchObject({ role: "caixa" });
    expect(screen.getByText(/Comanda 7, total R\$\s?12,00/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(screen.getByText(ENTRAR_PARA_TENTAR_DE_NOVO)).toBeInTheDocument();
  });
});
