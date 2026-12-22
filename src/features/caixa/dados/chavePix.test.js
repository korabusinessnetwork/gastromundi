// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";

const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});

import {
  lerChavePix, listarTrocasDaChavePix, salvarChavePix, removerChavePix,
  guardarCopiaDaChavePix, lerCopiaDaChavePix, CHAVE_COPIA_CHAVE_PIX,
} from "./chavePix";
import { guardarTokenDeTeste, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";

const LINHA = { tenant_id: TENANT_DE_TESTE, tipo: "cnpj", chave: "11222333000181", nome: "Cantina A", cidade: "Sao Paulo" };

const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const entrarComo = (tenantId) =>
  window.localStorage.setItem("sb-teste-auth-token", JSON.stringify({ access_token: `${b64url({ alg: "x" })}.${b64url({ app_metadata: { tenant_id: tenantId } })}.x` }));

beforeEach(() => {
  mock.supabase.reset();
  window.localStorage.clear();
});

describe("leitura e gravação da chave Pix", () => {
  it("lê a chave pedindo só as colunas do QR Code", async () => {
    mock.supabase.setTableResult("chave_pix", { data: [LINHA], error: null });
    expect(await lerChavePix()).toEqual({ data: LINHA, error: null });
    expect(mock.supabase.calls[0]).toEqual({ table: "chave_pix", method: "select", args: ["tenant_id,tipo,chave,nome,cidade"] });
  });

  it("sem linha é sem chave, e falha é falha: as duas não se confundem", async () => {
    mock.supabase.setTableResult("chave_pix", { data: [], error: null });
    expect(await lerChavePix()).toEqual({ data: null, error: null });
    const erro = { code: "42P01", message: "relation does not exist" };
    mock.supabase.setTableError("chave_pix", erro);
    expect(await lerChavePix()).toEqual({ data: null, error: erro });
  });

  it("exceção na chamada também é falha, e não derruba a tela", async () => {
    mock.supabase.from.mockImplementationOnce(() => { throw new Error("Failed to fetch"); });
    expect((await lerChavePix()).error.message).toBe("Failed to fetch");
  });

  it("grava e remove só pelas funções do banco", async () => {
    await salvarChavePix(LINHA);
    await removerChavePix();
    expect(mock.supabase.calls).toEqual([
      { rpc: "salvar_chave_pix", args: [{ p_tipo: "cnpj", p_chave: "11222333000181", p_nome: "Cantina A", p_cidade: "Sao Paulo" }] },
      { rpc: "remover_chave_pix", args: [undefined] },
    ]);
  });

  it("lista as últimas mudanças, da mais nova para a mais velha", async () => {
    await listarTrocasDaChavePix({ limite: 6 });
    expect(mock.supabase.calls.map((c) => [c.method, ...c.args])).toEqual([
      ["select", "id,acao,tipo,chave,nome,tipo_antes,chave_antes,quem,quem_nome,quando"],
      ["order", "id", { ascending: false }],
      ["limit", 6],
    ]);
  });

  it("as mais antigas vêm a partir da última já mostrada", async () => {
    await listarTrocasDaChavePix({ limite: 21, antesDe: 23 });
    expect(mock.supabase.calls.map((c) => [c.method, ...c.args]).slice(1)).toEqual([
      ["lt", "id", 23], ["order", "id", { ascending: false }], ["limit", 21],
    ]);
  });

  it("falha ao ler as mudanças vem em error, e não derruba a tela", async () => {
    mock.supabase.from.mockImplementationOnce(() => { throw new Error("Failed to fetch"); });
    expect(await listarTrocasDaChavePix({ limite: 6 })).toMatchObject({ data: null, error: { message: "Failed to fetch" } });
  });
});

describe("cópia da chave no aparelho, para cobrar sem internet", () => {
  it("guarda e lê de volta no mesmo estabelecimento", () => {
    guardarTokenDeTeste();
    expect(guardarCopiaDaChavePix(LINHA)).toBe(true);
    expect(lerCopiaDaChavePix()).toEqual(LINHA);
  });

  it("a cópia de outro estabelecimento não serve", () => {
    entrarComo("tenant-a");
    guardarCopiaDaChavePix({ ...LINHA, tenant_id: "tenant-a" });
    entrarComo("tenant-b");
    expect(lerCopiaDaChavePix()).toBeNull();
  });

  it("não guarda a chave de um estabelecimento com o token de outro", () => {
    entrarComo("tenant-b");
    expect(guardarCopiaDaChavePix({ ...LINHA, tenant_id: "tenant-a" })).toBe(false);
    expect(window.localStorage.getItem(CHAVE_COPIA_CHAVE_PIX)).toBeNull();
  });

  it("chave removida apaga a cópia: o aparelho não volta a cobrar nela sem internet", () => {
    guardarTokenDeTeste();
    guardarCopiaDaChavePix(LINHA);
    guardarCopiaDaChavePix(null);
    expect(lerCopiaDaChavePix()).toBeNull();
  });

  it("sem login, ou com a cópia estragada, não há cópia", () => {
    expect(guardarCopiaDaChavePix(LINHA)).toBe(false);
    expect(lerCopiaDaChavePix()).toBeNull();
    guardarTokenDeTeste();
    window.localStorage.setItem(CHAVE_COPIA_CHAVE_PIX, "{estragado");
    expect(lerCopiaDaChavePix()).toBeNull();
    window.localStorage.setItem(CHAVE_COPIA_CHAVE_PIX, JSON.stringify({ __tenant: TENANT_DE_TESTE, chavePix: "texto" }));
    expect(lerCopiaDaChavePix()).toBeNull();
  });
});
