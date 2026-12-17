// @vitest-environment jsdom
//
// Rodada 196 (C10 da varredura de 2026-12-17): a cópia offline das comandas
// acompanha cada mudança do estado das comandas, com uma pequena espera para
// não gravar a cada toque, e nunca grava o que não é do estabelecimento logado.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useCopiaOfflineDasComandas, ESPERA_COPIA_COMANDAS_MS } from "./useCopiaOfflineDasComandas";
import { salvarSnapshot, lerSnapshot } from "@/lib/offline/snapshot";

const C12 = { id: "c12", comanda: "12", items: [], total: 0 };
const C20 = { id: "c20", comanda: "20", items: [], total: 0 };
const C33 = { id: "c33", comanda: "33", items: [], total: 0 };

function montar(tenantInicial = "t1") {
  const tenantIdRef = { current: tenantInicial };
  const hook = renderHook(
    ({ comandas }) => useCopiaOfflineDasComandas({ comandas, tenantIdRef }),
    { initialProps: { comandas: [] } },
  );
  return { ...hook, tenantIdRef };
}

const idsNaCopia = (tenant = "t1") => lerSnapshot(window.localStorage, tenant)?.pending?.map((c) => c.id);

async function passar(ms) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  salvarSnapshot(window.localStorage, { products: [{ id: 1 }], pending: [C12], config: { fundoAtual: 200 } }, "t1");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useCopiaOfflineDasComandas", () => {
  it("depois da carga, comanda nova entra na cópia passado um instante, e o resto da cópia fica", async () => {
    const { result, rerender } = montar();
    act(() => { result.current.comandasCarregadas("t1"); });
    rerender({ comandas: [C12] });
    rerender({ comandas: [C20, C12] });

    expect(idsNaCopia()).toEqual(["c12"]); // ainda dentro da espera
    await passar(ESPERA_COPIA_COMANDAS_MS);

    expect(idsNaCopia()).toEqual(["c20", "c12"]);
    const copia = lerSnapshot(window.localStorage, "t1");
    expect(copia.products).toEqual([{ id: 1 }]);
    expect(copia.config).toEqual({ fundoAtual: 200 });
  });

  it("mudanças seguidas gravam uma vez só, com a última", async () => {
    const { result, rerender } = montar();
    act(() => { result.current.comandasCarregadas("t1"); });
    const gravar = vi.spyOn(Storage.prototype, "setItem");

    rerender({ comandas: [C12] });
    await passar(ESPERA_COPIA_COMANDAS_MS / 2);
    rerender({ comandas: [C20, C12] });
    await passar(ESPERA_COPIA_COMANDAS_MS / 2);
    rerender({ comandas: [C33, C20, C12] });
    await passar(ESPERA_COPIA_COMANDAS_MS);

    expect(gravar).toHaveBeenCalledTimes(1);
    expect(idsNaCopia()).toEqual(["c33", "c20", "c12"]);
    gravar.mockRestore();
  });

  it("comanda cobrada sai da cópia", async () => {
    const { result, rerender } = montar();
    act(() => { result.current.comandasCarregadas("t1"); });
    rerender({ comandas: [C20, C12] });
    await passar(ESPERA_COPIA_COMANDAS_MS);
    rerender({ comandas: [C20] });
    await passar(ESPERA_COPIA_COMANDAS_MS);

    expect(idsNaCopia()).toEqual(["c20"]);
  });

  it("antes de a carga terminar, a lista vazia do começo não apaga a cópia", async () => {
    // A carga sem internet pode demorar (link do provedor caído espera o
    // prazo da leitura). Sem esta trava a lista vazia com que o app nasce
    // apagaria a cópia antes de ela ser lida.
    const { rerender } = montar();
    rerender({ comandas: [] });
    rerender({ comandas: [C33] });
    await passar(ESPERA_COPIA_COMANDAS_MS * 5);

    expect(idsNaCopia()).toEqual(["c12"]);
  });

  it("uma carga nova em andamento suspende a cópia até terminar", async () => {
    const { result, rerender } = montar();
    act(() => { result.current.comandasCarregadas("t1"); });
    rerender({ comandas: [C20, C12] });
    act(() => { result.current.esquecerCarga(); }); // começou outra carga

    await passar(ESPERA_COPIA_COMANDAS_MS);
    rerender({ comandas: [] });
    await passar(ESPERA_COPIA_COMANDAS_MS);

    expect(idsNaCopia()).toEqual(["c12"]);
  });

  it("troca de estabelecimento dentro da espera não grava as comandas de um na cópia do outro", async () => {
    const { result, rerender, tenantIdRef } = montar();
    act(() => { result.current.comandasCarregadas("t1"); });
    rerender({ comandas: [C20, C12] });

    // Saiu e outro estabelecimento entrou no mesmo navegador antes da espera.
    tenantIdRef.current = "t2";
    salvarSnapshot(window.localStorage, { products: [], pending: [C33] }, "t2");
    await passar(ESPERA_COPIA_COMANDAS_MS);

    expect(idsNaCopia("t2")).toEqual(["c33"]);
    expect(lerSnapshot(window.localStorage, "t1")).toBeNull();
  });

  it("não grava as comandas na cópia de outro estabelecimento que esteja no navegador", async () => {
    window.localStorage.clear();
    salvarSnapshot(window.localStorage, { products: [], pending: [C33] }, "t2");
    const { result, rerender } = montar("t1");
    act(() => { result.current.comandasCarregadas("t1"); });
    rerender({ comandas: [C20] });
    await passar(ESPERA_COPIA_COMANDAS_MS);

    expect(idsNaCopia("t2")).toEqual(["c33"]);
    expect(lerSnapshot(window.localStorage, "t1")).toBeNull();
  });

  it("recarregar a página dentro da espera grava na hora o que estava esperando", async () => {
    const { result, rerender } = montar();
    act(() => { result.current.comandasCarregadas("t1"); });
    rerender({ comandas: [C20] });

    act(() => { window.dispatchEvent(new Event("pagehide")); });

    expect(idsNaCopia()).toEqual(["c20"]);
  });

  it("depois de sair (estabelecimento zerado), nada é gravado", async () => {
    const { result, rerender, tenantIdRef } = montar();
    act(() => { result.current.comandasCarregadas("t1"); });
    tenantIdRef.current = null;
    rerender({ comandas: [C20] });
    await passar(ESPERA_COPIA_COMANDAS_MS);
    act(() => { window.dispatchEvent(new Event("pagehide")); });

    expect(idsNaCopia()).toEqual(["c12"]);
  });
});
