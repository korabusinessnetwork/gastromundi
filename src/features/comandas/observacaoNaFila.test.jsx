// @vitest-environment jsdom
//
// Rodada 343. O garçom escreve "sem gelo, alergia a limão" no celular, e a internet cai antes de o pedido sair. No
// provedor e na fila de verdade: a observação espera no aparelho com o item dela e sobe com ele, na comanda que já
// existia e na que nasceu sem internet.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";

const banco = vi.hoisted(() => ({ online: true, gravou: [] }));
const mockSupabase = vi.hoisted(() => {
  const SEM_REDE = { message: "TypeError: Failed to fetch" };
  const responder = (fn) => {
    const b = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "in", "single", "maybeSingle", "gte", "lte", "not", "or", "range"]) b[m] = () => b;
    b.then = (ok, falha) => Promise.resolve().then(() => (banco.online ? fn() : { data: null, error: SEM_REDE })).then(ok, falha);
    return b;
  };
  const nada = () => ({ data: [], error: null });
  const guardar = (tabela) => (linha) => responder(() => {
    if (tabela === "pending") banco.gravou.push({ id: linha.id, items: linha.items });
    return { data: null, error: null };
  });
  return {
    from: (tabela) => ({
      select: () => {
        const b = responder(nada);
        if (tabela === "users") b.single = () => Promise.resolve({ data: banco.perfil, error: null });
        return b;
      },
      insert: guardar(tabela), upsert: guardar(tabela), update: () => responder(nada), delete: () => responder(nada),
    }),
    rpc: (nome, args) => responder(() => {
      if (nome === "gravar_itens_comanda") banco.gravou.push({ id: args.p_id, items: args.p_items });
      return { data: nome === "assinatura_atual_ativa" ? true : null, error: null };
    }),
    channel: () => { const ch = { on: () => ch, subscribe: () => ch }; return ch; },
    removeChannel: () => {},
    auth: {
      getSession: () => Promise.resolve({ data: { session: banco.sessao } }),
      signOut: () => Promise.resolve({ error: null }),
      signInWithPassword: () => Promise.resolve({ data: {}, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  };
});
vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn() }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })), moduloHabilitado: () => true, addonHabilitado: () => false,
}));

import { AppProvider } from "@/context/AppContext";
import { comObservacao } from "@/features/comandas/regras/observacaoDoItem";
import { semMarcasDaTela } from "@/features/comandas/regras/pedidoConferido";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, PERFIL_DE_TESTE, TOKEN_DE_TESTE } from "@/test/sessaoDeTeste";
import { useContextoCompleto } from "@/test/contextoCompleto";

const JA_ESTAVA = { uid: "u1", id: 1, name: "Chope", price: 13, qty: 2 };
const NO_CARRINHO = { id: 1, name: "Chope", price: 13, qty: 1, _key: "k" };
const COM_ALERGIA = { ...semMarcasDaTela(comObservacao(NO_CARRINHO, "sem gelo, alergia a limão")), uid: "u2" };

let app;
let onLineOriginal;
const respirar = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => {}); };
async function rede(ligada) {
  banco.online = ligada;
  await act(async () => { window.dispatchEvent(new Event(ligada ? "online" : "offline")); });
  await respirar();
}

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  Object.assign(banco, { online: true, gravou: [], perfil: PERFIL_DE_TESTE, sessao: { access_token: TOKEN_DE_TESTE, user: { id: PERFIL_DE_TESTE.auth_id } } });
  guardarTokenDeTeste();
  onLineOriginal = Object.getOwnPropertyDescriptor(window.navigator, "onLine");
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => banco.online });
  app = { current: null };
  function Sonda() { app.current = useContextoCompleto(); return null; }
  render(<AppProvider><Sonda /></AppProvider>);
  await respirar();
  await rede(false);
});
afterEach(() => {
  if (onLineOriginal) Object.defineProperty(window.navigator, "onLine", onLineOriginal);
  else delete window.navigator.onLine;
});

describe("a observação escrita no celular, sem internet", () => {
  it("espera na fila com o item dela, e sobe com ele para a comanda que já existia", async () => {
    await act(async () => { await app.current.updatePending("c7", { items: [JA_ESTAVA, COM_ALERGIA], total: 39 }, { baseItems: [JA_ESTAVA] }); });
    expect(banco.gravou).toEqual([]);
    expect(JSON.stringify(filaOffline.listar())).toContain("sem gelo, alergia a limão");
    await rede(true);
    expect(filaOffline.listar()).toEqual([]);
    expect(banco.gravou.at(-1)).toMatchObject({ id: "c7", items: [{ uid: "u1", qty: 2 }, { uid: "u2", qty: 1, obs: ["sem gelo, alergia a limão"] }] });
    expect(banco.gravou.at(-1).items[0]).not.toHaveProperty("obs");
  });

  it("e para a comanda que nasceu sem internet", async () => {
    await act(async () => {
      await app.current.addPending({ id: "c20", comanda: "20", status: "open", items: [], total: 0 });
      await app.current.updatePending("c20", { items: [COM_ALERGIA], total: 13 }, { baseItems: [] });
    });
    await rede(true);
    expect(filaOffline.listar()).toEqual([]);
    expect(banco.gravou.at(-1)).toMatchObject({ id: "c20", items: [{ uid: "u2", obs: ["sem gelo, alergia a limão"] }] });
  });
});
