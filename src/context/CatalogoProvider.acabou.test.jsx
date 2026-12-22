// @vitest-environment jsdom
// Rodada 231: o aviso "acabou" da cozinha chega ao catálogo de todas as telas
// de venda, ao vivo, e nunca derruba a leitura dele.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";

const mock = vi.hoisted(() => ({ supabase: null, usuario: null, redeOnline: true }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});
vi.mock("./SessaoContext", () => ({ useSessao: () => ({ currentUser: mock.usuario }) }));
vi.mock("./OfflineContext", () => ({ useOffline: () => ({ enfileirarOffline: vi.fn(), redeOnline: mock.redeOnline }) }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));

import { CatalogoProvider, useCatalogoCarga } from "./CatalogoProvider";
import { useCatalogo } from "./CatalogoContext";
import { produtoVendavel } from "@/features/cardapio/regras/categoriasProduto";
import { logAction } from "@/features/auditoria/dados/logger";
import { retomarTempoReal } from "@/lib/dados/tempoReal";

const LOJA = "11111111-1111-1111-1111-111111111111";
const CANAL = `acabou-realtime:${LOJA}`;
const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const TOKEN = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", app_metadata: { tenant_id: LOJA, gastro_role: "garcom" } })}.x`;

const AGORA = Date.parse("2026-12-22T23:00:00Z");
const MEIA_NOITE = "2026-12-23T03:00:00+00:00";
const PRODUTOS = [{ id: 7, name: "Batata", category: "Porções", active: true }, { id: 9, name: "Suco", category: "Sucos", active: true }];
const aviso = (campos = {}) => ({ id: "a1", produto_id: 7, acabou_em: "2026-12-22T22:40:00+00:00", acabou_por: "Bea", volta_em: MEIA_NOITE, voltou_em: null, ...campos });

let visto;
function Espiao() {
  const carga = useCatalogoCarga();
  visto = { ...useCatalogo(), carga };
  return null;
}
const Arvore = () => <CatalogoProvider><Espiao /></CatalogoProvider>;
const esperar = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
async function abrir() {
  const r = render(<Arvore />);
  act(() => visto.carga.definirProdutos(PRODUTOS));
  await esperar();
  await esperar();
  return r;
}
const produto = (id) => visto.products.find((p) => p.id === id);
const leituras = () => mock.supabase.calls.filter((c) => c.table === "produtos_em_falta" && c.method === "select").length;

beforeEach(() => {
  retomarTempoReal(); // há alguém em uso nesta aba (o SessaoProvider é quem diz)
  vi.useFakeTimers();
  vi.setSystemTime(AGORA);
  mock.supabase.reset();
  mock.supabase.channel.mockClear();
  mock.supabase.rpc.mockClear();
  mock.supabase.auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: { access_token: TOKEN } } }));
  mock.usuario = { id: 3, username: "bea" };
  mock.redeOnline = true;
  logAction.mockClear();
});
afterEach(() => { vi.useRealTimers(); });

