// @vitest-environment jsdom
//
// Rodada 196 (C10 da varredura de 2026-12-17). A internet cai à noite e alguém
// aperta F5: o PDV voltava com as comandas de quando o sistema foi aberto.
// Sumiam as abertas depois, faltavam os itens lançados depois e as comandas já
// cobradas voltavam abertas, dando para cobrar duas vezes.
//
// Aqui o contexto é o de verdade, só o Supabase é dublê. O "F5" é desmontar o
// app e montar de novo com toda leitura falhando por rede, do jeito que o
// navegador faz: a sessão fica no sessionStorage, a cópia no localStorage e a
// fila no armazenamento dela (aqui, a mesma instância em memória).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";

const { mockSupabase, mockBootstrapTenant } = vi.hoisted(() => ({
  mockBootstrapTenant: vi.fn(),
  mockSupabase: {
    from: vi.fn(),
    rpc: vi.fn(),
    channel: vi.fn(() => {
      const ch = { on: vi.fn(() => ch), subscribe: vi.fn(() => ch) };
      return ch;
    }),
    removeChannel: vi.fn(),
    auth: {
      getSession: vi.fn(),
      signOut: vi.fn(() => Promise.resolve({ error: null })),
      signInWithPassword: vi.fn(() => Promise.resolve({ data: null, error: { message: "nao usado" } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}));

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
vi.mock("@/features/tenant/dados/tenant", async () => {
  const real = await vi.importActual("@/features/tenant/dados/tenant");
  return { ...real, buscarBootstrapTenant: mockBootstrapTenant };
});

import { AppProvider } from "./AppContext";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { saveSession } from "@/utils/session";
import { lerSnapshot, salvarSnapshot } from "@/lib/offline/snapshot";
import { filaOffline } from "@/lib/offline/filaApp";
import { ESPERA_COPIA_COMANDAS_MS } from "@/app/useCopiaOfflineDasComandas";

const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const TOKEN_T1 = `${b64url({ alg: "HS256" })}.${b64url({ sub: "AUTH1", app_metadata: { tenant_id: "t1" } })}.x`;
const SESSAO_AUTH = { data: { session: { access_token: TOKEN_T1, user: { id: "AUTH1", app_metadata: {} } } } };
const LINHA_USUARIO = { id: 7, name: "Caixa Teste", username: "caixa1", role: "gerente", auth_id: "AUTH1", permissions: null };
const TENANT = { id: "t1", nome: "Casa Teste", tema: {}, planoCodigo: "avancado", modulosDisponiveis: ["pdv"], addonsAtivos: [], assinatura: null };
const ERRO_REDE = { message: "TypeError: Failed to fetch" };
const PRODUTO = { id: 1, name: "Pastel", price: 10, active: true, category: "Salgados" };

const CAFE = { uid: "u-cafe", name: "Café", price: 6, qty: 1 };
const PAO = { uid: "u-pao", name: "Pão", price: 8, qty: 1 };
const C12 = { id: "c12", comanda: "12", items: [CAFE], total: 6, status: "aberta", created_at: "2026-12-17T19:00:00Z" };
const C15 = { id: "c15", comanda: "15", items: [], total: 0, status: "aberta", created_at: "2026-12-17T19:10:00Z" };

/** Dublê das tabelas: `resultados` responde às leituras, `padrao` ao resto. */
function comTabelas({ resultados = {}, singles = {}, padrao = { data: [], error: null } } = {}) {
  mockSupabase.from.mockImplementation((tabela) => {
    let ehSingle = false;
    const builder = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "gte", "lte", "not", "or", "in"]) {
      builder[m] = vi.fn(() => builder);
    }
    builder.single = vi.fn(() => { ehSingle = true; return builder; });
    builder.maybeSingle = builder.single;
    builder.then = (ok, falha) => Promise.resolve(
      ehSingle ? (singles[tabela] ?? { data: null, error: null }) : (resultados[tabela] ?? padrao),
    ).then(ok, falha);
    const api = {};
    for (const m of ["select", "insert", "update", "delete", "upsert"]) api[m] = vi.fn(() => builder);
    return api;
  });
}

/** O estabelecimento abre com a internet de pé e estas comandas (e este caixa) no banco. */
function abrindoComInternet(comandas, config = []) {
  comTabelas({
    singles: { users: { data: LINHA_USUARIO, error: null } },
    resultados: {
      products: { data: [PRODUTO], error: null },
      pending: { data: comandas, error: null },
      config: { data: config, error: null },
    },
  });
  mockSupabase.rpc.mockImplementation(() => Promise.resolve({ data: null, error: null }));
  mockBootstrapTenant.mockResolvedValue({ data: TENANT, error: null });
}

/** A internet cai: toda leitura e escrita volta com erro de rede. */
function aInternetCaiu() {
  comTabelas({
    padrao: { data: null, error: ERRO_REDE },
    singles: { users: { data: null, error: ERRO_REDE } },
  });
  mockSupabase.rpc.mockImplementation(() => Promise.resolve({ data: null, error: ERRO_REDE }));
  mockBootstrapTenant.mockResolvedValue({ data: null, error: ERRO_REDE });
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
}

async function montar() {
  const app = { current: null };
  const Sonda = () => {
    app.current = useContextoCompleto();
    return null;
  };
  let tela;
  await act(async () => {
    tela = render(<AppProvider><Sonda /></AppProvider>);
  });
  for (let i = 0; i < 3; i++) await act(async () => {});
  return { app, desmontar: () => tela.unmount() };
}

/** F5: o navegador avisa que a página vai sair, e ela volta do zero. */
async function recarregarAPagina(desmontar, { avisoDeSaida = true } = {}) {
  if (avisoDeSaida) act(() => { window.dispatchEvent(new Event("pagehide")); });
  desmontar();
  return montar();
}

const idsNaTela = (app) => app.current.pending.map((c) => c.id).sort();

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  saveSession(LINHA_USUARIO);
  mockSupabase.auth.getSession.mockResolvedValue(SESSAO_AUTH);
});

afterEach(() => {
  vi.useRealTimers();
  delete window.navigator.onLine;
});

describe("cópia offline das comandas ao recarregar sem internet (rodada 196, C10)", () => {
  it("comanda aberta depois da carga aparece depois de recarregar sem internet", async () => {
    abrindoComInternet([C12]);
    const { app, desmontar } = await montar();
    expect(idsNaTela(app)).toEqual(["c12"]);

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () => {
      await app.current.addPending({ id: "c20", comanda: "20", items: [PAO], total: 8, status: "aberta" });
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(ESPERA_COPIA_COMANDAS_MS); });
    vi.useRealTimers();

    aInternetCaiu();
    const depois = await recarregarAPagina(desmontar, { avisoDeSaida: false });

    expect(depois.app.current.abriuSemInternet).toBe(true);
    expect(idsNaTela(depois.app)).toEqual(["c12", "c20"]);
  });

  it("comanda cobrada não volta aberta depois de recarregar sem internet", async () => {
    abrindoComInternet([C12, C15]);
    const { app, desmontar } = await montar();
    await act(async () => { await app.current.removePending("c12"); });
    expect(idsNaTela(app)).toEqual(["c15"]);

    aInternetCaiu();
    const depois = await recarregarAPagina(desmontar);

    expect(depois.app.current.abriuSemInternet).toBe(true);
    expect(idsNaTela(depois.app)).toEqual(["c15"]);
  });

  it("item lançado sem internet aparece depois de recarregar, mesmo sem a cópia ter sido gravada", async () => {
    abrindoComInternet([C12]);
    const { app, desmontar } = await montar();

    aInternetCaiu();
    await act(async () => {
      await app.current.updatePending("c12", { items: [CAFE, PAO], total: 14 }, { baseItems: [CAFE] });
    });
    expect(filaOffline.listar().map((op) => op.tipo)).toEqual(["update_itens"]);

    // A aba fecha de supetão, sem aviso: a cópia ficou como na abertura, e é a
    // fila que conta o que este aparelho já fez.
    expect(lerSnapshot(window.localStorage, "t1").pending[0].items).toEqual([CAFE]);
    const depois = await recarregarAPagina(desmontar, { avisoDeSaida: false });

    const c12 = depois.app.current.pending.find((c) => c.id === "c12");
    expect(c12.items).toEqual([CAFE, PAO]);
    expect(c12.total).toBe(14);
    expect(filaOffline.tamanho()).toBe(1); // a fila segue esperando a internet
  });

  it("comanda aberta e cobrada sem internet: a aberta aparece e a cobrada some", async () => {
    abrindoComInternet([C12]);
    const { app, desmontar } = await montar();

    aInternetCaiu();
    await act(async () => {
      await app.current.addPending({ id: "c20", comanda: "20", items: [PAO], total: 8, status: "aberta" });
      await app.current.removePending("c12");
    });
    const depois = await recarregarAPagina(desmontar, { avisoDeSaida: false });

    expect(idsNaTela(depois.app)).toEqual(["c20"]);
  });

  it("nada de outro estabelecimento entra na tela nem na cópia", async () => {
    salvarSnapshot(window.localStorage, { products: [PRODUTO], pending: [C12], config: {} }, "t1");
    // Outro estabelecimento usou este navegador sem internet e deixou trabalho na fila.
    filaOffline.enfileirar({ tipo: "insert", payload: { id: "c-outro", comanda: "7", items: [PAO], total: 8 }, __tenant: "t2" });
    filaOffline.enfileirar({ tipo: "delete", id: "c12", __tenant: "t2" });
    filaOffline.enfileirar({ tipo: "update_itens", id: "c12", items: [], baseUids: [], total: 0, resto: {}, __tenant: "t2" });

    aInternetCaiu();
    const { app, desmontar } = await montar();

    expect(app.current.abriuSemInternet).toBe(true);
    expect(idsNaTela(app)).toEqual(["c12"]);
    expect(app.current.pending[0].items).toEqual([CAFE]);

    act(() => { window.dispatchEvent(new Event("pagehide")); });
    desmontar();
    const copia = lerSnapshot(window.localStorage, "t1");
    expect(copia.pending.map((c) => c.id)).toEqual(["c12"]);
    expect(copia.pending[0].items).toEqual([CAFE]);
    expect(filaOffline.tamanho()).toBe(3); // o trabalho do outro fica guardado para ele
  });
});

