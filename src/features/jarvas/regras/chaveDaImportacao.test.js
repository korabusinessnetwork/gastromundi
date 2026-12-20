import { describe, it, expect, vi, afterEach } from "vitest";
import { novaChaveDeImportacao } from "./chaveDaImportacao";

// Ajuste 1 da revisão da rodada 218: cada importação leva uma chave gerada no
// aparelho, a mesma no "Tentar de novo". O banco guarda a chave como uuid.

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => vi.unstubAllGlobals());

describe("novaChaveDeImportacao", () => {
  it("é um uuid v4, e cada importação tem a sua", () => {
    const a = novaChaveDeImportacao();
    expect(a).toMatch(UUID_V4);
    expect(novaChaveDeImportacao()).not.toBe(a);
  });

  it("no navegador sem randomUUID (PDV aberto pelo IP da rede local), monta o uuid com getRandomValues", () => {
    const getRandomValues = vi.fn((bytes) => { bytes.fill(0xab); return bytes; });
    vi.stubGlobal("crypto", { getRandomValues });
    expect(novaChaveDeImportacao()).toBe("abababab-abab-4bab-abab-abababababab");
    expect(getRandomValues).toHaveBeenCalled();
  });

  it("sem crypto nenhum, ainda devolve um uuid v4", () => {
    vi.stubGlobal("crypto", undefined);
    expect(novaChaveDeImportacao()).toMatch(UUID_V4);
  });
});
