// @vitest-environment jsdom
//
// Rodada 348 (TD121), o caminho da Ponte: o garçom sem internet lança pelo Wi-Fi do caixa, e é o computador do caixa que
// grava na comanda. Se outro aparelho a tinha fechado, o computador lia o nulo do banco como gravado, confirmava, e a
// Ponte jogava o pedido fora. Nada mudou no código da Ponte: ela já segura o pedido que volta com erro.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, cleanup } from "@testing-library/react";

const ponte = vi.hoisted(() => ({ pedidos: [], confirmacoes: [] }));
vi.mock("@/lib/supabase", async () => ({ supabase: (await import("@/test/bancoDasComandas")).supabase }));
vi.mock("@/features/ponte/dados/ponte", () => ({
  pingPonte: async () => ({ data: { ok: true }, error: null }),
  buscarInfoPonte: async () => ({ data: { estabelecimento: null }, error: null }),
  vincularPonte: async () => ({ data: { ok: true }, error: null }),
  montarEnderecoPalm: () => null,
  enviarSnapshotPonte: async () => ({ data: { ok: true }, error: null }),
  buscarFilaImpressaoPonte: async () => ({ data: { trabalhos: [] }, error: null }),
  buscarPedidosPonte: async () => ({ data: { pedidos: [...ponte.pedidos] }, error: null }),
  confirmarPedidosPonte: async (ids) => {
    ponte.confirmacoes.push(...ids);
    ponte.pedidos = ponte.pedidos.filter((r) => !ids.includes(r.id));
    return { data: { ok: true }, error: null };
  },
}));
vi.mock("@/features/cardapio/dados/gruposEscolha", () => ({ carregarTodosGrupos: () => Promise.resolve({ porProduto: {}, porCombo: {}, error: null }) }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/lib/observabilidade", async (original) => ({ ...(await original()), reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn() }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })), moduloHabilitado: () => true, addonHabilitado: () => false,
}));
const { imprimirLancamento } = vi.hoisted(() => ({ imprimirLancamento: vi.fn() }));
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento }));

import { AppProvider } from "@/context/AppContext";
import { memoriaDaPonte } from "@/features/ponte/regras/memoriaDaPonte";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { banco, fecharEmOutroAparelho, reiniciarBanco } from "@/test/bancoDasComandas";

const CICLO = 5000;
const CAIXA = { id: 2, name: "Carla", username: "carla", role: "caixa", auth_id: "auth-carla", permissions: null };
const respirar = async (n = 12) => { for (let i = 0; i < n; i++) await act(async () => {}); };
const passar = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await respirar(); };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  imprimirLancamento.mockReset().mockResolvedValue({ error: null });
  Object.assign(ponte, { pedidos: [], confirmacoes: [] });
  memoriaDaPonte.dono = null;
  memoriaDaPonte.processados.clear();
  const token = tokenDe({ tenantId: TENANT_DE_TESTE, cargo: "caixa", authId: CAIXA.auth_id });
  guardarTokenDeTeste(token);
  reiniciarBanco({
    perfil: CAIXA, sessao: { access_token: token, user: { id: CAIXA.auth_id } },
    comandas: [{ id: "c5", comanda: "5", status: "open", items: [{ uid: "u1", id: 2, name: "Batata", price: 20, qty: 1 }], total: 20 }],
    tabelas: { config: [{ key: "ponte_local_ativa", value: true }, { key: "caixa_aberto", value: true }] },
  });
  await act(async () => { render(<AppProvider><i /></AppProvider>); });
  await respirar();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const CERVEJA_DO_PALM = { uid: "p1", id: 1, name: "Cerveja", price: 16, qty: 1, palm_pedido_id: "palm-1" };
const noBanco = () => banco.comandas.map((c) => [c.comanda, c.mesa ?? null, c.items.map((i) => i.name)]);

it("o pedido do Wi-Fi do caixa numa comanda já fechada não some: a Ponte o segura, e ele abre a comanda no ciclo seguinte", async () => {
  fecharEmOutroAparelho("c5");
  ponte.pedidos = [{ id: "r1", pedido: { id: "palm-1", comanda: "5", garcom: "Gabi", total: 16, items: [CERVEJA_DO_PALM] } }];
  await passar(CICLO);
  // A gravação voltou com o erro: nada foi confirmado, nem impresso.
  expect(ponte.confirmacoes).toEqual([]);
  expect(imprimirLancamento).not.toHaveBeenCalled();

  await passar(CICLO);
  expect(banco.comandas.map((c) => [c.comanda, c.items.map((i) => i.name)])).toEqual([["5", ["Cerveja"]]]);
  expect(ponte.confirmacoes).toEqual(["r1"]);
  expect(imprimirLancamento).toHaveBeenCalledTimes(1);

  await passar(CICLO * 3);
  expect(banco.comandas).toHaveLength(1);
  expect(imprimirLancamento).toHaveBeenCalledTimes(1);
});

// Ajuste 2 da revisão: aqui ninguém lê de quem é a comanda. O pedido da mesa 3 não pode cair calado na conta da Ana.
describe("e o número já é de outro cliente", () => {
  const daAna = { id: "c5b", comanda: "5", mesa: "8", apelido: "Ana", status: "open", created_at: "2026-12-30T18:05:00.000Z", items: [{ uid: "s1", id: 9, name: "Suco", price: 9, qty: 2 }], total: 18 };
  beforeEach(() => {
    fecharEmOutroAparelho("c5");
    banco.comandas.push(structuredClone(daAna));
    ponte.pedidos = [{ id: "r1", pedido: { id: "palm-1", comanda: "5", mesa: "3", garcom: "Gabi", total: 16, items: [CERVEJA_DO_PALM] } }];
  });

  it("sem este computador saber: o pedido abre a comanda dele, com a mesa dele, uma vez só", async () => {
    await passar(CICLO);
    expect(ponte.confirmacoes).toEqual([]);
    expect(noBanco()).toEqual([["5", "8", ["Suco"]]]);
    // O erro diz de quem é a comanda, e o serviço de erros lê o console (ajuste 3 da revisão).
    expect(console.error).not.toHaveBeenCalled();

    await passar(CICLO * 3);
    expect(noBanco()).toEqual([["5", "8", ["Suco"]], ["5", "3", ["Cerveja"]]]);
    expect(ponte.confirmacoes).toEqual(["r1"]);
    expect(imprimirLancamento).toHaveBeenCalledTimes(1);
    expect(imprimirLancamento.mock.calls[0][0]).toMatchObject({ comanda: "5", mesa: "3" });
  });

  // A regra da Ponte, que esta rodada não muda: ela junta pelo número com a comanda que o computador conhece.
  it("com o tempo real avisando antes, ela junta pelo número, como sempre (resíduo 15)", async () => {
    await act(async () => {
      banco.ouvintes.pending({ eventType: "DELETE", old: { id: "c5" } });
      banco.ouvintes.pending({ eventType: "INSERT", new: structuredClone(daAna) });
    });
    await passar(CICLO);
    expect(noBanco()).toEqual([["5", "8", ["Suco", "Cerveja"]]]);
  });
});
