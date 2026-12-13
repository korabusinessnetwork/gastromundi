// @vitest-environment jsdom
// D-19: a cópia local da configuração de impressão sem carimbo de
// estabelecimento (formato antigo) não vale mais: ela podia ser de outro
// estabelecimento que usou o mesmo computador.
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase", () => {
  const b = { select: () => b, eq: () => b, maybeSingle: () => Promise.resolve({ data: null, error: { message: "rede" } }) };
  return { supabase: { from: () => b, auth: { getSession: () => Promise.resolve({ data: { session: { user: { app_metadata: { tenant_id: "t1" } } } } }) } } };
});

import { buscarConfigImpressao } from "./impressao";

const CHAVE = "kora.cache.config_impressao.v1";

beforeEach(() => localStorage.clear());

describe("cópia local da configuração de impressão", () => {
  it("formato antigo, sem carimbo, é ignorado quando o banco falha", async () => {
    localStorage.setItem(CHAVE, JSON.stringify({ marcaDoTeste: "antigo" }));
    const { data, error } = await buscarConfigImpressao();
    expect(data.marcaDoTeste).toBeUndefined();
    expect(error).not.toBeNull();
  });

  it("cópia carimbada do mesmo estabelecimento continua valendo", async () => {
    localStorage.setItem(CHAVE, JSON.stringify({ __tenant: "t1", valor: { marcaDoTeste: "meu" } }));
    const { data, error } = await buscarConfigImpressao();
    expect(data.marcaDoTeste).toBe("meu");
    expect(error).toBeNull();
  });
});
