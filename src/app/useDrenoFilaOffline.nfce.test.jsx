// @vitest-environment jsdom
//
// C4 da varredura de 2026-12-17, ajuste da rodada 191: a cortesia (venda sem
// valor a pagar) não pede nota, e o `emitirDocumentoFiscal` devolve
// "sem_valor" sem chamar a função de emissão. O dreno só tirava da fila os
// desfechos autorizada, rejeitada, pendente e desligada, então a cortesia que
// já estava na fila (ou que um caixa com a página antiga pôs lá depois de
// receber o 422 da função nova) ficava para sempre: o indicador de pendências
// nunca zerava e a releitura das comandas ao voltar para o app parava.
//
// Aqui a fila, o dreno e o `emitirDocumentoFiscal` são os de verdade; só o
// Supabase e o `fetch` são falsos.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const filaTeste = vi.hoisted(() => ({ atual: null }));

// A fila de verdade, recriada a cada teste: o dublê só repassa as chamadas.
vi.mock("@/lib/offline/filaApp", () => ({
  filaOffline: new Proxy({}, { get: (_alvo, metodo) => (...args) => filaTeste.atual[metodo](...args) }),
}));
vi.mock("@/lib/offline/travaEntreAbas", () => ({ comTravaEntreAbas: (_n, tarefa) => tarefa().then(() => true) }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: { getSession: () => Promise.resolve({ data: { session: null } }) },
    from: () => ({ select: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }),
  },
}));
vi.mock("@/features/estoque/dados/saldos", () => ({}));
vi.mock("@/features/caixa/dados/vendas", () => ({}));
vi.mock("@/features/comandas/dados/comandas", () => ({}));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn(() => Promise.resolve()) }));
vi.mock("@/features/financeiro/dados/financeiro", () => ({}));
vi.mock("@/features/estoque/regras/estoque", () => ({ gerarAlertaBaixaFalhou: vi.fn(), iniciarLoteDeBaixas: vi.fn(), fecharLoteDeBaixas: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn() }));

import { criarFila } from "@/lib/offline/fila";
import { useDrenoFilaOffline } from "./useDrenoFilaOffline";
import { guardarTokenDeTeste, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";

const criarStorage = () => {
  const mapa = new Map();
  return {
    getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
    setItem: (k, v) => mapa.set(k, String(v)),
    removeItem: (k) => mapa.delete(k),
  };
};

const CORTESIA = {
  id: "v-cortesia",
  total: 0,
  comanda: "7",
  items: [{ name: "X-Salada", price: 30, qty: 1, id: "p1" }],
  valorAjuste: -30,
  pagamentos: [{ metodo: "dinheiro", valor: 0, recebido: 0, troco: 0 }],
};

const VENDA_PAGA = {
  id: "v-paga",
  total: 30,
  comanda: "8",
  items: [{ name: "X-Salada", price: 30, qty: 1, id: "p1" }],
  pagamentos: [{ metodo: "pix", valor: 30 }],
};

const props = () => ({
  cargaOffline: { definirPendencias: vi.fn() },
  currentUser: { username: "caixa" },
  loading: false,
  pendenciasOffline: 1,
  products: [],
  redeOnline: true,
  tenantIdRef: { current: TENANT_DE_TESTE },
});

let fetchSpy;

beforeEach(() => {
  filaTeste.atual = criarFila({ storage: criarStorage() });
  // A frente C9 (rodada 193) faz o dreno exigir o token da sessão guardado no
  // navegador. Guardar aqui mantém este teste válido antes e depois da junção.
  // Ajuste 2 da revisão da rodada 212: e o token tem de ser do estabelecimento
  // da sessão, então é o token de teste, com o estabelecimento dentro.
  window.localStorage.clear();
  guardarTokenDeTeste();
  fetchSpy = vi.fn(() => Promise.resolve({ ok: false, status: 502, json: () => Promise.resolve({}) }));
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => vi.unstubAllGlobals());

describe("useDrenoFilaOffline, nota de venda sem valor a pagar", () => {
  it("a cortesia que está na fila sai na primeira passada, sem chamar a função de emissão", async () => {
    filaTeste.atual.enfileirar({ tipo: "emitir_nfce", vendaId: CORTESIA.id, venda: CORTESIA, usuario: "caixa", __tenant: TENANT_DE_TESTE });
    const p = props();

    renderHook(() => useDrenoFilaOffline(p));
    await act(async () => {});

    expect(filaTeste.atual.tamanho()).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    // O indicador de pendências do aparelho zera.
    expect(p.cargaOffline.definirPendencias).toHaveBeenLastCalledWith(0);
  });

  it("a nota de uma venda paga que não saiu continua na fila", async () => {
    // Sessão vencida: o desfecho é "erro", e a nota insiste na próxima passada.
    filaTeste.atual.enfileirar({ tipo: "emitir_nfce", vendaId: VENDA_PAGA.id, venda: VENDA_PAGA, usuario: "caixa", __tenant: TENANT_DE_TESTE });
    const p = props();

    renderHook(() => useDrenoFilaOffline(p));
    await act(async () => {});

    expect(filaTeste.atual.tamanho()).toBe(1);
    expect(p.cargaOffline.definirPendencias).toHaveBeenLastCalledWith(1);
  });
});
