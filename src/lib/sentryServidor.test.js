import { describe, it, expect } from "vitest";
import { lerDsnSentry, limparTextoSentry, montarEnvelopeSentry } from "../../supabase/functions/_shared/sentry.ts";

const DSN = "https://abc123@o42.ingest.us.sentry.io/7777";

describe("Sentry nas funções do servidor (I-06)", () => {
  it("lê o DSN e monta o endereço de envio", () => {
    expect(lerDsnSentry(DSN)).toEqual({
      dsn: DSN,
      chave: "abc123",
      endereco: "https://o42.ingest.us.sentry.io/api/7777/envelope/?sentry_key=abc123&sentry_version=7",
    });
  });
  it("DSN vazio, quebrado ou sem https não envia nada", () => {
    expect(lerDsnSentry("")).toBeNull();
    expect(lerDsnSentry(undefined)).toBeNull();
    expect(lerDsnSentry("http://abc@o42.ingest.sentry.io/1")).toBeNull();
    expect(lerDsnSentry("https://o42.ingest.sentry.io/1")).toBeNull();
    expect(lerDsnSentry("https://abc@o42.ingest.sentry.io/xyz")).toBeNull();
  });
  it("tira e-mail e número longo (CPF, CNPJ, cartão) e corta o texto", () => {
    expect(limparTextoSentry("falhou para ana@ex.com com cpf 12345678901", 200)).toBe("falhou para [removido] com cpf [removido]");
    expect(limparTextoSentry("a".repeat(50), 10)).toBe("aaaaaaaaaa");
    expect(limparTextoSentry(undefined, 10)).toBe("");
  });
  it("o envelope leva só função, tipo, mensagem e pilha, limpos", () => {
    const erro = new TypeError("chave ana@ex.com não achada");
    const corpo = montarEnvelopeSentry(lerDsnSentry(DSN), "emitir-nfce", erro, { agora: new Date("2026-12-13T12:00:00Z"), id: "f".repeat(32) });
    const [cab, tipo, evento] = corpo.split("\n").map((l) => JSON.parse(l));
    expect(cab).toEqual({ event_id: "f".repeat(32), sent_at: "2026-12-13T12:00:00.000Z", dsn: DSN });
    expect(tipo).toEqual({ type: "event" });
    expect(evento).toMatchObject({
      event_id: "f".repeat(32), level: "error", platform: "javascript", environment: "producao",
      tags: { funcao: "emitir-nfce" },
      exception: { values: [{ type: "TypeError", value: "chave [removido] não achada" }] },
    });
    expect(JSON.stringify(evento)).not.toContain("ana@ex.com");
    expect(Object.keys(evento).sort()).toEqual(["environment", "event_id", "exception", "extra", "level", "platform", "tags", "timestamp"]);
  });
  it("erro que não é Error vira texto", () => {
    const corpo = montarEnvelopeSentry(lerDsnSentry(DSN), "x", "deu ruim", { id: "a".repeat(32) });
    const evento = JSON.parse(corpo.split("\n")[2]);
    expect(evento.exception.values[0]).toEqual({ type: "Error", value: "deu ruim" });
  });
});
