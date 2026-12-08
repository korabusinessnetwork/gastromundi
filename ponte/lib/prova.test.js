import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { provaDoDesafio, desafioValido } from "./prova.js";

// Rodada 0.5 da revisão (P-01): o celular trocava o endereço do Kora Printer
// por qualquer anúncio da rede. Agora ele manda um desafio e só aceita o
// endereço novo se a resposta provar que quem está lá conhece a chave.
describe("prova do desafio", () => {
  const TOKEN = "a".repeat(32);
  const DESAFIO = "0123456789abcdef0123456789abcdef";

  const ENDERECO = "192.168.0.10:8123";

  it("é o HMAC-SHA256 da chave sobre o desafio e o endereço que respondeu", () => {
    const esperado = createHmac("sha256", TOKEN).update(`kora-prova:${DESAFIO}:${ENDERECO}`).digest("hex");
    expect(provaDoDesafio(TOKEN, DESAFIO, ENDERECO)).toBe(esperado);
  });

  it("a prova pedida em outro endereço não serve: repassar o desafio não engana o celular", () => {
    // Aparelho intruso em .66 repassa o desafio ao Kora Printer de verdade em
    // .10 e devolve a resposta. O celular espera a prova com o endereço .66.
    expect(provaDoDesafio(TOKEN, DESAFIO, "192.168.0.10:8123")).not.toBe(provaDoDesafio(TOKEN, DESAFIO, "192.168.0.66:8123"));
  });

  it("chave diferente dá prova diferente", () => {
    expect(provaDoDesafio("b".repeat(32), DESAFIO, ENDERECO)).not.toBe(provaDoDesafio(TOKEN, DESAFIO, ENDERECO));
  });

  it("não devolve a chave nem pedaço dela", () => {
    expect(provaDoDesafio(TOKEN, DESAFIO, ENDERECO)).not.toContain(TOKEN.slice(0, 8));
  });

  it("endereço IPv4 que o Node entrega no formato IPv6 vira o IPv4 de sempre", async () => {
    const { enderecoQueRespondeu } = await import("./prova.js");
    expect(enderecoQueRespondeu("::ffff:192.168.0.10", 8123)).toBe("192.168.0.10:8123");
    expect(enderecoQueRespondeu("192.168.0.10", 8123)).toBe("192.168.0.10:8123");
  });

  it("só aceita desafio hexadecimal de 32 a 128 caracteres", () => {
    expect(desafioValido(DESAFIO)).toBe(true);
    expect(desafioValido("abc")).toBe(false);
    expect(desafioValido("z".repeat(32))).toBe(false);
    expect(desafioValido("a".repeat(129))).toBe(false);
    expect(desafioValido(undefined)).toBe(false);
  });
});

// Rodada 0.5 da revisão (P-02): a chave era uma só para a casa e não havia
// como trocar. Celular perdido ou ex-garçom ficava com acesso para sempre.
describe("trocar a chave da casa", () => {
  it("gera uma chave nova, diferente, e guarda quando trocou", async () => {
    const { configComChaveNova } = await import("./prova.js");
    const antes = { token: "a".repeat(32), criadoEm: "2026-01-01T00:00:00.000Z", estabelecimento: { nome: "Casa" } };
    const depois = configComChaveNova(antes, new Date("2026-12-07T12:00:00Z"));
    expect(depois.token).toMatch(/^[0-9a-f]{32}$/);
    expect(depois.token).not.toBe(antes.token);
    expect(depois.chaveTrocadaEm).toBe("2026-12-07T12:00:00.000Z");
    // o resto da configuração (vínculo com o estabelecimento) continua
    expect(depois.estabelecimento).toEqual({ nome: "Casa" });
    expect(antes.token).toBe("a".repeat(32));
  });
});
