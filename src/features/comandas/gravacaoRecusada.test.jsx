// @vitest-environment jsdom
//
// Rodada 348, terceiro ajuste da revisão (TD123). A gravação que o banco recusa voltava com a comanda INTEIRA de antes, e apagava
// da tela o que tinha chegado de outro aparelho enquanto ela esperava: a mesa nova, ou o que o celular lançou. Agora só volta
// ao que era o que esta gravação pôs, e ainda está na tela.
//
// No provedor e na fila de verdade, com o banco falso.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, cleanup } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => ({ supabase: (await import("@/test/bancoDasComandas")).supabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/observabilidade", async (original) => ({ ...(await original()), reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn() }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })), moduloHabilitado: () => true, addonHabilitado: () => false,
}));

import { AppProvider } from "@/context/AppContext";
import { marcasDaTransferencia } from "@/features/comandas/regras/transferenciaNaFila";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { aberta, banco, fecharEmOutroAparelho, reiniciarBanco } from "@/test/bancoDasComandas";

const CAIXA = { id: 2, name: "Carla", username: "carla", role: "caixa", auth_id: "auth-carla", permissions: null };
const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1 };
const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 9, qty: 1 };
/** O que o celular lança: vale o mesmo que a Cerveja, e a conta fica com o mesmo total. */
const SUCO = { uid: "s1", id: 9, name: "Suco", price: 9, qty: 1 };
const RECUSADO = { code: "23514", message: "recusado" };

let app;
const respirar = async (n = 14) => { for (let i = 0; i < n; i++) await act(async () => {}); };
const naTela = () => {
  const { mesa, apelido, items, total } = app.current.pending.find((c) => c.id === "c5");
  return { mesa, apelido, items: items.map((i) => `${i.name}×${i.qty}`).join(" | "), total };
};
/** Outro aparelho mexe na comanda, e o tempo real traz a linha inteira dela. */
const outroAparelho = async (mudanca) => {
  Object.assign(aberta("c5"), mudanca);
  await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c5")) }); });
};
/** A gravação espera o banco, `noMeio` acontece, e o banco recusa. */
const gravarERecusar = async (funcao, mudanca, opcoes, noMeio = async () => {}) => {
  let responder;
  banco.antes[funcao] = () => new Promise((r) => { responder = r; });
  banco.falhas[funcao] = RECUSADO;
  let fim;
  await act(async () => { fim = app.current.updatePending("c5", mudanca, opcoes); });
  await respirar();
  const durante = naTela();
  await noMeio();
  let resposta;
  await act(async () => { responder(); resposta = await fim; });
  expect(resposta.error.code).toBe("23514");
  return durante;
};
const lancarCerveja = (noMeio) => gravarERecusar("gravar_itens_comanda", { items: [BATATA, CERVEJA], total: 29 }, { baseItems: [BATATA] }, noMeio);
const mudarAMesa = (noMeio) => gravarERecusar("update", { mesa: "8", apelido: "Leo" }, undefined, noMeio);

beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  const token = tokenDe({ tenantId: TENANT_DE_TESTE, cargo: CAIXA.role, authId: CAIXA.auth_id });
  const comanda = (id, numero, mais) => ({ id, comanda: numero, status: "open", items: [], total: 0, created_at: "2026-12-30T17:00:00.000Z", ...mais });
  reiniciarBanco({
    perfil: CAIXA, sessao: { access_token: token, user: { id: CAIXA.auth_id } },
    comandas: [comanda("c5", "5", { mesa: "3", apelido: "Bia", items: [{ ...BATATA }], total: 20 }), comanda("c6", "6", { mesa: "2" })],
  });
  guardarTokenDeTeste(token);
  app = { current: null };
  function Sonda() { app.current = useContextoCompleto(); return null; }
  render(<AppProvider><Sonda /></AppProvider>);
  await respirar();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("a gravação que o banco recusa", () => {
  it("sem ninguém mexer no meio, a comanda volta a ser a de antes", async () => {
    expect(await lancarCerveja()).toEqual({ mesa: "3", apelido: "Bia", items: "Batata×1 | Cerveja×1", total: 29 });
    expect(naTela()).toEqual({ mesa: "3", apelido: "Bia", items: "Batata×1", total: 20 });
    expect(await mudarAMesa()).toMatchObject({ mesa: "8", apelido: "Leo" });
    expect(naTela()).toEqual({ mesa: "3", apelido: "Bia", items: "Batata×1", total: 20 });
  });

  it("de itens: a mesa que outro aparelho mudou no meio continua", async () => {
    await lancarCerveja(() => outroAparelho({ mesa: "9" }));
    expect(naTela()).toEqual({ mesa: "9", apelido: "Bia", items: "Batata×1", total: 20 });
  });

  it("de itens: o que o celular lançou no meio continua, com o total dele, e o daqui sai", async () => {
    await lancarCerveja(() => outroAparelho({ items: [BATATA, SUCO], total: 29 }));
    expect(naTela()).toEqual({ mesa: "3", apelido: "Bia", items: "Batata×1 | Suco×1", total: 29 });
  });

  it("de mesa: o que o celular lançou no meio continua", async () => {
    await mudarAMesa(() => outroAparelho({ items: [BATATA, SUCO], total: 29 }));
    expect(naTela()).toEqual({ mesa: "3", apelido: "Bia", items: "Batata×1 | Suco×1", total: 29 });
  });

  it("de mesa: o que esta pessoa lançou por cima também, e só a mesa volta", async () => {
    await mudarAMesa(async () => {
      await act(async () => { await app.current.updatePending("c5", { items: [BATATA, SUCO], total: 29 }, { baseItems: [BATATA] }); });
    });
    expect(naTela()).toEqual({ mesa: "3", apelido: "Bia", items: "Batata×1 | Suco×1", total: 29 });
  });

  it("de itens, com uma transferência desfeita no caminho: o que voltou para a comanda não some com ela", async () => {
    banco.online = false;
    const marcas = marcasDaTransferencia({ chave: "t1", de: aberta("c5"), para: aberta("c6"), itens: [{ linha: BATATA, qty: 1, naDestino: "foi" }] });
    await act(async () => {
      await app.current.updatePending("c6", { items: [{ ...BATATA, uid: "foi" }], total: 20 }, { baseItems: [], jaLancados: true, transferencia: marcas.destino });
      await app.current.updatePending("c5", { items: [], total: 0 }, { baseItems: [BATATA], naFila: true, transferencia: marcas.origem });
    });
    fecharEmOutroAparelho("c6");
    banco.online = true;
    // A primeira gravação que chega ao banco é a da 6, que já fechou; a da 5 é a que ele recusa.
    let vez = 0;
    banco.respostas.gravar_itens_comanda = () => { vez += 1; return vez === 1 ? undefined : { data: null, error: RECUSADO }; };
    await act(async () => { await app.current.updatePending("c5", { items: [CERVEJA], total: 9 }, { baseItems: [] }); });
    await respirar();
    expect(naTela()).toEqual({ mesa: "3", apelido: "Bia", items: "Batata×1", total: 20 });
  });
});