describe("o aviso da cozinha no catálogo", () => {
  it("o produto que acabou chega com quem avisou e travado para a venda, e o resto igual", async () => {
    mock.supabase.setTableResult("produtos_em_falta", { data: [aviso()], error: null });
    await abrir();
    expect(produto(7).acabou.acabou_por).toBe("Bea");
    expect(produtoVendavel(produto(7))).toBe(false);
    expect(produtoVendavel(produto(9))).toBe(true);
    expect(visto.acabouDisponivel).toBe(true);
  });

  it("só hoje volta sozinho na virada do dia, com a tela aberta e sem buscar nada", async () => {
    mock.supabase.setTableResult("produtos_em_falta", { data: [aviso(), aviso({ id: "a2", produto_id: 9, volta_em: null })], error: null });
    await abrir();
    // Passa a segunda leitura, a que confere o que mudou enquanto o canal abria.
    await act(async () => { await vi.advanceTimersByTimeAsync(15 * 1000); });
    const antes = leituras();
    await act(async () => { await vi.advanceTimersByTimeAsync(4 * 3600 * 1000); });
    expect(produto(7).acabou).toBeUndefined();
    expect(produto(9).acabou.id).toBe("a2");
    expect(leituras()).toBe(antes);
  });

  it("o aviso de outro aparelho chega na hora, e o Voltou também", async () => {
    await abrir();
    expect(produto(7).acabou).toBeUndefined();
    act(() => { expect(mock.supabase.emitRealtime(CANAL, { eventType: "INSERT", new: aviso() })).toBeGreaterThan(0); });
    expect(produto(7).acabou.acabou_por).toBe("Bea");
    act(() => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: aviso({ voltou_em: "2026-12-22T23:01:00Z" }) }); });
    expect(produto(7).acabou).toBeUndefined();
  });

  // Ajuste 1: entre a primeira leitura e a entrada no canal, nada avisa o app.
  it("o aviso gravado enquanto o canal ainda abria não se perde: uma segunda leitura traz, uma vez só", async () => {
    await abrir();
    mock.supabase.setTableResult("produtos_em_falta", { data: [aviso()], error: null });
    expect(produto(7).acabou).toBeUndefined();
    await act(async () => { await vi.advanceTimersByTimeAsync(15 * 1000); });
    expect(produtoVendavel(produto(7))).toBe(false);
    const depois = leituras();
    await act(async () => { await vi.advanceTimersByTimeAsync(10 * 60 * 1000); });
    expect(leituras()).toBe(depois);
  });

  it("a exclusão da linha (o produto saiu do cadastro) não devolve o produto à venda", async () => {
    mock.supabase.setTableResult("produtos_em_falta", { data: [aviso()], error: null });
    await abrir();
    act(() => { mock.supabase.emitRealtime(CANAL, { eventType: "DELETE", old: { id: "a1" } }); });
    expect(produtoVendavel(produto(7))).toBe(false);
  });

  it("o canal do aviso é só dele, com o filtro do estabelecimento", async () => {
    await abrir();
    const nomes = mock.supabase.channel.mock.calls.map(([n]) => n);
    expect(nomes.filter((n) => n === CANAL)).toHaveLength(1);
    expect(nomes).toContain(`estoque-realtime:${LOJA}`);
    const canal = mock.supabase.channel.mock.results[nomes.indexOf(CANAL)].value;
    expect(canal.on.mock.calls.map(([, o]) => o)).toEqual(expect.arrayContaining([
      { event: "INSERT", schema: "public", table: "produtos_em_falta", filter: `tenant_id=eq.${LOJA}` },
      { event: "UPDATE", schema: "public", table: "produtos_em_falta", filter: `tenant_id=eq.${LOJA}` },
    ]));
  });

  it("aviso que chega no meio de uma leitura não se perde: a leitura é refeita", async () => {
    await abrir();
    // A primeira releitura fica pendurada e responde a lista de antes do aviso.
    let responder;
    mock.supabase.setTableHandler("produtos_em_falta", () => (responder
      ? { data: [aviso()], error: null }
      : new Promise((r) => { responder = () => r({ data: [], error: null }); })));
    act(() => { globalThis.dispatchEvent(new Event("kora:tempo-real-voltou")); });
    await esperar();
    act(() => { mock.supabase.emitRealtime(CANAL, { eventType: "INSERT", new: aviso() }); });
    await act(async () => { responder(); await vi.advanceTimersByTimeAsync(0); });
    await esperar();
    expect(produto(7).acabou?.id).toBe("a1");
  });
});

