// @vitest-environment jsdom
//
// Rodada 0.4 da revisão (D-07): com o roteador ligado e o link do provedor
// caído, o navegador continua "online". Quando o link voltava, a fila ficava
// parada até alguém recarregar a página, porque o reenvio só reagia à volta
// do `navigator.onLine`.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const fila = vi.hoisted(() => ({ tamanho: 2 }));
const drenarFila = vi.hoisted(() => vi.fn(() => Promise.resolve({ enviadas: 0, falhas: [], guardadas: [], esperando: [], esperandoMensalidade: false, restantes: 0 })));

vi.mock("@/lib/offline/filaApp", () => ({ filaOffline: { tamanho: () => fila.tamanho, listar: () => [] } }));
vi.mock("@/lib/offline/fila", () => ({ drenarFila }));
vi.mock("@/lib/offline/travaEntreAbas", () => ({ comTravaEntreAbas: (_n, tarefa) => tarefa().then(() => true) }));
vi.mock("@/features/estoque/dados/saldos", () => ({}));
vi.mock("@/features/caixa/dados/vendas", () => ({}));
vi.mock("@/features/comandas/dados/comandas", () => ({}));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/financeiro/dados/financeiro", () => ({}));
vi.mock("@/features/fiscal/dados/fiscal", () => ({}));
vi.mock("@/features/estoque/regras/estoque", () => ({ gerarAlertaBaixaFalhou: vi.fn(), iniciarLoteDeBaixas: vi.fn(), fecharLoteDeBaixas: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn() }));

import { useDrenoFilaOffline } from "./useDrenoFilaOffline";
import { guardarTokenDeTeste, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";

const props = (extra = {}) => ({
  cargaOffline: { definirPendencias: vi.fn() },
  currentUser: { username: "caixa" },
  loading: false,
  pendenciasOffline: 2,
  products: [],
  redeOnline: true,
  // O estabelecimento da sessão sai do token guardado (ajuste 2 da revisão da rodada 212).
  tenantIdRef: { current: TENANT_DE_TESTE },
  ...extra,
});

beforeEach(() => {
  vi.useFakeTimers();
  drenarFila.mockClear();
  fila.tamanho = 2;
  // Rodada 193 (C9): o dreno só roda com o token da sessão no navegador.
  window.localStorage.clear();
  guardarTokenDeTeste();
});
afterEach(() => vi.useRealTimers());

describe("useDrenoFilaOffline, reenvio periódico", () => {
  it("com pendência e internet, tenta de novo a cada minuto", async () => {
    renderHook(() => useDrenoFilaOffline(props()));
    await act(async () => {});
    expect(drenarFila).toHaveBeenCalledTimes(1);

    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(drenarFila).toHaveBeenCalledTimes(2);
  });

  it("fila vazia não chama ninguém", async () => {
    fila.tamanho = 0;
    renderHook(() => useDrenoFilaOffline(props({ pendenciasOffline: 0 })));
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(drenarFila).not.toHaveBeenCalled();
  });

  it("sem internet não tenta", async () => {
    renderHook(() => useDrenoFilaOffline(props({ redeOnline: false })));
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(drenarFila).not.toHaveBeenCalled();
  });
});
