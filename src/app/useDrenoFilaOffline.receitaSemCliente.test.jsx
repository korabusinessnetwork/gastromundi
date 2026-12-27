// @vitest-environment jsdom
//
// Ajuste 1 da revisão da rodada 313: o banco recusa (GMK03, 20270426) a receita
// que aponta para um cliente excluído. A receita de Pix, dinheiro ou cartão de
// uma venda que já entrou, guardada na fila sem internet, voltava recusada se o
// cliente fosse excluído nesse meio tempo, e era descartada: o dinheiro foi
// recebido e o Financeiro perdia o lançamento sem ninguém saber. A receita não
// precisa do cliente, então o reenvio grava de novo, com o mesmo id, sem ele. O
// fiado continua como antes: recusado, sai da fila e vai ao diagnóstico.
//
// Aqui a fila e o dreno são os de verdade; o banco é o dublê de criarLancamento.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const filaTeste = vi.hoisted(() => ({ atual: null }));
const criarLancamentoMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/offline/filaApp", () => ({
  filaOffline: new Proxy({}, { get: (_alvo, metodo) => (...args) => filaTeste.atual[metodo](...args) }),
}));
vi.mock("@/lib/offline/travaEntreAbas", () => ({ comTravaEntreAbas: (_n, tarefa) => tarefa().then(() => true) }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: { getSession: () => Promise.resolve({ data: { session: null } }) },
    from: () => ({ select: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }),
    rpc: () => Promise.resolve({ data: true, error: null }),
  },
}));
vi.mock("@/features/estoque/dados/saldos", () => ({}));
vi.mock("@/features/caixa/dados/vendas", () => ({}));
vi.mock("@/features/comandas/dados/comandas", () => ({}));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn(() => Promise.resolve()) }));
vi.mock("@/features/financeiro/dados/financeiro", () => ({ criarLancamento: (...args) => criarLancamentoMock(...args) }));
vi.mock("@/features/estoque/regras/estoque", () => ({ gerarAlertaBaixaFalhou: vi.fn(), iniciarLoteDeBaixas: vi.fn(), fecharLoteDeBaixas: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn() }));

import { criarFila } from "@/lib/offline/fila";
import { reportarFalha } from "@/lib/observabilidade";
import { CLIENTE_EXCLUIDO } from "@/features/clientes/regras/clienteComFiado";
import { useDrenoFilaOffline } from "./useDrenoFilaOffline";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";

const criarStorage = () => {
  const mapa = new Map();
  return {
    getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
    setItem: (k, v) => mapa.set(k, String(v)),
    removeItem: (k) => mapa.delete(k),
  };
};

const RECUSA = { code: "GMK03", message: CLIENTE_EXCLUIDO };
const receita = (extra = {}) => ({
  tipo: "insert_lancamento",
  usuario: "carla",
  __tenant: TENANT_DE_TESTE,
  dados: {
    id: "receita-9", tipo: "receita", categoria: "vendas", descricao: "Venda, comanda 9", valor: 30,
    competencia: "2026-12-26", status: "recebido", origem: "venda", venda_id: "venda-9", cliente_id: "cli-9", ...extra,
  },
});

const props = () => ({
  cargaOffline: { definirPendencias: vi.fn(), definirMensalidadeBloqueada: vi.fn() },
  currentUser: { username: "carla", role: "caixa" },
  loading: false,
  pendenciasOffline: 1,
  products: [],
  redeOnline: true,
  tenantIdRef: { current: TENANT_DE_TESTE },
});

beforeEach(() => {
  vi.clearAllMocks();
  criarLancamentoMock.mockReset();
  criarLancamentoMock.mockImplementation(() => Promise.resolve({ data: null, error: null }));
  filaTeste.atual = criarFila({ storage: criarStorage() });
  window.localStorage.clear();
  guardarTokenDeTeste();
});

describe("useDrenoFilaOffline, receita de cliente excluído", () => {
  it("a receita de Pix recusada pelo cliente excluído é gravada de novo sem ele, com o mesmo id, e sai da fila", async () => {
    criarLancamentoMock.mockResolvedValueOnce({ data: null, error: RECUSA });
    filaTeste.atual.enfileirar(receita());

    renderHook(() => useDrenoFilaOffline(props()));
    await act(async () => {});

    expect(criarLancamentoMock).toHaveBeenCalledTimes(2);
    const [primeira, segunda] = criarLancamentoMock.mock.calls;
    expect(primeira[0]).toMatchObject({ id: "receita-9", cliente_id: "cli-9" });
    expect(segunda[0]).toEqual({ ...primeira[0], cliente_id: null });
    expect(segunda[1]).toBe("carla");
    expect(filaTeste.atual.tamanho()).toBe(0);
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  // Ajuste da revisão: a segunda gravação saía sem conferir a sessão de novo. Se
  // outro estabelecimento entrou nesta aba enquanto a primeira esperava o banco,
  // a receita iria com o login dele. Agora a passada para ali, sem gravar e sem
  // descartar: a receita fica na fila para o próximo login do estabelecimento dela.
  it("se a sessão mudou durante a primeira gravação, a segunda não sai e a receita fica na fila", async () => {
    criarLancamentoMock.mockImplementationOnce(async () => {
      guardarTokenDeTeste(tokenDe({ tenantId: "66666666-6666-6666-6666-666666666666", cargo: "caixa" }));
      return { data: null, error: RECUSA };
    });
    filaTeste.atual.enfileirar(receita());

    renderHook(() => useDrenoFilaOffline(props()));
    await act(async () => {});

    expect(criarLancamentoMock).toHaveBeenCalledTimes(1);
    expect(filaTeste.atual.tamanho()).toBe(1);
    expect(filaTeste.atual.listar()[0].dados).toMatchObject({ id: "receita-9", cliente_id: "cli-9" });
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("o fiado recusado pelo cliente excluído não é gravado sem ele: sai da fila e vai ao diagnóstico, como antes", async () => {
    criarLancamentoMock.mockResolvedValueOnce({ data: null, error: RECUSA });
    filaTeste.atual.enfileirar(receita({ status: "previsto", vencimento: "2027-01-25", descricao: "Fiado, comanda 9" }));

    renderHook(() => useDrenoFilaOffline(props()));
    await act(async () => {});

    expect(criarLancamentoMock).toHaveBeenCalledTimes(1);
    expect(filaTeste.atual.tamanho()).toBe(0);
    expect(reportarFalha).toHaveBeenCalledTimes(1);
  });
});
