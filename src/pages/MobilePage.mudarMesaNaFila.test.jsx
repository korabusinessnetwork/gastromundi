// @vitest-environment jsdom
//
// Rodada 347. O garçom muda a mesa com a internet fora: a mudança espera na fila do aparelho, no lugar dela entre os
// pedidos, leva só a mesa, e não apaga o que outro aparelho lançou. Na tela, no provedor e na fila de verdade; de mentira,
// só o banco, que grava os itens como a gravar_itens_comanda: soma o que o aparelho não conhecia.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const banco = vi.hoisted(() => ({ online: true, gravou: [], comandas: [] }));
const mockSupabase = vi.hoisted(() => {
  const SEM_REDE = { message: "TypeError: Failed to fetch" };
  const achar = (id) => banco.comandas.find((c) => c.id === id);
  const responder = (fn) => {
    const b = {};
    for (const m of ["select", "eq", "neq", "is", "order", "limit", "in", "gt", "gte", "lt", "lte", "not", "or", "range", "contains"]) b[m] = (...a) => { if (m === "eq" && a[0] === "id") b.id = a[1]; return b; };
    b.single = b.maybeSingle = () => { b.um = true; return b; };
    b.then = (ok, falha) => Promise.resolve().then(() => (banco.online ? fn(b) : { data: null, error: SEM_REDE })).then(ok, falha);
    return b;
  };
  const lista = (tabela) => ({ pending: banco.comandas, users: [banco.perfil], config: [{ key: "caixa_aberto", value: true }, { key: "sessao_aberta_em", value: "2026-12-30T12:00:00.000Z" }] }[tabela] ?? []);
  const mudar = (tabela) => (campos) => responder(({ id }) => {
    if (tabela === "pending" && !("editando_por" in campos)) {
      banco.gravou.push(["mesa", id, Object.keys(campos).sort()]);
      Object.assign(achar(id) ?? {}, structuredClone(campos));
    }
    return { data: [], error: null };
  });
  return {
    from: (tabela) => ({
      select: () => responder(({ um }) => ({ data: structuredClone(um ? lista(tabela)[0] ?? null : lista(tabela)), error: null })),
      insert: () => responder(() => ({ data: null, error: null })), upsert: () => responder(() => ({ data: null, error: null })),
      update: mudar(tabela), delete: () => responder(() => ({ data: [], error: null })),
    }),
    rpc: (nome, args) => responder(() => {
      if (nome === "gravar_itens_comanda") {
        const comanda = achar(args.p_id);
        banco.gravou.push(["itens", args.p_id, args.p_items.map((i) => i.uid)]);
        const conhecidos = [...args.p_base_uids, ...args.p_items.map((i) => i.uid)];
        comanda.items = structuredClone([...args.p_items, ...comanda.items.filter((i) => !conhecidos.includes(i.uid))]);
        comanda.total = comanda.items.reduce((s, i) => s + i.price * i.qty, 0);
        return { data: { items: structuredClone(comanda.items), total: comanda.total, houve_mescla: false }, error: null };
      }
      return { data: { assinatura_atual_ativa: true, sincronizar_status_assinatura: "ativo" }[nome] ?? null, error: null };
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
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn(), resumoErro: () => "" }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })), moduloHabilitado: () => true, addonHabilitado: () => false,
}));

import { AppProvider } from "@/context/AppContext";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, TOKEN_DE_TESTE } from "@/test/sessaoDeTeste";
import { useContextoCompleto } from "@/test/contextoCompleto";
import MobilePage from "./MobilePage";

const GARCOM = { id: 3, name: "Gabi", username: "gabi", role: "garcom", auth_id: "auth-gabi", active: true, permissions: null };
const CHOPE = { uid: "u1", id: 1, name: "Chope", price: 13, qty: 2 };
const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1 };
const PUDIM = { uid: "u3", id: 3, name: "Pudim", price: 15, qty: 1 };
const DE_OUTRO = { uid: "u9", id: 9, name: "Café", price: 8, qty: 1 };

