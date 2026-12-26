// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";

const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});

import { instalarBancoDaConfig } from "@/test/bancoDaConfig";
import { lerConfigImpressaoGravada, mudarConfigImpressao } from "./impressao";

// Rodada 323: a chave do QR Code do Pix na conta mora na configuração de impressão.
let banco;
beforeEach(() => {
  window.localStorage.clear();
  mock.supabase.reset();
  banco = instalarBancoDaConfig(mock.supabase);
});

describe("pixNaConta, a chave do QR Code na conta impressa", () => {
  it.each([[undefined, false], [null, false], ["sim", false], [1, false], [false, false], [true, true]])("gravado %s vale %s: só o dono liga", async (gravado, vale) => {
    banco.t1.config_impressao = { mostrarLogo: true, pixNaConta: gravado };
    expect((await lerConfigImpressaoGravada("t1")).data.pixNaConta).toBe(vale);
  });

  it("ligar não mexe em mais nada da impressão, nem no que outro aparelho mudou no meio", async () => {
    banco.t1.config_impressao = { endereco: "Rua A", imprimirAoLancar: false };
    const { data: antes } = await lerConfigImpressaoGravada("t1");
    banco.t1.config_impressao = { endereco: "Rua B", imprimirAoLancar: false };
    const { data, error } = await mudarConfigImpressao({ tenantId: "t1", tinhaAlgo: true, antes, depois: { pixNaConta: true } });
    expect(error).toBeNull();
    expect(data.conflitos).toEqual([]);
    expect(banco.t1.config_impressao).toEqual({ endereco: "Rua B", imprimirAoLancar: false, pixNaConta: true });
  });
});
