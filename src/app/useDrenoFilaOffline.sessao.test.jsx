// @vitest-environment jsdom
//
// Rodada 193 (varredura de 2026-12-17, C9): sair do sistema sem internet
// deixava a fila offline ser mandada como visitante quando a rede voltava. O
// dreno rodava só com rede e carga terminada, sem olhar se havia alguém
// logado; na tela de login, cada operação saía sem token, o banco recusava, e
// a recusa (que não é erro de rede) tirava a venda da fila de vez.
//
// A fila só sai com alguém logado, com o estabelecimento da sessão conhecido e
// com o token do Supabase guardado neste navegador, que é o que autoriza as
// gravações. Sem isso ela espera, guardada, o próximo login.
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
  // O estabelecimento da sessão sai do token (SessaoProvider): o do token de teste.
  tenantIdRef: { current: TENANT_DE_TESTE },
  ...extra,
});

beforeEach(() => {
  vi.useFakeTimers();
  drenarFila.mockClear();
  fila.tamanho = 2;
  window.localStorage.clear();
  guardarTokenDeTeste();
});
afterEach(() => vi.useRealTimers());

describe("useDrenoFilaOffline, só drena com sessão (rodada 193, C9)", () => {
  it("deslogado, a volta da rede não manda a fila", async () => {
    renderHook(() => useDrenoFilaOffline(props({ currentUser: null })));
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(drenarFila).not.toHaveBeenCalled();
  });

  it("sem o estabelecimento da sessão, não manda a fila", async () => {
    renderHook(() => useDrenoFilaOffline(props({ tenantIdRef: { current: null } })));
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(drenarFila).not.toHaveBeenCalled();
  });

  it("sem o token do Supabase neste navegador, não manda a fila", async () => {
    window.localStorage.clear();
    renderHook(() => useDrenoFilaOffline(props()));
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(drenarFila).not.toHaveBeenCalled();
  });

  it("sair com o reenvio de cada minuto armado faz ele parar de tentar", async () => {
    // O estabelecimento fica no ref de propósito: isola a trava do dreno da
    // outra ponta da correção (o logout que zera o ref).
    const tenantIdRef = { current: TENANT_DE_TESTE };
    const { rerender } = renderHook((p) => useDrenoFilaOffline(p), { initialProps: props({ tenantIdRef }) });
    await act(async () => {});
    expect(drenarFila).toHaveBeenCalledTimes(1);

    rerender(props({ tenantIdRef, currentUser: null }));
    await act(async () => { await vi.advanceTimersByTimeAsync(180_000); });
    expect(drenarFila).toHaveBeenCalledTimes(1);
  });

  it("quem entra de novo, com a rede de pé, manda a fila guardada", async () => {
    const tenantIdRef = { current: null };
    const { rerender } = renderHook((p) => useDrenoFilaOffline(p), {
      initialProps: props({ tenantIdRef, currentUser: null }),
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(drenarFila).not.toHaveBeenCalled();

    // Login do mesmo estabelecimento: o ref ganha o tenant do token novo e o
    // usuário aparece, sem a rede nem a carga mudarem de estado.
    tenantIdRef.current = TENANT_DE_TESTE;
    rerender(props({ tenantIdRef }));
    await act(async () => {});
    expect(drenarFila).toHaveBeenCalledTimes(1);
    expect(drenarFila.mock.calls[0][0].tenantAtual).toBe(TENANT_DE_TESTE);
  });
});

// Rodada 235: a saída monta o dreno de novo. A passada que ficou no meio de um
// envio segue no gancho antigo, até a resposta chegar.
describe("useDrenoFilaOffline, a saída no meio de uma passada (rodada 235)", () => {
  it("quem saiu não manda mais nada, mesmo com o login seguinte do mesmo estabelecimento", async () => {
    const { unmount } = renderHook(() => useDrenoFilaOffline(props()));
    await act(async () => {});
    const { continuar } = drenarFila.mock.calls[0][0];
    expect(continuar()).toBe(true);
    unmount();
    expect(continuar()).toBe(false);
  });

  it("o login seguinte não começa outra passada por cima da que ficou no meio", async () => {
    const drenandoRef = { current: false };
    let terminar;
    drenarFila.mockReturnValueOnce(new Promise((resolve) => { terminar = resolve; }));
    const primeira = renderHook(() => useDrenoFilaOffline(props({ drenandoRef })));
    await act(async () => {});
    primeira.unmount();

    renderHook(() => useDrenoFilaOffline(props({ drenandoRef })));
    await act(async () => {});
    expect(drenarFila).toHaveBeenCalledTimes(1);

    await act(async () => { terminar({ enviadas: 0, falhas: [], guardadas: [], esperando: [], restantes: 2 }); });
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(drenarFila).toHaveBeenCalledTimes(2);
  });
});

// Ajuste 2 da revisão da rodada 212: o token guardado é um só para as abas da
// mesma origem (o do último login), e pode ser de outro estabelecimento. A
// gravação vai com ele, e o banco grava no estabelecimento dele: a venda de A
// entraria no caixa de B. A fila só sai quando o token é do estabelecimento da
// sessão da aba, conferido antes e durante a passada.
describe("useDrenoFilaOffline, o token guardado é de outro estabelecimento (ajuste 2 da revisão)", () => {
  const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const guardarToken = (appMetadata) => window.localStorage.setItem("sb-teste-auth-token", JSON.stringify({
    access_token: `${b64url({ alg: "HS256" })}.${b64url({ sub: "x", app_metadata: appMetadata })}.x`,
  }));

  it("com o token de outro estabelecimento, não manda a fila", async () => {
    guardarToken({ tenant_id: "outro-estabelecimento", gastro_role: "caixa" });
    renderHook(() => useDrenoFilaOffline(props()));
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(drenarFila).not.toHaveBeenCalled();
  });

  it("com o token sem estabelecimento (quem entrou no Console), não manda a fila", async () => {
    guardarToken({ gastro_role: "plataforma" });
    renderHook(() => useDrenoFilaOffline(props()));
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(drenarFila).not.toHaveBeenCalled();
  });

  it("o token trocado por outro estabelecimento no meio da passada a faz parar", async () => {
    renderHook(() => useDrenoFilaOffline(props()));
    await act(async () => {});
    expect(drenarFila).toHaveBeenCalledTimes(1);
    const { continuar } = drenarFila.mock.calls[0][0];
    expect(continuar()).toBe(true);
    guardarToken({ tenant_id: "outro-estabelecimento", gastro_role: "caixa" });
    expect(continuar()).toBe(false);
    guardarToken({ gastro_role: "plataforma" });
    expect(continuar()).toBe(false);
  });
});