// Ajuste do C10 depois da revisão: a mesma causa valia para o caixa. A carga
// gravava caixa aberto, fundo e início da sessão daquela hora, e nada mais
// mexia neles na cópia. O PDV trava na tela "Caixa fechado" quando
// `caixaAberto` é falso (features/pdv/desktop/index.jsx), e é esse o valor que
// estes cenários conferem.
const CAIXA_FECHADO = [
  { key: "caixa_aberto", value: false },
  { key: "fundo_atual", value: 0 },
];
const SESSAO_DE_ONTEM = "2026-12-16T08:00:00.000Z";
const CAIXA_ABERTO_ONTEM = [
  { key: "caixa_aberto", value: true },
  { key: "fundo_atual", value: 80 },
  { key: "sessao_aberta_em", value: SESSAO_DE_ONTEM },
];

describe("cópia offline do caixa ao recarregar sem internet (rodada 196, ajuste do C10)", () => {
  it("caixa aberto depois da carga continua aberto depois de recarregar sem internet", async () => {
    abrindoComInternet([C12], CAIXA_FECHADO);
    const { app, desmontar } = await montar();
    expect(app.current.caixaAberto).toBe(false);

    // O operador abre o caixa com a internet de pé, como o botão Abrir caixa faz.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () => {
      const resultados = await Promise.all([
        app.current.setFundoAtual(150),
        app.current.setSessaoAbertaEm("2026-12-17T08:00:00.000Z"),
        app.current.setCaixaAberto(true),
      ]);
      expect(resultados.every((r) => !r?.error)).toBe(true);
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(ESPERA_COPIA_COMANDAS_MS); });
    vi.useRealTimers();

    aInternetCaiu();
    const depois = await recarregarAPagina(desmontar, { avisoDeSaida: false });

    expect(depois.app.current.abriuSemInternet).toBe(true);
    expect(depois.app.current.caixaAberto).toBe(true);
    expect(depois.app.current.fundoAtual).toBe(150);
    expect(depois.app.current.sessaoAbertaEm).toBe("2026-12-17T08:00:00.000Z");
    expect(idsNaTela(depois.app)).toEqual(["c12"]);
  });

  it("caixa fechado depois da carga não volta aberto com a sessão antiga", async () => {
    abrindoComInternet([], CAIXA_ABERTO_ONTEM);
    const { app, desmontar } = await montar();
    expect(app.current.caixaAberto).toBe(true);
    expect(app.current.sessaoAbertaEm).toBe(SESSAO_DE_ONTEM);

    await act(async () => { await app.current.setCaixaAberto(false); });

    aInternetCaiu();
    const depois = await recarregarAPagina(desmontar);

    expect(depois.app.current.abriuSemInternet).toBe(true);
    expect(depois.app.current.caixaAberto).toBe(false);
  });
});
