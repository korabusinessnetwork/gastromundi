import { describe, it, expect, vi, afterEach } from "vitest";
import { novoUuid } from "./uuid";

// Ajuste da revisão de segurança da rodada 336 (A-2): o uuid v4 com reserva saiu de
// deliveryDispositivo.js e de chaveDaImportacao.js, que o repetiam, para um lugar só,
// e a chave da tentativa de cadastro de produto passou a usá-lo.

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => vi.unstubAllGlobals());

describe("novoUuid", () => {
  it("é um uuid v4, e cada chamada dá um novo", () => {
    const a = novoUuid();
    expect(a).toMatch(UUID_V4);
    expect(novoUuid()).not.toBe(a);
  });

  it("com crypto.randomUUID, usa ele", () => {
    const randomUUID = vi.fn(() => "6f1c2b9e-0000-4000-8000-000000000336");
    vi.stubGlobal("crypto", { randomUUID, getRandomValues: vi.fn() });
    expect(novoUuid()).toBe("6f1c2b9e-0000-4000-8000-000000000336");
    expect(randomUUID).toHaveBeenCalledTimes(1);
  });

  it("sem crypto.randomUUID (o PDV aberto pelo IP da rede local, o Safari antes do 15.4), monta o uuid com getRandomValues", () => {
    const getRandomValues = vi.fn((bytes) => { bytes.fill(0xab); return bytes; });
    vi.stubGlobal("crypto", { getRandomValues });
    expect(novoUuid()).toBe("abababab-abab-4bab-abab-abababababab");
    expect(getRandomValues).toHaveBeenCalledTimes(1);
  });

  it("sem crypto nenhum, ainda devolve um uuid v4", () => {
    vi.stubGlobal("crypto", undefined);
    expect(novoUuid()).toMatch(UUID_V4);
  });
});