let app, onLineOriginal;
const respirar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => {}); };
/** O aparelho perde ou recupera a rede, e o navegador avisa. */
async function rede(ligada) {
  banco.online = ligada;
  await act(async () => { window.dispatchEvent(new Event(ligada ? "online" : "offline")); });
  await respirar();
}
/** Só o link do provedor cai: o navegador continua dizendo que há internet. */
const link = async (ligado) => { banco.online = ligado; await respirar(2); };
const naTela = () => app.current.pending.find((c) => c.id === "c12");
const noBanco = () => banco.comandas.find((c) => c.id === "c12");
const lancar = async (item) => {
  const base = naTela().items;
  await act(async () => { await app.current.updatePending("c12", { items: [...base, item], total: 0 }, { baseItems: base }); });
};
const clicar = async (nome, dentro = screen) => { await act(async () => { fireEvent.click(dentro.getByRole("button", { name: nome })); }); await respirar(2); };
async function mudarPara(mesa) {
  await clicar(/Mudar mesa/);
  const janela = within(screen.getByRole("dialog", { name: "Mudar mesa" }));
  fireEvent.change(janela.getByLabelText(/Número ou nome da mesa/), { target: { value: mesa } });
  await clicar("Salvar", janela);
}

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  Object.assign(banco, {
    online: true, gravou: [], perfil: GARCOM, sessao: { access_token: TOKEN_DE_TESTE, user: { id: GARCOM.auth_id } },
    comandas: [{ id: "c12", comanda: "12", mesa: "5", apelido: "João", status: "open", items: [CHOPE], total: 26, garcom: "Gabi", created_at: "2026-12-30T12:00:00.000Z" }],
  });
  guardarTokenDeTeste();
  onLineOriginal = Object.getOwnPropertyDescriptor(window.navigator, "onLine");
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => banco.online });
  app = { current: null };
  function Sonda() { app.current = useContextoCompleto(); return null; }
  render(<AppProvider><Sonda /><MemoryRouter><MobilePage /></MemoryRouter></AppProvider>);
  await respirar();
  fireEvent.click(await screen.findByRole("tab", { name: /Comandas/ }));
  fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: "12" } });
  await clicar(/^Comanda 12/);
});
afterEach(() => {
  if (onLineOriginal) Object.defineProperty(window.navigator, "onLine", onLineOriginal);
  else delete window.navigator.onLine;
});

describe("mudar a mesa com a internet fora", () => {
  it("espera na ordem, entre o pedido de antes e o de depois, e nada do que outro aparelho lançou se perde", async () => {
    await rede(false);
    await lancar(BATATA);
    await mudarPara("8");
    // A tela mostra a mesa nova na hora, e diz que os outros ainda não veem.
    expect(screen.getByRole("button", { name: /Mudar mesa/ })).toHaveTextContent("Mesa 8 · João");
    expect(screen.getByText(/Sem internet, os outros aparelhos só veem quando ela voltar\./)).toBeInTheDocument();
    await lancar(PUDIM);
    expect(filaOffline.listar().map((op) => op.tipo)).toEqual(["update_itens", "update", "update_itens"]);
    expect(banco.gravou).toEqual([]);

    // Enquanto isso, outro aparelho lançou um café na mesma comanda.
    noBanco().items.push(DE_OUTRO);
    // Com a folha aberta, ela também manda a fila (usePedidoPorSubir), e aqui não há a trava do navegador entre os dois.
    await clicar("Fechar");
    await rede(true);
    expect(filaOffline.listar()).toEqual([]);
    expect(banco.gravou).toEqual([
      ["itens", "c12", ["u1", "u2"]],
      ["mesa", "c12", ["mesa", "updated_at"]],
      ["itens", "c12", ["u1", "u2", "u3"]],
    ]);
    expect(noBanco().mesa).toBe("8");
    expect(noBanco().apelido).toBe("João");
    expect(noBanco().items.map((i) => i.name).sort()).toEqual(["Batata", "Café", "Chope", "Pudim"]);
  });

  it("com internet, vai só a mesa, e o que outro aparelho lançou fica", async () => {
    noBanco().items.push(DE_OUTRO);
    await mudarPara("8");
    expect(banco.gravou).toEqual([["mesa", "c12", ["mesa", "updated_at"]]]);
    expect(noBanco().items.map((i) => i.name)).toEqual(["Chope", "Café"]);
    expect(filaOffline.listar()).toEqual([]);
  });

  it("duas pessoas na mesma comanda: vale a última que chega ao banco", async () => {
    await rede(false);
    await mudarPara("8");
    noBanco().mesa = "9";
    await rede(true);
    expect(noBanco().mesa).toBe("8");
  });

  // O link cai e volta sem o navegador avisar, e a fila só sobe de minuto em minuto.
  it("mudou sem internet, ela voltou, e mudou de novo antes de a fila subir: a mesa velha não volta", async () => {
    await link(false);
    await mudarPara("7");
    expect(filaOffline.listar().map((op) => op.changes?.mesa)).toEqual(["7"]);
    await link(true);
    await mudarPara("8");
    expect(noBanco().mesa).toBe("8");
    await rede(true);
    await rede(false);
    await rede(true);
    expect(filaOffline.listar()).toEqual([]);
    expect(noBanco().mesa).toBe("8");
    expect(naTela().mesa).toBe("8");
  });
});
