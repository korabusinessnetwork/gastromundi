// @vitest-environment jsdom
//
// Rodada 196, ajuste do C10 depois da revisão: o caixa aberto, o fundo e o
// início da sessão da cópia offline acompanham a tela, como as comandas. Sem
// isso, abrir o caixa depois da carga e recarregar sem internet trazia a trava
// "Caixa fechado" na frente das comandas, e fechar o caixa e recarregar trazia
// o caixa aberto com a sessão antiga.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useCopiaOfflineDoCaixa } from "./useCopiaOfflineDoCaixa";
import { ESPERA_COPIA_COMANDAS_MS } from "./useCopiaOfflineDasComandas";
import { salvarSnapshot, lerSnapshot } from "@/lib/offline/snapshot";

const CONFIG_DA_CARGA = {
  caixaAberto: false,
  sessaoAbertaEm: null,
  fundoAtual: 0,
  meiosPagamento: ["dinheiro", "pix"],
  taxaServico: true,
  ponteLocalAtiva: false,
};
const FECHADO = { caixaAberto: false, fundoAtual: 0, sessaoAbertaEm: null };
const ABERTO = { caixaAberto: true, fundoAtual: 150, sessaoAbertaEm: "2026-12-17T08:00:00.000Z" };

// O estado com que o CaixaProvider nasce, antes de a carga dizer como está o caixa.
const COMECO = { caixaAberto: true, fundoAtual: 0, sessaoAbertaEm: null };

function montar(tenantInicial = "t1") {
  const tenantIdRef = { current: tenantInicial };
  const hook = renderHook(
    (caixa) => useCopiaOfflineDoCaixa({ ...caixa, tenantIdRef }),
    { initialProps: COMECO },
  );
  return { ...hook, tenantIdRef };
}

const configDaCopia = (tenant = "t1") => lerSnapshot(window.localStorage, tenant)?.config;

async function passar(ms) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  salvarSnapshot(window.localStorage, { products: [{ id: 1 }], pending: [{ id: "c12" }], config: CONFIG_DA_CARGA }, "t1");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useCopiaOfflineDoCaixa", () => {
  it("depois da carga, abrir o caixa entra na cópia passado um instante, e o resto da cópia fica", async () => {
    const { result, rerender } = montar();
    rerender(FECHADO);
    act(() => { result.current.caixaCarregado("t1"); });
    rerender(ABERTO);

    expect(configDaCopia().caixaAberto).toBe(false); // ainda dentro da espera
    await passar(ESPERA_COPIA_COMANDAS_MS);

    expect(configDaCopia()).toEqual({ ...CONFIG_DA_CARGA, ...ABERTO });
    const copia = lerSnapshot(window.localStorage, "t1");
    expect(copia.products).toEqual([{ id: 1 }]);
    expect(copia.pending).toEqual([{ id: "c12" }]);
  });

  it("fechar o caixa depois da carga entra na cópia", async () => {
    salvarSnapshot(window.localStorage, { products: [], pending: [], config: { ...CONFIG_DA_CARGA, ...ABERTO } }, "t1");
    const { result, rerender } = montar();
    rerender(ABERTO);
    act(() => { result.current.caixaCarregado("t1"); });
    rerender({ ...ABERTO, caixaAberto: false });
    await passar(ESPERA_COPIA_COMANDAS_MS);

    expect(configDaCopia().caixaAberto).toBe(false);
  });

  it("antes de a carga terminar, o caixa aberto com que o app nasce não vai para a cópia", async () => {
    // O CaixaProvider nasce com o caixa aberto. Sem esta trava, a carga sem
    // internet que ainda espera o prazo da leitura gravaria "aberto" por cima
    // do "fechado" que a cópia guardava.
    const { rerender } = montar();
    rerender({ ...COMECO, fundoAtual: 1 });
    await passar(ESPERA_COPIA_COMANDAS_MS * 5);

    expect(configDaCopia()).toEqual(CONFIG_DA_CARGA);
  });

  it("uma carga nova em andamento suspende a cópia até terminar", async () => {
    const { result, rerender } = montar();
    act(() => { result.current.caixaCarregado("t1"); });
    rerender(ABERTO);
    act(() => { result.current.esquecerCarga(); }); // começou outra carga

    await passar(ESPERA_COPIA_COMANDAS_MS);
    rerender(COMECO);
    await passar(ESPERA_COPIA_COMANDAS_MS);

    expect(configDaCopia()).toEqual(CONFIG_DA_CARGA);
  });

  it("a chave da Ponte ligada durante a espera continua ligada depois da gravação do caixa", async () => {
    const { result, rerender } = montar();
    act(() => { result.current.caixaCarregado("t1"); });
    rerender(ABERTO);

    // O ConfigProvider regrava a cópia quando o dono liga a Ponte.
    const atual = lerSnapshot(window.localStorage, "t1");
    salvarSnapshot(window.localStorage, { ...atual, config: { ...atual.config, ponteLocalAtiva: true } }, "t1");
    await passar(ESPERA_COPIA_COMANDAS_MS);

    expect(configDaCopia()).toEqual({ ...CONFIG_DA_CARGA, ...ABERTO, ponteLocalAtiva: true });
  });

  it("recarregar a página dentro da espera grava na hora", async () => {
    const { result, rerender } = montar();
    act(() => { result.current.caixaCarregado("t1"); });
    rerender(ABERTO);

    act(() => { window.dispatchEvent(new Event("pagehide")); });

    expect(configDaCopia().caixaAberto).toBe(true);
  });

  it("não grava o caixa de um estabelecimento na cópia de outro", async () => {
    const { result, rerender, tenantIdRef } = montar();
    act(() => { result.current.caixaCarregado("t1"); });
    rerender(ABERTO);

    // Saiu e outro estabelecimento entrou no mesmo navegador antes da espera.
    tenantIdRef.current = "t2";
    salvarSnapshot(window.localStorage, { products: [], pending: [], config: CONFIG_DA_CARGA }, "t2");
    await passar(ESPERA_COPIA_COMANDAS_MS);
    act(() => { window.dispatchEvent(new Event("pagehide")); });

    expect(configDaCopia("t2")).toEqual(CONFIG_DA_CARGA);
    expect(lerSnapshot(window.localStorage, "t1")).toBeNull();
  });
});
