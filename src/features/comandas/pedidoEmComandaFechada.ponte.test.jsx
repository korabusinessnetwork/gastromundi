// @vitest-environment jsdom
//
// Rodada 348 (TD121), o caminho da Ponte: o garçom sem internet lança pelo Wi-Fi do caixa, e é o computador do caixa que
// grava na comanda. Se outro aparelho a tinha fechado, o computador lia o nulo do banco como gravado, confirmava, e a
// Ponte jogava o pedido fora. Nada mudou no código da Ponte: ela já segura o pedido que volta com erro.
import { it, expect, vi, beforeEach, afterEach } from "vitest";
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
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn() }));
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

it("o pedido do Wi-Fi do caixa numa comanda já fechada não some: a Ponte o segura, e ele abre a comanda no ciclo seguinte", async () => {
  fecharEmOutroAparelho("c5");
  ponte.pedidos = [{ id: "r1", pedido: { id: "palm-1", comanda: "5", garcom: "Gabi", total: 16, items: [{ uid: "p1", id: 1, name: "Cerveja", price: 16, qty: 1, palm_pedido_id: "palm-1" }] } }];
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
