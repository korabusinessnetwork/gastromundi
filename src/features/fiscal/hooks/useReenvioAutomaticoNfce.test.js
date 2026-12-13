// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";

const ligada = vi.fn(() => Promise.resolve(true));
const contar = vi.fn(() => Promise.resolve({ total: 2, error: null }));
const reenviar = vi.fn(() => Promise.resolve({ ok: true, resumo: {} }));
vi.mock("@/features/fiscal/dados/fiscal", () => ({
  emissaoFiscalLigada: (...a) => ligada(...a),
  reenviarNotasPendentes: (...a) => reenviar(...a),
}));
vi.mock("@/features/fiscal/dados/nfceEmitidasRepo", () => ({
  contarNfcePendentes: (...a) => contar(...a),
}));

import { useReenvioAutomaticoNfce, ATRASO_PRIMEIRO_REENVIO_MS } from "./useReenvioAutomaticoNfce";
import { INTERVALO_REENVIO_AUTOMATICO_MS } from "@/features/fiscal/regras/reenvioNfce";

const CAIXA = { id: "u1", role: "caixa" };

beforeEach(() => { vi.clearAllMocks(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("useReenvioAutomaticoNfce", () => {
  it("reenvia pouco depois de abrir e depois a cada 10 minutos quando há pendentes", async () => {
    renderHook(() => useReenvioAutomaticoNfce({ currentUser: CAIXA, loading: false, redeOnline: true }));
    expect(reenviar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(ATRASO_PRIMEIRO_REENVIO_MS);
    expect(reenviar).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(INTERVALO_REENVIO_AUTOMATICO_MS);
    expect(reenviar).toHaveBeenCalledTimes(2);
  });

  it("sem nota pendente não chama o servidor", async () => {
    contar.mockResolvedValue({ total: 0, error: null });
    renderHook(() => useReenvioAutomaticoNfce({ currentUser: CAIXA, loading: false, redeOnline: true }));
    await vi.advanceTimersByTimeAsync(ATRASO_PRIMEIRO_REENVIO_MS);
    expect(contar).toHaveBeenCalled();
    expect(reenviar).not.toHaveBeenCalled();
    contar.mockResolvedValue({ total: 2, error: null });
  });

  it("com a emissão desligada nem conta", async () => {
    ligada.mockResolvedValueOnce(false);
    renderHook(() => useReenvioAutomaticoNfce({ currentUser: CAIXA, loading: false, redeOnline: true }));
    await vi.advanceTimersByTimeAsync(ATRASO_PRIMEIRO_REENVIO_MS);
    expect(contar).not.toHaveBeenCalled();
  });

  it("garçom, carga em andamento ou sem internet não reenviam", async () => {
    renderHook(() => useReenvioAutomaticoNfce({ currentUser: { id: "g", role: "garcom" }, loading: false, redeOnline: true }));
    renderHook(() => useReenvioAutomaticoNfce({ currentUser: CAIXA, loading: true, redeOnline: true }));
    renderHook(() => useReenvioAutomaticoNfce({ currentUser: CAIXA, loading: false, redeOnline: false }));
    await vi.advanceTimersByTimeAsync(INTERVALO_REENVIO_AUTOMATICO_MS * 2);
    expect(ligada).not.toHaveBeenCalled();
  });

  it("para de reenviar ao sair da tela", async () => {
    const { unmount } = renderHook(() => useReenvioAutomaticoNfce({ currentUser: CAIXA, loading: false, redeOnline: true }));
    unmount();
    await vi.advanceTimersByTimeAsync(INTERVALO_REENVIO_AUTOMATICO_MS * 2);
    expect(reenviar).not.toHaveBeenCalled();
  });
});