describe("banco ainda sem a migration, falha e internet", () => {
  it.each([
    ["PGRST205", "Could not find the table 'public.produtos_em_falta' in the schema cache"],
    ["42P01", 'relation "public.produtos_em_falta" does not exist'],
  ])("sem a tabela (%s) o catálogo vende como sempre, sem canal novo e sem insistir", async (code, message) => {
    mock.supabase.setTableError("produtos_em_falta", { code, message });
    await abrir();
    expect(visto.products).toEqual(PRODUTOS);
    expect(visto.acabouDisponivel).toBe(false);
    expect(mock.supabase.channel.mock.calls.map(([n]) => n)).not.toContain(CANAL);
    const antes = leituras();
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60 * 1000); });
    expect(leituras()).toBe(antes);
  });

  it("falha na leitura tenta de novo sozinha, porque a tela da cozinha fica aberta o turno inteiro", async () => {
    mock.supabase.setTableError("produtos_em_falta", { message: "TypeError: Failed to fetch" });
    await abrir();
    expect(visto.acabouDisponivel).toBe(false);
    mock.supabase.setTableError("produtos_em_falta", null);
    mock.supabase.setTableResult("produtos_em_falta", { data: [aviso()], error: null });
    await act(async () => { await vi.advanceTimersByTimeAsync(31 * 1000); });
    expect(produto(7).acabou?.id).toBe("a1");
  });

  it("releitura que falha mantém o que já estava na tela", async () => {
    mock.supabase.setTableResult("produtos_em_falta", { data: [aviso()], error: null });
    await abrir();
    mock.supabase.setTableError("produtos_em_falta", { message: "TypeError: Failed to fetch" });
    await act(async () => { globalThis.dispatchEvent(new Event("kora:tempo-real-voltou")); await vi.advanceTimersByTimeAsync(0); });
    expect(produto(7).acabou?.id).toBe("a1");
  });

  it("quando a internet volta, lê de novo", async () => {
    const { rerender } = await abrir();
    mock.redeOnline = false;
    rerender(<Arvore />);
    await esperar();
    mock.supabase.setTableResult("produtos_em_falta", { data: [aviso()], error: null });
    mock.redeOnline = true;
    rerender(<Arvore />);
    await esperar();
    expect(produto(7).acabou?.id).toBe("a1");
  });

  it("sem ninguém logado (a vitrine pública) não lê nem assina nada", async () => {
    mock.usuario = null;
    await abrir();
    expect(leituras()).toBe(0);
    expect(mock.supabase.channel.mock.calls.map(([n]) => n)).not.toContain(CANAL);
  });

  it("sair do sistema esquece os avisos", async () => {
    mock.supabase.setTableResult("produtos_em_falta", { data: [aviso()], error: null });
    const { rerender } = await abrir();
    mock.usuario = null;
    rerender(<Arvore />);
    await esperar();
    expect(produto(7).acabou).toBeUndefined();
    expect(visto.acabouDisponivel).toBe(false);
  });
});

describe("avisar que acabou e que voltou", () => {
  it("chama a função do banco com o produto e o prazo, e vale na hora neste aparelho", async () => {
    await abrir();
    mock.supabase.setRpcResult("marcar_produto_acabou", { data: aviso(), error: null });
    let r;
    await act(async () => { r = await visto.marcarAcabou(PRODUTOS[0], { soHoje: true }); });
    expect(r).toEqual({ error: null });
    expect(mock.supabase.rpc).toHaveBeenCalledWith("marcar_produto_acabou", { p_produto_id: 7, p_so_hoje: true });
    expect(produto(7).acabou.acabou_por).toBe("Bea");
    // Nada é escrito em products: a chave do dono não é tocada.
    expect(mock.supabase.calls.some((c) => c.table === "products" && c.method === "update")).toBe(false);
    expect(logAction).toHaveBeenCalledWith("bea", "cozinha:acabou", expect.objectContaining({ produto_id: 7 }));
  });

  it("Voltou devolve o produto na hora", async () => {
    mock.supabase.setTableResult("produtos_em_falta", { data: [aviso()], error: null });
    await abrir();
    mock.supabase.setRpcResult("desmarcar_produto_acabou", { data: { produto_id: 7, voltou: true }, error: null });
    await act(async () => { await visto.marcarVoltou(produto(7)); });
    expect(mock.supabase.rpc).toHaveBeenCalledWith("desmarcar_produto_acabou", { p_produto_id: 7 });
    expect(produto(7).acabou).toBeUndefined();
    expect(logAction).toHaveBeenCalledWith("bea", "cozinha:voltou", expect.objectContaining({ produto_id: 7 }));
  });

  it("a recusa do banco volta com a frase da tela e nada muda", async () => {
    await abrir();
    const frase = "Seu usuário não tem a permissão Cozinha. O dono pode liberar em Configurações, Usuários.";
    mock.supabase.setRpcError("marcar_produto_acabou", { code: "42501", message: frase });
    let r;
    await act(async () => { r = await visto.marcarAcabou(PRODUTOS[0], { soHoje: false }); });
    expect(r.error.message).toBe(frase);
    expect(produto(7).acabou).toBeUndefined();
    expect(logAction).not.toHaveBeenCalled();
  });

  it("queda da internet no meio também vira frase, sem estourar", async () => {
    await abrir();
    mock.supabase.rpc.mockImplementationOnce(() => Promise.reject(new TypeError("Failed to fetch")));
    let r;
    await act(async () => { r = await visto.marcarVoltou(PRODUTOS[0]); });
    expect(r.error.message).toMatch(/Sem internet/);
  });
});
