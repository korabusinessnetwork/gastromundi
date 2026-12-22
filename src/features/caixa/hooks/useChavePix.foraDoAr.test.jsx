// @vitest-environment jsdom
//
// O banco fora do ar responde com código: 503 com PGRST000, PGRST001 ou
// PGRST002 quando o servidor da API não alcança o banco, e 57P03 com o Postgres
// reiniciando. A tela tomava isso por recusa, e o QR Code da chave guardada
// sumia com a câmera do cliente apontada. Aqui o gancho e a leitura rodam
// juntos, porque é entre os dois que o defeito acontecia.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});

import { setAppMock } from "@/test/mockApp";
import { guardarCopiaDaChavePix, TETO_DA_LEITURA_MS } from "@/features/caixa/dados/chavePix";
import { useChavePix, ESPERA_DA_CHAVE_MS } from "./useChavePix";

// O estabelecimento padrão do mock de contexto é "t1".
const GUARDADA = { tenant_id: "t1", tipo: "cnpj", chave: "11222333000181", nome: "Cantina A", cidade: "Sao Paulo" };
const DA_COPIA = { estado: "pronta", chave: GUARDADA, origem: "copia" };
const FORA_DO_AR = [
  ["503 PGRST000", { data: null, error: { code: "PGRST000", message: "Could not connect with the database due to an incorrect db-uri" }, status: 503 }],
  ["503 PGRST001", { data: null, error: { code: "PGRST001", message: "Could not connect with the database due to an internal error" }, status: 503 }],
  ["503 PGRST002", { data: null, error: { code: "PGRST002", message: "Could not query the database for the schema cache. Retrying." }, status: 503 }],
  ["500 57P03", { data: null, error: { code: "57P03", message: "the database system is starting up" }, status: 500 }],
];
const RECUSA = { data: null, error: { code: "42501", message: "permission denied for table chave_pix" }, status: 403 };

const responder = (resposta, depoisDe = 0) =>
  mock.supabase.setTableHandler("chave_pix", () => new Promise((r) => { setTimeout(r, depoisDe, resposta); }));
const passar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const app = (redeOnline) => setAppMock({ redeOnline, currentUser: { id: 1, username: "u", name: "U", role: "caixa", permissions: {} } });

beforeEach(() => {
  vi.useFakeTimers();
  mock.supabase.reset();
  window.localStorage.clear();
  const carga = btoa(JSON.stringify({ app_metadata: { tenant_id: "t1", gastro_role: "caixa" } }));
  window.localStorage.setItem("sb-teste-auth-token", JSON.stringify({ access_token: `x.${carga}.x` }));
  guardarCopiaDaChavePix(GUARDADA);
});
afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("useChavePix com o banco fora do ar", () => {
  /** Sem internet, com a chave guardada na tela; aí a internet volta. */
  async function voltarAInternet(resposta) {
    app(false);
    const { result, rerender } = renderHook(() => useChavePix());
    expect(result.current).toEqual(DA_COPIA);
    responder(resposta, 200);
    app(true);
    rerender();
    await passar(200);
    return result;
  }

  it.each(FORA_DO_AR)("a internet volta e o banco responde %s: o QR Code da chave guardada fica", async (_, resposta) => {
    expect((await voltarAInternet(resposta)).current).toEqual(DA_COPIA);
  });

  it.each(FORA_DO_AR)("a resposta %s que chega depois do limite não tira o QR Code", async (_, resposta) => {
    app(true);
    responder(resposta, TETO_DA_LEITURA_MS + 1500);
    const { result } = renderHook(() => useChavePix());
    await passar(ESPERA_DA_CHAVE_MS);
    expect(result.current).toEqual(DA_COPIA);
    await passar(TETO_DA_LEITURA_MS);
    expect(result.current).toEqual(DA_COPIA);
  });

  it("a recusa de verdade continua tirando a chave, na volta da internet e depois do limite", async () => {
    expect((await voltarAInternet(RECUSA)).current).toEqual({ estado: "indisponivel", chave: null });
    responder(RECUSA, TETO_DA_LEITURA_MS + 1500);
    const { result } = renderHook(() => useChavePix());
    await passar(TETO_DA_LEITURA_MS);
    expect(result.current).toEqual(DA_COPIA);
    await passar(1500);
    expect(result.current).toEqual({ estado: "indisponivel", chave: null });
  });
});
